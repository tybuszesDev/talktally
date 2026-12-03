import { currentSession } from '@talktally/client';
import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';

import { AccountPage } from './pages/account-page';
import { SignInPage } from './pages/sign-in-page';

interface RouterContext {
  queryClient: QueryClient;
}

/** The session, or `null` when there is none or it cannot be refreshed. */
async function sessionOrNull() {
  try {
    return await currentSession();
  } catch {
    return null;
  }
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
  beforeLoad: async () => {
    const session = await sessionOrNull();
    if (!session) throw redirect({ to: '/sign-in' });
    return { session };
  },
  component: AccountPage,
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
