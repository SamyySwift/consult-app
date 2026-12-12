import React, { useEffect, useState } from 'react';
import { ArrowLeft, LogIn, MailCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { adminLogin, adminSignup, fetchAuthConfig, resendAdminCode } from '../lib/api';
import { Alert, Button, Field, Input } from '../components/ui';

const RESEND_WAIT_S = 30;

/**
 * Sign-in and sign-up for dispatch staff. Both end on the same step: a
 * 6-digit code emailed to the admin.
 */
export function LoginView() {
  const { verifyCode, expired } = useAuth();
  const [mode, setMode] = useState('signin'); // signin | signup | code
  const [signupEnabled, setSignupEnabled] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Set once a code has been emailed: { challenge, purpose, sentTo }
  const [pending, setPending] = useState(null);
  const [code, setCode] = useState('');
  const [resendIn, setResendIn] = useState(0);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchAuthConfig().then((c) => setSignupEnabled(!!c.signupEnabled)).catch(() => {});
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const switchMode = (next) => {
    setMode(next);
    setError('');
    setNotice('');
    setCode('');
  };

  const codeSent = (result) => {
    setPending(result);
    setResendIn(RESEND_WAIT_S);
    switchMode('code');
  };

  const run = async (action) => {
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await action();
    } catch (err) {
      if (err.code === 'CHALLENGE_EXPIRED') {
        switchMode(pending?.purpose === 'signup' ? 'signup' : 'signin');
      }
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (mode === 'signin') {
      run(async () => codeSent(await adminLogin(email, password)));
    } else if (mode === 'signup') {
      run(async () => codeSent(await adminSignup({ firstName, lastName, email, password })));
    } else {
      // On success the app swaps this screen for the dashboard
      run(() => verifyCode(pending.challenge, code));
    }
  };

  const handleResend = () =>
    run(async () => {
      const result = await resendAdminCode(pending.challenge);
      setPending(result);
      setResendIn(RESEND_WAIT_S);
      setCode('');
      setNotice(`A new code is on its way to ${result.sentTo}.`);
    });

  const heading = {
    signin: { title: 'Admin sign-in', subtitle: 'Dispatch command centre' },
    signup: { title: 'Create admin account', subtitle: "We'll email you a code to confirm it" },
    code: {
      title: 'Check your email',
      subtitle: `Enter the 6-digit code we sent to ${pending?.sentTo ?? 'your email'}`,
    },
  }[mode];

  return (
    <>
      <div aria-hidden className="aurora fixed inset-0 -z-10 pointer-events-none" />
      <main className="min-h-screen grid place-items-center px-5 py-10">
        <form
          key={mode}
          onSubmit={handleSubmit}
          className="glass w-full max-w-[420px] flex flex-col gap-5 p-8 rounded-sheet shadow-float animate-enter"
        >
          <div className="flex flex-col items-center gap-2.5">
            <img src="/logo_white.png" alt="" className="w-[64px] select-none" draggable={false} />
            <span className="text-[11px] font-bold uppercase tracking-[2px] text-white/55">Full Speed Logistics</span>
          </div>

          <div className="text-center">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.5px] text-white">{heading.title}</h1>
            <p className="mt-1 text-[14px] text-white/60">{heading.subtitle}</p>
          </div>

          {error ? (
            <Alert tone="error">{error}</Alert>
          ) : notice ? (
            <Alert tone="success">{notice}</Alert>
          ) : (
            expired && mode === 'signin' && <Alert tone="warning">Your session has ended. Please sign in again.</Alert>
          )}

          {mode === 'signup' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name">
                <Input autoComplete="given-name" autoFocus required value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </Field>
              <Field label="Last name">
                <Input autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </Field>
            </div>
          )}

          {mode !== 'code' && (
            <>
              <Field label="Email">
                <Input
                  type="email"
                  autoComplete="username"
                  autoFocus={mode === 'signin'}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                />
              </Field>

              <Field label="Password" hint={mode === 'signup' ? 'At least 10 characters' : undefined}>
                <Input
                  type="password"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  required
                  minLength={mode === 'signup' ? 10 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'Choose a password' : 'Your password'}
                />
              </Field>
            </>
          )}

          {mode === 'code' && (
            <Field label="Verification code">
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                maxLength={6}
                pattern="\d{6}"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="text-center text-[22px] font-bold tracking-[10px]"
              />
            </Field>
          )}

          <Button
            type="submit"
            icon={mode === 'signin' ? LogIn : mode === 'signup' ? UserPlus : MailCheck}
            loading={submitting}
            disabled={mode === 'code' && code.length !== 6}
            className="mt-1"
          >
            {mode === 'signin' ? 'Continue' : mode === 'signup' ? 'Create account' : 'Verify and continue'}
          </Button>

          <div className="flex flex-col items-center gap-1 text-[13px] text-white/60">
            {mode === 'signin' && signupEnabled && (
              <p>
                New to the dashboard?{' '}
                <button type="button" onClick={() => switchMode('signup')} className="font-semibold text-accent hover:text-accent-light cursor-pointer">
                  Create an account
                </button>
              </p>
            )}
            {mode === 'signup' && (
              <p>
                Already have an account?{' '}
                <button type="button" onClick={() => switchMode('signin')} className="font-semibold text-accent hover:text-accent-light cursor-pointer">
                  Sign in
                </button>
              </p>
            )}
            {mode === 'code' && (
              <>
                <p>
                  Didn't get it?{' '}
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={resendIn > 0 || submitting}
                    className="font-semibold text-accent hover:text-accent-light cursor-pointer disabled:text-white/40 disabled:cursor-not-allowed"
                  >
                    {resendIn > 0 ? `Send a new code in ${resendIn}s` : 'Send a new code'}
                  </button>
                </p>
                <button
                  type="button"
                  onClick={() => switchMode(pending?.purpose === 'signup' ? 'signup' : 'signin')}
                  className="inline-flex items-center gap-1 mt-1 hover:text-white cursor-pointer"
                >
                  <ArrowLeft size={14} /> Use a different email
                </button>
              </>
            )}
          </div>
        </form>
      </main>
    </>
  );
}
