import { NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { dbGetProfile, isMongoConfigured } from '@/backend/db/mongodb';
import { isGoogleOAuthConfigured } from '@/backend/services/auth';
import { getServerSession } from '@/frontend/lib/server-session';

export async function GET() {
  const googleOAuthEnabled = isGoogleOAuthConfigured();

  try {
    // 1. Check signed Google OAuth / Credentials session cookie
    const session = await getServerSession();
    if (session) {
      const profile = isMongoConfigured() ? await dbGetProfile(session.email) : null;
      return NextResponse.json({
        authenticated: true,
        googleOAuthEnabled,
        user: {
          email: session.email,
          name: session.name,
          picture: session.picture || null,
          provider: session.provider,
        },
        profile,
      });
    }

    // 2. Fallback to Clerk user if Clerk keys are configured
    try {
      const clerkUser = await currentUser();
      if (clerkUser) {
        const email = clerkUser.emailAddresses?.[0]?.emailAddress;
        if (email) {
          const profile = isMongoConfigured() ? await dbGetProfile(email) : null;
          return NextResponse.json({
            authenticated: true,
            googleOAuthEnabled,
            user: {
              email,
              name: clerkUser.fullName || clerkUser.username || email.split('@')[0],
              picture: clerkUser.imageUrl || null,
              provider: 'clerk',
            },
            profile,
          });
        }
      }
    } catch {
      // Clerk not configured
    }

    return NextResponse.json({
      authenticated: false,
      googleOAuthEnabled,
      user: null,
      profile: null,
    });
  } catch (error: unknown) {
    console.error('Error in GET /api/auth/session:', error);
    return NextResponse.json({
      authenticated: false,
      googleOAuthEnabled,
      user: null,
      profile: null,
    });
  }
}
