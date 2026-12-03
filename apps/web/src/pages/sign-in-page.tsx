import {
  AuthError,
  signIn,
  submitNewPassword,
  submitTotpCode,
  type SignInStep,
} from '@talktally/client';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useState, type SubmitEvent } from 'react';

import { Field } from '#components/field';
import { Button } from '#components/ui/button';

import { headline } from '../headline';
import { authFailureMessages, unsupportedStepMessage } from '../messages';

type Step = 'credentials' | 'newPassword' | 'totpCode';

const screens: Record<Step, { heading: string; intro?: string; submit: string; pending: string }> =
  {
    credentials: { heading: 'Sign in', submit: 'Sign in', pending: 'Signing in…' },
    newPassword: {
      heading: 'Choose your password',
      intro: 'This is your first sign-in. Choose a password to replace the temporary one.',
      submit: 'Set password',
      pending: 'Saving…',
    },
    totpCode: {
      heading: 'Enter your code',
      intro: 'Open your authenticator app and enter the 6-digit code for TalkTally.',
      submit: 'Verify',
      pending: 'Verifying…',
    },
  };

/** Sign-in with email and password, then the new password or the TOTP code when Cognito asks. */
export function SignInPage() {
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>('credentials');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const screen = screens[step];

  async function run(attempt: () => Promise<SignInStep>) {
    setPending(true);
    setError(null);
    try {
      const next = await attempt();
      if (next.step === 'done') {
        // Nothing cached for a previous user may show for this one.
        queryClient.clear();
        await router.invalidate();
        await navigate({ to: '/' });
      } else if (next.step === 'unsupported') {
        setStep('credentials');
        setError(unsupportedStepMessage);
      } else {
        setStep(next.step);
      }
    } catch (thrown) {
      const failure = thrown instanceof AuthError ? thrown.failure : 'unknown';
      if (failure === 'sessionExpired') setStep('credentials');
      setError(authFailureMessages[failure]);
    } finally {
      setPending(false);
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => {
      const entry = form.get(name);
      return typeof entry === 'string' ? entry : '';
    };
    if (step === 'credentials') void run(() => signIn(value('email').trim(), value('password')));
    if (step === 'newPassword') void run(() => submitNewPassword(value('newPassword')));
    if (step === 'totpCode') void run(() => submitTotpCode(value('code').trim()));
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-6 py-12">
      <header className="space-y-2">
        <p className="text-text-muted text-sm font-medium">{headline().title}</p>
        <h1 className="text-xl font-semibold">{screen.heading}</h1>
        {screen.intro ? <p className="text-text-muted text-sm">{screen.intro}</p> : null}
      </header>
      {/* A new form per step, so the browser does not carry values between steps. */}
      <form key={step} className="space-y-6" onSubmit={handleSubmit} noValidate>
        {step === 'credentials' ? (
          <>
            <Field
              label="Email"
              name="email"
              type="email"
              autoComplete="username"
              required
              data-testid="sign-in-email"
            />
            <Field
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              data-testid="sign-in-password"
            />
          </>
        ) : null}
        {step === 'newPassword' ? (
          <Field
            label="New password"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            hint="At least 15 characters. A few words make a good password."
            required
            data-testid="new-password"
          />
        ) : null}
        {step === 'totpCode' ? (
          <Field
            label="Code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            data-testid="totp-code"
          />
        ) : null}
        {error ? (
          <p role="alert" className="text-danger text-sm" data-testid="sign-in-error">
            {error}
          </p>
        ) : null}
        <Button
          type="submit"
          className="h-11 w-full"
          disabled={pending}
          data-testid="sign-in-submit"
        >
          {pending ? screen.pending : screen.submit}
        </Button>
      </form>
    </main>
  );
}
