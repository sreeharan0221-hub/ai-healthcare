'use client';

import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '@/frontend/components/AuthProvider';
import LandingPage from '@/frontend/components/LandingPage';
import Onboarding from '@/frontend/components/Onboarding';
import Dashboard from '@/frontend/components/Dashboard';
import AuthScreen from '@/frontend/components/AuthScreen';
import { saveProfile } from '@/frontend/lib/storage';

type AppState = 'landing' | 'signing-in' | 'onboarding' | 'dashboard';

interface UserProfile {
  name: string;
  email: string;
  picture?: string | null;
  bloodGroup: string;
  allergies: string[];
  medications: string[];
  conditions: string[];
  onboardingComplete: boolean;
}

export default function Page() {
  const { isLoaded, isSignedIn, user, openSignIn, signOut, hasClerkKey } = useAuth();
  const [appState, setAppState] = useState<AppState>('landing');
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authIdentity, setAuthIdentity] = useState<{
    email: string;
    name: string;
    picture?: string | null;
  } | null>(null);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isOfflineMode, setIsOfflineMode] = useState(false);

  const normalizeDbProfile = (
    raw: Record<string, unknown>,
    fallbackUser?: { email: string; name: string; picture?: string | null }
  ): UserProfile => ({
    name: String(raw.name || fallbackUser?.name || 'Patient'),
    email: String(raw.email || fallbackUser?.email || ''),
    picture: (raw.picture as string | undefined) || fallbackUser?.picture || null,
    bloodGroup: String(raw.bloodGroup || raw.blood_group || 'O+'),
    allergies: Array.isArray(raw.allergies) ? (raw.allergies as string[]) : [],
    medications: Array.isArray(raw.medications) ? (raw.medications as string[]) : [],
    conditions: Array.isArray(raw.conditions) ? (raw.conditions as string[]) : [],
    onboardingComplete: Boolean(raw.onboardingComplete ?? true),
  });

  useEffect(() => {
    let active = true;

    const checkSession = async () => {
      // Check for OAuth redirect error query params
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const err = params.get('authError');
        if (err) {
          if (err === 'google_not_configured') {
            setAuthError(
              'Google OAuth is not configured yet (add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in backend/.env). You can sign in with Gmail & Password below.'
            );
          } else {
            setAuthError(`Google Sign-In failed: ${err}`);
          }
          setAppState('signing-in');
          window.history.replaceState({}, '', '/');
        }
      }

      try {
        const res = await fetch('/api/auth/session');
        if (res.ok && active) {
          const data = await res.json();
          setGoogleOAuthEnabled(Boolean(data.googleOAuthEnabled));

          if (data.authenticated && data.user?.email) {
            setAuthIdentity({
              email: data.user.email,
              name: data.user.name,
              picture: data.user.picture || null,
            });
            setIsOfflineMode(data.user.provider !== 'clerk');

            if (data.profile) {
              const normalized = normalizeDbProfile(data.profile, data.user);
              setUserProfile(normalized);
              setAppState('dashboard');
              try {
                localStorage.setItem('healthtwin_session', JSON.stringify(normalized));
              } catch {}
              return;
            }

            setAppState('onboarding');
            return;
          }
        }
      } catch {
        // Ignore network errors and check Clerk / local fallback
      }

      if (!active) return;

      if (isLoaded && isSignedIn && user) {
        const userEmail = user.primaryEmailAddress?.emailAddress || '';
        setAuthIdentity({
          email: userEmail,
          name: user.fullName || user.username || 'Patient',
          picture: user.imageUrl || null,
        });
        setAppState('onboarding');
      }
    };

    void checkSession();
    return () => {
      active = false;
    };
  }, [isLoaded, isSignedIn, user]);

  const handleGetStarted = () => {
    setAuthError(null);
    if (hasClerkKey) {
      try {
        openSignIn();
        return;
      } catch {
        // Fall through to custom AuthScreen
      }
    }
    setAppState('signing-in');
  };

  const handleAuthSuccess = (payload: {
    user: { email: string; name: string; picture?: string | null; provider: string };
    profile: Record<string, unknown> | null;
  }) => {
    setAuthIdentity({
      email: payload.user.email,
      name: payload.user.name,
      picture: payload.user.picture || null,
    });
    setIsOfflineMode(payload.user.provider !== 'clerk');

    if (payload.profile) {
      const normalized = normalizeDbProfile(payload.profile, payload.user);
      setUserProfile(normalized);
      setAppState('dashboard');
      try {
        localStorage.setItem('healthtwin_session', JSON.stringify(normalized));
      } catch {}
    } else {
      setAppState('onboarding');
    }
  };

  const handleOnboardingComplete = async (profile: UserProfile) => {
    const fullProfile: UserProfile = {
      ...profile,
      picture: authIdentity?.picture || profile.picture || null,
    };
    setUserProfile(fullProfile);
    setAppState('dashboard');
    try {
      localStorage.setItem('healthtwin_session', JSON.stringify(fullProfile));
    } catch {}
    await saveProfile(fullProfile as unknown as Record<string, unknown> & { email: string });
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    try {
      localStorage.removeItem('healthtwin_session');
    } catch {}
    setUserProfile(null);
    setAuthIdentity(null);
    setIsOfflineMode(false);
    try {
      if (isSignedIn) {
        await signOut();
      } else {
        setAppState('landing');
      }
    } catch {
      setAppState('landing');
    }
  };

  return (
    <AnimatePresence mode="wait">
      {appState === 'landing' && (
        <motion.div key="landing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <LandingPage onGetStarted={handleGetStarted} />
        </motion.div>
      )}

      {appState === 'signing-in' && (
        <motion.div key="signing-in" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <AuthScreen
            googleOAuthEnabled={googleOAuthEnabled}
            initialError={authError}
            onSuccess={handleAuthSuccess}
            onBack={() => setAppState('landing')}
          />
        </motion.div>
      )}

      {appState === 'onboarding' && (
        <motion.div key="onboarding" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <Onboarding
            onComplete={handleOnboardingComplete}
            userName={authIdentity?.name || user?.fullName || user?.username || 'Patient'}
            userEmail={authIdentity?.email || user?.primaryEmailAddress?.emailAddress || ''}
          />
        </motion.div>
      )}

      {appState === 'dashboard' && userProfile && (
        <motion.div key="dashboard" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <Dashboard userProfile={userProfile} onLogout={handleLogout} isOffline={isOfflineMode} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
