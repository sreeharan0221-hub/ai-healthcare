'use client';

import React, { useState } from 'react';
import { ArrowLeft, Loader2, Lock, Mail, User } from 'lucide-react';
import { cn } from '@/frontend/lib/utils';

interface AuthScreenProps {
  googleOAuthEnabled: boolean;
  initialError?: string | null;
  onSuccess: (payload: {
    user: { email: string; name: string; picture?: string | null; provider: string };
    profile: Record<string, unknown> | null;
  }) => void;
  onBack: () => void;
}

export default function AuthScreen({
  googleOAuthEnabled,
  initialError,
  onSuccess,
  onBack,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError || null);

  const handleGoogleLogin = () => {
    setErrorMsg(null);
    window.location.href = '/api/auth/google';
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          name: mode === 'register' ? name : undefined,
          email,
          password,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed');
      }

      onSuccess({
        user: data.user,
        profile: data.profile || null,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-ice-silver flex items-center justify-center p-4 relative overflow-hidden">
      <div className="fixed inset-0 bg-grid-pattern opacity-60 pointer-events-none" />
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[620px] h-[420px] bg-marigold-bright/12 rounded-full blur-[130px] pointer-events-none" />
      <div className="fixed bottom-0 right-1/4 w-[420px] h-[320px] bg-aubergine/8 rounded-full blur-[120px] pointer-events-none" />

      <div className="glass-panel w-full max-w-md p-8 rounded-2xl border border-aubergine-deep/12 space-y-6 relative z-10 overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-marigold via-aubergine to-ice-silver-border" />
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="text-xs text-aubergine-muted hover:text-aubergine-deep flex items-center gap-1.5 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </button>
        </div>

        <div className="text-center space-y-1.5">
          <h2 className="text-xl font-display font-bold text-aubergine-deep">
            Sign in to AI Health Guard
          </h2>
          <p className="text-xs text-aubergine-muted">
            Access your health profile, medications, appointments, and wellness logs from any device.
          </p>
        </div>

        {/* Google / Gmail OAuth Button */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleGoogleLogin}
            className="w-full py-3 px-4 rounded-xl bg-white text-aubergine-deep border border-aubergine-deep/15 hover:bg-ice-silver-soft font-semibold text-xs flex items-center justify-center gap-2.5 transition shadow-sm cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Continue with Google (Gmail)
          </button>

          {!googleOAuthEnabled && (
            <p className="text-[10px] text-amber-400/90 text-center leading-relaxed">
              Google OAuth button requires <code className="font-mono">GOOGLE_CLIENT_ID</code> &amp; <code className="font-mono">GOOGLE_CLIENT_SECRET</code> in <code className="font-mono">backend/.env</code>. You can sign in right now with Gmail &amp; Password below.
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-white/10" />
          <span className="text-[10px] text-slate-500 uppercase font-mono">or use Gmail credentials</span>
          <div className="flex-1 h-px bg-white/10" />
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/5 border border-white/5">
          {(['login', 'register'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab);
                setErrorMsg(null);
              }}
              className={cn(
                'py-2 rounded-lg text-xs font-semibold transition',
                mode === tab
                  ? 'bg-marigold-soft text-aubergine-deep border border-marigold/40 shadow-xs'
                  : 'text-aubergine-muted hover:text-aubergine-deep'
              )}
            >
              {tab === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 leading-relaxed">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleCredentialsSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <div className="relative">
              <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full Name"
                required
                className="glass-input w-full pl-10 pr-4 py-2.5 text-xs"
              />
            </div>
          )}

          <div className="relative">
            <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="yourname@gmail.com"
              required
              className="glass-input w-full pl-10 pr-4 py-2.5 text-xs"
            />
          </div>

          <div className="relative">
            <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 6 characters)"
              minLength={6}
              required
              className="glass-input w-full pl-10 pr-4 py-2.5 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-medical-primary w-full py-3 text-xs"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === 'login' ? 'Sign In & Load My Data' : 'Create Account & Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
