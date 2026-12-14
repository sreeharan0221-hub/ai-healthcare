const isClient = typeof window !== 'undefined';
const LS_PREFIX = 'healthtwin_db_';
const CACHE_TTL_MS = 25000;

interface CacheEntry {
  expiresAt: number;
  value: { configured: boolean; data: unknown };
}

const memCache = new Map<string, CacheEntry>();
const inflightGets = new Map<string, Promise<{ configured: boolean; data: unknown }>>();

export interface WellnessLog {
  date: string;
  steps: number;
  waterMl: number;
  sleepHours: number;
  mood: string;
}

export interface EmergencyContactRecord {
  id?: string;
  name: string;
  relation: string;
  phone: string;
}

async function fetchDbGet<T>(params: Record<string, string>): Promise<{ configured: boolean; data: T | null }> {
  if (!isClient) return { configured: false, data: null };
  const qs = new URLSearchParams(params).toString();
  const cached = memCache.get(qs);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value as { configured: boolean; data: T | null };
  }

  const inflight = inflightGets.get(qs);
  if (inflight) {
    return (await inflight) as { configured: boolean; data: T | null };
  }

  const reqPromise = (async () => {
    try {
      const res = await fetch(`/api/db?${qs}`);
      if (!res.ok) return { configured: false, data: null };
      const json = (await res.json()) as { configured: boolean; data: T | null };
      if (json.configured) {
        memCache.set(qs, { expiresAt: Date.now() + CACHE_TTL_MS, value: json });
      }
      return json;
    } catch {
      return { configured: false, data: null };
    } finally {
      inflightGets.delete(qs);
    }
  })();

  inflightGets.set(qs, reqPromise);
  return (await reqPromise) as { configured: boolean; data: T | null };
}

function invalidateCacheFor(type: string, email: string) {
  for (const key of memCache.keys()) {
    if (key.includes(`type=${encodeURIComponent(type)}`) && key.includes(encodeURIComponent(email))) {
      memCache.delete(key);
    }
  }
}

async function fetchDbPost<T>(payload: Record<string, unknown>): Promise<{ configured: boolean; data: T | null }> {
  if (!isClient) return { configured: false, data: null };
  if (typeof payload.type === 'string' && typeof payload.email === 'string') {
    invalidateCacheFor(payload.type, payload.email);
  }
  try {
    const res = await fetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return { configured: false, data: null };
    return (await res.json()) as { configured: boolean; data: T | null };
  } catch {
    return { configured: false, data: null };
  }
}

// -------------------------------------------------------------
// PROFILE STORAGE
// -------------------------------------------------------------
export async function getProfile(email: string) {
  const remote = await fetchDbGet<Record<string, unknown>>({ type: 'profile', email });
  if (remote.configured && remote.data) {
    return remote.data;
  }
  if (isClient) {
    const saved = localStorage.getItem(`${LS_PREFIX}profile_${email}`);
    if (saved) return JSON.parse(saved);
  }
  return null;
}

export async function saveProfile(profile: Record<string, unknown> & { email: string }) {
  const remote = await fetchDbPost<Record<string, unknown>>({
    type: 'profile',
    email: profile.email,
    profile,
  });
  if (isClient) {
    localStorage.setItem(`${LS_PREFIX}profile_${profile.email}`, JSON.stringify(profile));
  }
  return remote.configured && remote.data ? remote.data : profile;
}

// -------------------------------------------------------------
// APPOINTMENTS STORAGE
// -------------------------------------------------------------
export async function getAppointments(email: string) {
  const remote = await fetchDbGet<unknown[]>({ type: 'appointments', email });
  if (remote.configured && Array.isArray(remote.data)) {
    return remote.data;
  }
  if (isClient) {
    const saved = localStorage.getItem(`${LS_PREFIX}appointments_${email}`);
    if (saved) return JSON.parse(saved);
  }
  return [];
}

export async function createAppointment(email: string, appt: Record<string, unknown>) {
  const newAppt = {
    id: (appt.id as string) || Date.now().toString(),
    userEmail: email,
    specialty: appt.specialty,
    doctorName: appt.doctorName || appt.doctor_name,
    hospitalName: appt.hospitalName || appt.hospital_name,
    appointmentTime: appt.appointmentTime || appt.appointment_time,
    status: appt.status || 'Confirmed',
  };

  const remote = await fetchDbPost<Record<string, unknown>>({
    type: 'appointments',
    email,
    appointment: newAppt,
  });

  if (isClient) {
    const savedLocal = localStorage.getItem(`${LS_PREFIX}appointments_${email}`);
    const current = savedLocal ? JSON.parse(savedLocal) : [];
    const updated = [...current, newAppt];
    localStorage.setItem(`${LS_PREFIX}appointments_${email}`, JSON.stringify(updated));
  }
  return remote.configured && remote.data ? remote.data : newAppt;
}

