import { currentSession } from '@talktally/client';
import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useRouter,
  type RouterHistory,
} from '@tanstack/react-router';

import { Button } from '#components/ui/button';

import { sessionCheckFailedMessage } from './messages';
import { AccountPage } from './pages/account-page';
import { AppLayout } from './pages/app-layout';
import { EngagementPage } from './pages/engagement-page';
import { NewProjectPage } from './pages/new-project-page';
import { ProjectPage } from './pages/project-page';
import { ProjectSettingsPage } from './pages/project-settings-page';
import { ProjectsPage } from './pages/projects-page';
import { SignInPage } from './pages/sign-in-page';

interface RouterContext {
  queryClient: QueryClient;
}

/** The session; `null` also when it cannot be checked, so the sign-in form stays usable. */
async function sessionOrNull() {
  try {
    return await currentSession();
  } catch {
    return null;
  }
}

/** The session could not be refreshed (for example offline); it may still be valid. */
function SessionCheckFailed() {
  const router = useRouter();
  return (
    <main className="mx-auto max-w-sm space-y-4 px-6 py-24">
      <p role="alert" className="text-danger text-sm" data-testid="session-error">
        {sessionCheckFailedMessage}
      </p>
      <Button
        variant="outline"
        className="h-11"
        onClick={() => void router.invalidate()}
        data-testid="session-retry"
      >
        Try again
      </Button>
    </main>
  );
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  beforeLoad: async () => {
    if (await sessionOrNull()) throw redirect({ to: '/' });
  },
  component: SignInPage,
});

/** The pages after sign-in, in one layout. Without a session they lead to the sign-in page. */
const signedInRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'signed-in',
  // Only a missing session leads to the sign-in page; a failed refresh shows SessionCheckFailed.
  beforeLoad: async () => {
    const session = await currentSession();
    if (!session) throw redirect({ to: '/sign-in' });
    return { session };
  },
  component: AppLayout,
  errorComponent: SessionCheckFailed,
});

/** The projects list is the start page. */
const indexRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/projects' });
  },
});

const projectsRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: 'projects',
  component: ProjectsPage,
});

const newProjectRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: 'projects/new',
  component: NewProjectPage,
});

const projectRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: 'projects/$projectId',
  component: ProjectPage,
});

const projectSettingsRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: 'projects/$projectId/settings',
  component: ProjectSettingsPage,
});

const engagementRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: 'engagement',
  component: EngagementPage,
});

const accountRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: 'account',
  component: AccountPage,
});

const routeTree = rootRoute.addChildren([
  signInRoute,
  signedInRoute.addChildren([
    indexRoute,
    projectsRoute,
    newProjectRoute,
    projectRoute,
    projectSettingsRoute,
    engagementRoute,
    accountRoute,
  ]),
]);

/**
 * The app's routes. Browser history by default; the desktop app will pass hash history, because
 * `file://` has no server for deep links (ADR-0010).
 */
export function createAppRouter({
  queryClient,
  history,
}: {
  queryClient: QueryClient;
  history?: RouterHistory;
}) {
  return createRouter({
    routeTree,
    context: { queryClient },
    ...(history ? { history } : {}),
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
