import crypto from 'crypto';
import { NextResponse } from 'next/server';
import {
  buildGoogleAuthUrl,
  isGoogleOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
} from '@/backend/services/auth';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = `${url.protocol}//${url.host}`;

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(`${origin}/?authError=google_not_configured`);
  }

  const state = crypto.randomBytes(24).toString('hex');
  const authUrl = buildGoogleAuthUrl(origin, state);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(OAUTH_STATE_COOKIE_NAME, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: url.protocol === 'https:',
    path: '/',
    maxAge: 600,
  });

  return response;
}
