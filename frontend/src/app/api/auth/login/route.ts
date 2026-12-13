import { NextResponse } from 'next/server';
import {
  dbGetAuthAccount,
  dbGetProfile,
  dbUpsertAuthAccount,
  isMongoConfigured,
} from '@/backend/db/mongodb';
import {
  hashPassword,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from '@/backend/services/auth';

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      email?: string;
      password?: string;
      name?: string;
      mode?: 'login' | 'register';
    };

    const email = String(body.email || '').toLowerCase().trim();
    const password = String(body.password || '');
    const name = String(body.name || '').trim();
    const mode = body.mode === 'register' ? 'register' : 'login';

    if (!email || !email.includes('@')) {
      return NextResponse.json(
        { error: 'Please enter a valid Gmail or email address.' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters.' },
        { status: 400 }
      );
    }

    if (!isMongoConfigured()) {
      return NextResponse.json(
        { error: 'MongoDB must be connected in backend/.env for cross-device credential login.' },
        { status: 503 }
      );
    }

    const existingAccount = await dbGetAuthAccount(email);
    let resolvedName = name || existingAccount?.name || email.split('@')[0];

    if (mode === 'register') {
      if (existingAccount) {
        return NextResponse.json(
          { error: 'An account with this email already exists. Please sign in instead.' },
          { status: 409 }
        );
      }
      const passwordHash = hashPassword(password);
      await dbUpsertAuthAccount({
        email,
        name: resolvedName,
        provider: 'credentials',
        passwordHash,
      });
    } else {
      if (!existingAccount) {
        return NextResponse.json(
          { error: 'No account found for this email. Switch to Create Account to register.' },
          { status: 401 }
        );
      }
      if (existingAccount.provider === 'google' && !existingAccount.passwordHash) {
        return NextResponse.json(
          { error: 'This Gmail was registered with Google Sign-In. Please click "Continue with Google".' },
          { status: 401 }
        );
      }
      if (!existingAccount.passwordHash || !verifyPassword(password, existingAccount.passwordHash)) {
        return NextResponse.json(
          { error: 'Invalid email or password.' },
          { status: 401 }
        );
      }
      resolvedName = existingAccount.name || resolvedName;
    }

    const profile = await dbGetProfile(email);
    const token = signSessionToken({
      email,
      name: resolvedName,
      picture: existingAccount?.picture,
      provider: 'credentials',
    });

    const url = new URL(req.url);
    const response = NextResponse.json({
      authenticated: true,
      user: {
        email,
        name: resolvedName,
        picture: existingAccount?.picture || null,
        provider: 'credentials',
      },
      profile,
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: url.protocol === 'https:',
      path: '/',
      maxAge: 14 * 24 * 60 * 60,
    });

    return response;
  } catch (error: unknown) {
    console.error('Error in POST /api/auth/login:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: `Sign-in failed: ${message}` }, { status: 500 });
  }
}
