import { MongoClient } from '@/frontend/lib/mongo-driver';
import type { Db } from '@/frontend/lib/mongo-driver';

const DB_NAME = process.env.MONGODB_DB_NAME || 'healthtwin';

declare global {
  var __healthtwinMongoClientPromise: Promise<MongoClient> | undefined;
}

export function isMongoConfigured(): boolean {
  const uri = process.env.MONGODB_URI || '';
  return Boolean(uri && !uri.includes('<db_password>'));
}

export async function getMongoDb(): Promise<Db | null> {
  const uri = process.env.MONGODB_URI || '';
  if (!uri || uri.includes('<db_password>')) {
    return null;
  }

  if (!globalThis.__healthtwinMongoClientPromise) {
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    globalThis.__healthtwinMongoClientPromise = client.connect();
  }

  const connectedClient = await globalThis.__healthtwinMongoClientPromise;
  return connectedClient.db(DB_NAME);
}

export async function checkMongoHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  dbName: string;
  error?: string;
}> {
  if (!isMongoConfigured()) {
    return {
      configured: false,
      connected: false,
      dbName: DB_NAME,
      error: 'MONGODB_URI still contains <db_password> placeholder or is missing in backend/.env',
    };
  }

  try {
    const db = await getMongoDb();
    if (!db) {
      return { configured: false, connected: false, dbName: DB_NAME };
    }
    await db.command({ ping: 1 });
    return { configured: true, connected: true, dbName: DB_NAME };
  } catch (err: unknown) {
    globalThis.__healthtwinMongoClientPromise = undefined;
    return {
      configured: true,
      connected: false,
      dbName: DB_NAME,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function dbGetProfile(email: string) {
  const db = await getMongoDb();
  if (!db) return null;
  const doc = await db.collection('users').findOne({ email });
  if (!doc) return null;
  const { _id, ...rest } = doc;
  void _id;
  return rest;
}

export async function dbSaveProfile(profile: Record<string, unknown> & { email: string }) {
  const db = await getMongoDb();
  if (!db) return null;
  const doc = {
    ...profile,
    blood_group: profile.bloodGroup || profile.blood_group || 'O+',
    updated_at: new Date().toISOString(),
  };
  await db.collection('users').updateOne(
    { email: profile.email },
    { $set: doc },
    { upsert: true }
  );
  return doc;
}

export async function dbGetAppointments(email: string) {
  const db = await getMongoDb();
  if (!db) return null;
  const rows = await db
    .collection('appointments')
    .find({ userEmail: email })
    .sort({ appointmentTime: 1 })
    .toArray();
  return rows.map(({ _id, ...rest }) => ({ id: String(_id), ...rest }));
}

export async function dbCreateAppointment(email: string, appt: Record<string, unknown>) {
  const db = await getMongoDb();
  if (!db) return null;
  const doc = {
    id: (appt.id as string) || Date.now().toString(),
    userEmail: email,
    specialty: appt.specialty,
    doctorName: appt.doctorName || appt.doctor_name,
    hospitalName: appt.hospitalName || appt.hospital_name,
    appointmentTime: appt.appointmentTime || appt.appointment_time,
    status: appt.status || 'Confirmed',
    createdAt: new Date().toISOString(),
  };
  await db.collection('appointments').insertOne(doc);
  return doc;
}

export async function dbGetEmergencyContacts(email: string) {
  const db = await getMongoDb();
  if (!db) return null;
  const rows = await db
    .collection('emergency_contacts')
    .find({ userEmail: email })
    .toArray();
  return rows.map(({ _id, ...rest }) => ({ id: String(_id), ...rest }));
}

export async function dbSaveEmergencyContacts(
  email: string,
  contacts: Array<{ name: string; relation: string; phone: string }>
) {
  const db = await getMongoDb();
  if (!db) return null;
  await db.collection('emergency_contacts').deleteMany({ userEmail: email });
  if (contacts.length > 0) {
    await db.collection('emergency_contacts').insertMany(
      contacts.map((c) => ({
        userEmail: email,
        name: c.name,
        relation: c.relation,
        phone: c.phone,
      }))
    );
  }
  return contacts;
}

export async function dbGetWellnessLogs(email: string) {
  const db = await getMongoDb();
  if (!db) return null;
  const rows = await db
    .collection('wellness_logs')
    .find({ userEmail: email })
    .sort({ date: -1 })
    .toArray();
  return rows.map(({ _id, ...rest }) => {
    void _id;
    return rest;
  });
}

export async function dbSaveWellnessLog(
  email: string,
  log: { date: string; steps: number; waterMl: number; sleepHours: number; mood: string }
) {
  const db = await getMongoDb();
  if (!db) return null;
  const doc = { userEmail: email, ...log, updatedAt: new Date().toISOString() };
  await db.collection('wellness_logs').updateOne(
    { userEmail: email, date: log.date },
    { $set: doc },
    { upsert: true }
  );
  return log;
}

export async function dbGetMedicationLogs(email: string, dateStr: string) {
  const db = await getMongoDb();
  if (!db) return null;
  const rows = await db
    .collection('medication_logs')
    .find({ userEmail: email, date: dateStr })
    .toArray();
  return rows.map(({ _id, ...rest }) => {
    void _id;
    return rest;
  });
}

export async function dbSaveMedicationLog(
  email: string,
  dateStr: string,
  medicineName: string,
  timeOfDay: string,
  taken: boolean
) {
  const db = await getMongoDb();
  if (!db) return null;
  const logItem = {
    userEmail: email,
    date: dateStr,
    medicineName,
    timeOfDay,
    taken,
    takenTime: taken ? new Date().toISOString() : null,
  };
  await db.collection('medication_logs').updateOne(
    { userEmail: email, date: dateStr, medicineName, timeOfDay },
    { $set: logItem },
    { upsert: true }
  );
  return logItem;
}

export async function dbGetFamilyMembers(email: string) {
  const db = await getMongoDb();
  if (!db) return null;
  const rows = await db
    .collection('family_members')
    .find({ userEmail: email })
    .toArray();
  return rows.map(({ _id, ...rest }) => ({ id: String(_id), ...rest }));
}

export async function dbAddFamilyMember(email: string, member: Record<string, unknown>) {
  const db = await getMongoDb();
  if (!db) return null;
  const newMember = {
    id: (member.id as string) || Date.now().toString(),
    userEmail: email,
    name: member.name,
    relation: member.relation,
    age: parseInt(String(member.age || '30'), 10) || 30,
    bloodGroup: member.bloodGroup || member.blood_group || 'O+',
    conditions: member.conditions || [],
    medications: member.medications || [],
    avatar: member.avatar || '👤',
    healthScore: member.healthScore || member.health_score || 90,
    risk: member.risk || 'Low',
  };
  await db.collection('family_members').insertOne(newMember);
  return newMember;
}

export interface AuthAccountRecord {
  email: string;
  name: string;
  picture?: string;
  provider: 'google' | 'credentials';
  passwordHash?: string;
  createdAt: string;
  updatedAt: string;
}

export async function dbGetAuthAccount(email: string): Promise<AuthAccountRecord | null> {
  const db = await getMongoDb();
  if (!db) return null;
  const doc = await db.collection('auth_accounts').findOne({ email: email.toLowerCase().trim() });
  if (!doc) return null;
  return {
    email: String(doc.email),
    name: String(doc.name || ''),
    picture: doc.picture ? String(doc.picture) : undefined,
    provider: doc.provider === 'google' ? 'google' : 'credentials',
    passwordHash: doc.passwordHash ? String(doc.passwordHash) : undefined,
    createdAt: String(doc.createdAt || ''),
    updatedAt: String(doc.updatedAt || ''),
  };
}

export async function dbUpsertAuthAccount(account: {
  email: string;
  name: string;
  picture?: string;
  provider: 'google' | 'credentials';
  passwordHash?: string;
}): Promise<AuthAccountRecord | null> {
  const db = await getMongoDb();
  if (!db) return null;
  const normalizedEmail = account.email.toLowerCase().trim();
  const now = new Date().toISOString();
  const updateFields: Record<string, unknown> = {
    email: normalizedEmail,
    name: account.name,
    provider: account.provider,
    updatedAt: now,
  };
  if (account.picture) updateFields.picture = account.picture;
  if (account.passwordHash) updateFields.passwordHash = account.passwordHash;

  await db.collection('auth_accounts').updateOne(
    { email: normalizedEmail },
    {
      $set: updateFields,
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );

  return dbGetAuthAccount(normalizedEmail);
}

export interface StoredVaultDocument {
  id: string;
  userEmail: string;
  name: string;
  size: string;
  sizeBytes: number;
  date: string;
  type: string;
  mimeType: string;
  kind: 'file' | 'analyzed_report';
  content?: string;
  dataUrl?: string;
  createdAt: string;
}

export async function dbGetVaultDocuments(email: string): Promise<StoredVaultDocument[] | null> {
  const db = await getMongoDb();
  if (!db) return null;
  const rows = await db
    .collection('vault_documents')
    .find({ userEmail: email.toLowerCase().trim() })
    .sort({ createdAt: -1 })
    .toArray();

  return rows.map(({ _id, ...rest }) => {
    void _id;
    return rest as unknown as StoredVaultDocument;
  });
}

export async function dbSaveVaultDocument(
  email: string,
  doc: Omit<StoredVaultDocument, 'userEmail' | 'createdAt'>
): Promise<StoredVaultDocument | null> {
  const db = await getMongoDb();
  if (!db) return null;
  const record: StoredVaultDocument = {
    id: String(doc.id || Date.now()),
    userEmail: email.toLowerCase().trim(),
    name: String(doc.name || 'Untitled'),
    size: String(doc.size || '0 B'),
    sizeBytes: Number(doc.sizeBytes || 0),
    date: String(doc.date || new Date().toISOString().split('T')[0]),
    type: String(doc.type || 'Clinical Document'),
    mimeType: String(doc.mimeType || 'application/octet-stream'),
    kind: doc.kind === 'analyzed_report' ? 'analyzed_report' : 'file',
    ...(doc.content !== undefined ? { content: String(doc.content) } : {}),
    ...(doc.dataUrl !== undefined ? { dataUrl: String(doc.dataUrl) } : {}),
    createdAt: new Date().toISOString(),
  };

  await db.collection('vault_documents').updateOne(
    { userEmail: record.userEmail, id: record.id },
    { $set: record },
    { upsert: true }
  );

  return record;
}

export async function dbDeleteVaultDocument(email: string, id: string): Promise<boolean> {
  const db = await getMongoDb();
  if (!db) return false;
  const result = await db
    .collection('vault_documents')
    .deleteOne({ userEmail: email.toLowerCase().trim(), id });
  return result.deletedCount > 0;
}
