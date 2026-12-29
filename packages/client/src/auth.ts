// Sign-in with the app's own screens: SRP through Amplify Auth (ADR-0004). Invited users set a
// password at their first sign-in, and users with an authenticator app enter its code (ADR-0032).
import {
  confirmSignIn,
  fetchAuthSession,
  signIn as amplifySignIn,
  signOut as amplifySignOut,
  type SignInOutput,
} from 'aws-amplify/auth';

/** What the user does next after a sign-in step. */
export type SignInStep =
  | { step: 'done' }
  | { step: 'newPassword' }
  | { step: 'totpCode' }
  /** A step these screens do not offer, such as a password reset by the administrator. */
  | { step: 'unsupported'; name: string };

export type AuthFailure =
  | 'wrongCredentials'
  | 'passwordRejected'
  | 'wrongCode'
  | 'sessionExpired'
  | 'temporaryPasswordExpired'
  | 'tooManyAttempts'
  | 'network'
  | 'unknown';

export class AuthError extends Error {
  override readonly name = 'AuthError';

  constructor(
    readonly failure: AuthFailure,
    options?: { cause?: unknown },
  ) {
    super(`Sign-in failed: ${failure}`, options);
  }
}

export interface Session {
  /** The Cognito `sub`, the owner ID of the user's data. */
  userId: string;
  email: string;
}

function toStep({ nextStep }: SignInOutput): SignInStep {
  switch (nextStep.signInStep) {
    case 'DONE':
      return { step: 'done' };
    case 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED':
      return { step: 'newPassword' };
    case 'CONFIRM_SIGN_IN_WITH_TOTP_CODE':
      return { step: 'totpCode' };
    default:
      return { step: 'unsupported', name: nextStep.signInStep };
  }
}

/**
 * Maps Cognito's exceptions to what the screens tell the user. NotAuthorizedException covers
 * several cases that only its message tells apart.
 * https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_RespondToAuthChallenge.html#API_RespondToAuthChallenge_Errors
 */
function toAuthError(error: unknown): AuthError {
  const { name, message } = error instanceof Error ? error : { name: '', message: '' };
  const failure = ((): AuthFailure => {
    switch (name) {
      case 'NotAuthorizedException':
        if (/session is expired/i.test(message)) return 'sessionExpired';
        if (/temporary password has expired/i.test(message)) return 'temporaryPasswordExpired';
        if (/attempts exceeded/i.test(message)) return 'tooManyAttempts';
        return 'wrongCredentials';
      case 'UserNotFoundException':
      case 'EmptySignInUsername':
      case 'EmptySignInPassword':
        return 'wrongCredentials';
      case 'InvalidPasswordException':
        return 'passwordRejected';
      case 'CodeMismatchException':
      case 'ExpiredCodeException':
        return 'wrongCode';
      case 'LimitExceededException':
      case 'TooManyRequestsException':
      case 'TooManyFailedAttemptsException':
        return 'tooManyAttempts';
      case 'NetworkError':
        return 'network';
      default:
        return 'unknown';
    }
  })();
  return new AuthError(failure, { cause: error });
}

async function step(attempt: () => Promise<SignInOutput>): Promise<SignInStep> {
  try {
    return toStep(await attempt());
  } catch (error) {
    throw toAuthError(error);
  }
}

/** Raised by every sign-out, so work started in one session can tell that the session ended. */
let signOuts = 0;

/** Changes with every sign-out: a result that arrives with another value belongs to an ended session. */
export function sessionGeneration(): number {
  return signOuts;
}

async function endSession(): Promise<void> {
  signOuts += 1;
  await amplifySignOut();
}

/**
 * Starts a sign-in with email and password (SRP: the password never leaves the device). Tokens
 * that Amplify kept after a failed refresh are dropped first, so the new sign-in always wins.
 */
export function signIn(email: string, password: string): Promise<SignInStep> {
  return step(async () => {
    try {
      return await amplifySignIn({ username: email, password });
    } catch (error) {
      if ((error as Error | null)?.name !== 'UserAlreadyAuthenticatedException') throw error;
      await endSession();
      return amplifySignIn({ username: email, password });
    }
  });
}

/** Sets the user's own password at the first sign-in with a temporary password. */
export function submitNewPassword(password: string): Promise<SignInStep> {
  return step(() => confirmSignIn({ challengeResponse: password }));
}

/** Completes a sign-in with the code from the user's authenticator app. */
export function submitTotpCode(code: string): Promise<SignInStep> {
  return step(() => confirmSignIn({ challengeResponse: code }));
}

/** Signs out on this device and revokes the refresh token. */
export async function signOut(): Promise<void> {
  await endSession();
}

/**
 * The signed-in user, or `null`. Refreshes expired tokens; rejects when the refresh fails for a
 * passing reason (such as the network), because the session may still be valid.
 */
export async function currentSession(): Promise<Session | null> {
  const { tokens } = await fetchAuthSession();
  const claims = tokens?.idToken?.payload;
  if (typeof claims?.sub !== 'string' || typeof claims.email !== 'string') return null;
  return { userId: claims.sub, email: claims.email };
}
