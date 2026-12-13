// Shared client of the web, capture and mobile apps: sign-in, GraphQL requests and the TanStack
// Query hooks (ADR-0010). Platform-neutral: no DOM, React Native or AWS SDK imports.
export { ApiError } from './api';
export {
  AuthError,
  currentSession,
  signIn,
  signOut,
  submitNewPassword,
  submitTotpCode,
} from './auth';
export type { AuthFailure, Session, SignInStep } from './auth';
export { watchChanges } from './changes';
export type { ChangeSignal } from './changes';
export { isClientOutdated } from './client-version';
export { clientConfigSchema, configureClient } from './config';
export type { ClientConfig } from './config';
export {
  apiFailureContext,
  createTestError,
  errorReportingOptions,
  isTestErrorRequested,
} from './error-reporting';
export { languageName } from './language-name';
export {
  fetchMe,
  meQueryKey,
  meQueryOptions,
  updateSettings,
  useMe,
  useUpdateSettings,
} from './me';
export type { Me, SettingsChanges } from './me';
export {
  createProject,
  setEngagement,
  useArchiveProject,
  useCreateProject,
  useProject,
  useProjects,
  useSetEngagement,
  useTemplates,
  useUpdateProject,
} from './projects';
export type { Project, ProjectModule, Template } from './projects';
export { createQueryClient } from './query-client';
export type { QueryClientOptions } from './query-client';
