// What the screens say when something fails (DESIGN: say what happened and what to do next).
import type { AuthFailure } from '@talktally/client';

export const authFailureMessages: Record<AuthFailure, string> = {
  wrongCredentials: 'The email or password is incorrect.',
  passwordRejected: 'Use at least 15 characters.',
  wrongCode: 'The code is incorrect. Enter the current code from your authenticator app.',
  sessionExpired: 'The sign-in took too long. Start again.',
  temporaryPasswordExpired:
    'Your temporary password has expired. Ask the administrator for a new invitation.',
  tooManyAttempts: 'Too many attempts. Wait a few minutes and try again.',
  network: 'TalkTally could not reach the server. Check your connection and try again.',
  unknown: 'Something went wrong. Try again.',
};

export const unsupportedStepMessage =
  'This account needs a sign-in step that TalkTally does not offer yet. Contact the administrator.';

export const startupErrorMessage =
  'TalkTally could not load its configuration. Reload the page; if it happens again, the deployment is incomplete.';

export const sessionCheckFailedMessage =
  'TalkTally could not check your session. Check your connection and try again.';

export const settingsSaveFailedMessage = {
  session: 'Your session has ended. Sign in again to save your change.',
  rejected: 'This value cannot be saved. Choose another one.',
  other: 'Your change could not be saved. Check your connection and try again.',
};
