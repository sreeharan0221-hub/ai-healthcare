'use client';

import React, { createContext, useContext } from 'react';
import { ClerkProvider, useUser as useClerkUser, useClerk as useClerkContext } from '@clerk/nextjs';

interface AuthContextType {
  isLoaded: boolean;
  isSignedIn: boolean;
  user: any;
  openSignIn: () => void;
  signOut: () => Promise<void>;
  hasClerkKey: boolean;
}

const AuthContext = createContext<AuthContextType>({
  isLoaded: true,
  isSignedIn: false,
  user: null,
  openSignIn: () => {},
  signOut: async () => {},
  hasClerkKey: false,
});

function InnerClerkBridge({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, user } = useClerkUser();
  const { openSignIn, signOut } = useClerkContext();

  return (
    <AuthContext.Provider value={{
      isLoaded: isLoaded ?? true,
      isSignedIn: isSignedIn ?? false,
      user: user ?? null,
      openSignIn,
      signOut: async () => { await signOut(); },
      hasClerkKey: true
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

  if (publishableKey && publishableKey.startsWith('pk_')) {
    return (
      <ClerkProvider publishableKey={publishableKey}>
        <InnerClerkBridge>
          {children}
        </InnerClerkBridge>
      </ClerkProvider>
    );
  }

  // Fallback when NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is not configured
  return (
    <AuthContext.Provider value={{
      isLoaded: true,
      isSignedIn: false,
      user: null,
      openSignIn: () => {},
      signOut: async () => {},
      hasClerkKey: false
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
