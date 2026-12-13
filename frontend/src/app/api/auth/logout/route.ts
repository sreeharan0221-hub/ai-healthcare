import { NextResponse } from 'next/server';
import { OAUTH_STATE_COOKIE_NAME, SESSION_COOKIE_NAME } from '@/backend/services/auth';

export async function POST() {
  const response = NextResponse.json({ success: true });
  response.cookies.delete(SESSION_COOKIE_NAME);
  response.cookies.delete(OAUTH_STATE_COOKIE_NAME);
  return response;
}