// -------------------------------------------------------------
// EMERGENCY CONTACTS STORAGE
// -------------------------------------------------------------
export async function getEmergencyContacts(email: string): Promise<EmergencyContactRecord[]> {
  const remote = await fetchDbGet<EmergencyContactRecord[]>({ type: 'emergency_contacts', email });
  if (remote.configured && Array.isArray(remote.data)) {
    return remote.data;
  }
  if (isClient) {
    const saved = localStorage.getItem(`${LS_PREFIX}contacts_${email}`);
    if (saved) return JSON.parse(saved);
  }
  return [];
}

export async function saveEmergencyContacts(email: string, contacts: EmergencyContactRecord[]) {
  await fetchDbPost({ type: 'emergency_contacts', email, contacts });
  if (isClient) {
    localStorage.setItem(`${LS_PREFIX}contacts_${email}`, JSON.stringify(contacts));
  }
  return contacts;
}

// -------------------------------------------------------------
// WELLNESS LOGS STORAGE
// -------------------------------------------------------------
export async function getWellnessLogs(email: string): Promise<WellnessLog[]> {
  const remote = await fetchDbGet<WellnessLog[]>({ type: 'wellness', email });
  if (remote.configured && Array.isArray(remote.data)) {
    return remote.data;
  }
  if (isClient) {
    const saved = localStorage.getItem(`${LS_PREFIX}wellness_${email}`);
    if (saved) return JSON.parse(saved);
  }
  return [];
}

export async function saveWellnessLog(email: string, log: WellnessLog) {
  await fetchDbPost({ type: 'wellness', email, log });
  if (isClient) {
    const savedLocal = localStorage.getItem(`${LS_PREFIX}wellness_${email}`);
    const current = savedLocal ? (JSON.parse(savedLocal) as WellnessLog[]) : [];
    const filtered = current.filter((item) => item.date !== log.date);
    const updated = [log, ...filtered].sort((a, b) => b.date.localeCompare(a.date));
    localStorage.setItem(`${LS_PREFIX}wellness_${email}`, JSON.stringify(updated));
  }
  return log;
}

// -------------------------------------------------------------
// MEDICATION ADHERENCE LOGS STORAGE
// -------------------------------------------------------------
export async function getMedicationLogs(email: string, dateStr: string) {
  const remote = await fetchDbGet<unknown[]>({
    type: 'medication_logs',
    email,
    date: dateStr,
  });
  if (remote.configured && Array.isArray(remote.data)) {
    return remote.data;
  }
  if (isClient) {
    const saved = localStorage.getItem(`${LS_PREFIX}medlogs_${email}_${dateStr}`);
    if (saved) return JSON.parse(saved);
  }
  return [];
}

export async function saveMedicationLog(
  email: string,
  dateStr: string,
  medicineName: string,
  timeOfDay: string,
  taken: boolean
) {
  const logItem = {
    medicineName,
    timeOfDay,
    taken,
    takenTime: taken ? new Date().toISOString() : null,
  };

  await fetchDbPost({
    type: 'medication_logs',
    email,
    date: dateStr,
    medicineName,
    timeOfDay,
    taken,
  });

  if (isClient) {
    const savedLocal = localStorage.getItem(`${LS_PREFIX}medlogs_${email}_${dateStr}`);
    const current = savedLocal ? JSON.parse(savedLocal) : [];
    const filtered = current.filter(
      (item: { medicineName: string; timeOfDay: string }) =>
        !(item.medicineName === medicineName && item.timeOfDay === timeOfDay)
    );
    const updated = [...filtered, logItem];
    localStorage.setItem(`${LS_PREFIX}medlogs_${email}_${dateStr}`, JSON.stringify(updated));
  }
  return logItem;
}

// -------------------------------------------------------------
// FAMILY RECORDS STORAGE
// -------------------------------------------------------------
export async function getFamilyMembers(email: string) {
  const remote = await fetchDbGet<unknown[]>({ type: 'family', email });
  if (remote.configured && Array.isArray(remote.data)) {
    return remote.data;
  }
  if (isClient) {
    const saved = localStorage.getItem(`${LS_PREFIX}family_${email}`);
    if (saved) return JSON.parse(saved);
  }
  return [];
}

export async function addFamilyMember(email: string, member: Record<string, unknown>) {
  const newMember = {
    id: (member.id as string) || Date.now().toString(),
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

  const remote = await fetchDbPost<Record<string, unknown>>({
    type: 'family',
    email,
    member: newMember,
  });

  if (isClient) {
    const savedLocal = localStorage.getItem(`${LS_PREFIX}family_${email}`);
    const current = savedLocal ? JSON.parse(savedLocal) : [];
    const updated = [...current, newMember];
    localStorage.setItem(`${LS_PREFIX}family_${email}`, JSON.stringify(updated));
  }
  return remote.configured && remote.data ? remote.data : newMember;
}
