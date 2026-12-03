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

const accountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  // Only a missing session leads to the sign-in page; a failed refresh shows SessionCheckFailed.
  beforeLoad: async () => {
    const session = await currentSession();
    if (!session) throw redirect({ to: '/sign-in' });
    return { session };
  },
  component: AccountPage,
  errorComponent: SessionCheckFailed,
});

const routeTree = rootRoute.addChildren([signInRoute, accountRoute]);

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
