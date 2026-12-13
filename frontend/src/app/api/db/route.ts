import { NextResponse } from 'next/server';
import {
  checkMongoHealth,
  dbAddFamilyMember,
  dbCreateAppointment,
  dbDeleteVaultDocument,
  dbGetAppointments,
  dbGetEmergencyContacts,
  dbGetFamilyMembers,
  dbGetMedicationLogs,
  dbGetProfile,
  dbGetVaultDocuments,
  dbGetWellnessLogs,
  dbSaveEmergencyContacts,
  dbSaveMedicationLog,
  dbSaveProfile,
  dbSaveVaultDocument,
  dbSaveWellnessLog,
  isMongoConfigured,
  StoredVaultDocument,
} from '@/backend/db/mongodb';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type') || 'health';
    const email = searchParams.get('email') || '';

    if (type === 'health') {
      const health = await checkMongoHealth();
      return NextResponse.json(health);
    }

    if (!isMongoConfigured()) {
      return NextResponse.json({ configured: false, data: null });
    }

    if (!email) {
      return NextResponse.json({ error: 'email is required' }, { status: 400 });
    }

    switch (type) {
      case 'profile':
        return NextResponse.json({ configured: true, data: await dbGetProfile(email) });
      case 'appointments':
        return NextResponse.json({ configured: true, data: await dbGetAppointments(email) });
      case 'emergency_contacts':
        return NextResponse.json({ configured: true, data: await dbGetEmergencyContacts(email) });
      case 'wellness':
        return NextResponse.json({ configured: true, data: await dbGetWellnessLogs(email) });
      case 'medication_logs': {
        const dateStr = searchParams.get('date') || new Date().toISOString().split('T')[0];
        return NextResponse.json({
          configured: true,
          data: await dbGetMedicationLogs(email, dateStr),
        });
      }
      case 'family':
        return NextResponse.json({ configured: true, data: await dbGetFamilyMembers(email) });
      case 'vault':
        return NextResponse.json({ configured: true, data: await dbGetVaultDocuments(email) });
      default:
        return NextResponse.json({ error: `Unsupported type: ${type}` }, { status: 400 });
    }
  } catch (error: unknown) {
    console.error('MongoDB GET /api/db error:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const type = String(body.type || '');
    const email = String(body.email || '');

    if (!isMongoConfigured()) {
      return NextResponse.json({ configured: false, data: null });
    }

    if (!email) {
      return NextResponse.json({ error: 'email is required' }, { status: 400 });
    }

    switch (type) {
      case 'profile': {
        const profile = (body.profile || {}) as Record<string, unknown>;
        const saved = await dbSaveProfile({ ...profile, email });
        return NextResponse.json({ configured: true, data: saved });
      }
      case 'appointments': {
        const appt = (body.appointment || {}) as Record<string, unknown>;
        const saved = await dbCreateAppointment(email, appt);
        return NextResponse.json({ configured: true, data: saved });
      }
      case 'emergency_contacts': {
        const contacts = Array.isArray(body.contacts)
          ? (body.contacts as Array<{ name: string; relation: string; phone: string }>)
          : [];
        const saved = await dbSaveEmergencyContacts(email, contacts);
        return NextResponse.json({ configured: true, data: saved });
      }
      case 'wellness': {
        const log = body.log as {
          date: string;
          steps: number;
          waterMl: number;
          sleepHours: number;
          mood: string;
        };
        const saved = await dbSaveWellnessLog(email, log);
        return NextResponse.json({ configured: true, data: saved });
      }
      case 'medication_logs': {
        const saved = await dbSaveMedicationLog(
          email,
          String(body.date || ''),
          String(body.medicineName || ''),
          String(body.timeOfDay || 'morning'),
          Boolean(body.taken)
        );
        return NextResponse.json({ configured: true, data: saved });
      }
      case 'family': {
        const member = (body.member || {}) as Record<string, unknown>;
        const saved = await dbAddFamilyMember(email, member);
        return NextResponse.json({ configured: true, data: saved });
      }
      case 'vault': {
        const document = body.document as Omit<StoredVaultDocument, 'userEmail' | 'createdAt'>;
        if (!document || (!document.content && !document.dataUrl)) {
          return NextResponse.json({ error: 'Report or document payload is required' }, { status: 400 });
        }
        const saved = await dbSaveVaultDocument(email, document);
        return NextResponse.json({ configured: true, data: saved });
      }
      default:
        return NextResponse.json({ error: `Unsupported type: ${type}` }, { status: 400 });
    }
  } catch (error: unknown) {
    console.error('MongoDB POST /api/db error:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type') || '';
    const email = searchParams.get('email') || '';
    const id = searchParams.get('id') || '';

    if (!isMongoConfigured()) {
      return NextResponse.json({ configured: false, deleted: false });
    }

    if (type !== 'vault' || !email || !id) {
      return NextResponse.json(
        { error: 'type=vault, email, and id are required' },
        { status: 400 }
      );
    }

    const deleted = await dbDeleteVaultDocument(email, id);
    return NextResponse.json({ configured: true, deleted });
  } catch (error: unknown) {
    console.error('MongoDB DELETE /api/db error:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
