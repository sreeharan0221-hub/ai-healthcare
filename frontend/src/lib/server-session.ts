import { cookies } from 'next/headers';
import {
  AuthSessionPayload,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '@/backend/services/auth';

export async function getServerSession(): Promise<AuthSessionPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return verifySessionToken(token);
  } catch {
    return null;
  }
}
