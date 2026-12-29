import { watchChanges } from '@talktally/client';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useRouteContext } from '@tanstack/react-router';
import { useEffect } from 'react';

import { Button } from '#components/ui/button';
import { useSignOut } from '#hooks/use-sign-out';

import { headline } from '../headline';

const navLinkClass =
  'text-text-muted hover:text-text aria-[current=page]:text-text inline-flex h-11 items-center rounded-md px-2 text-sm aria-[current=page]:font-medium';

/** The frame of every page after sign-in: the navigation, and live updates of the user's data. */
export function AppLayout() {
  const { session } = useRouteContext({ from: '/signed-in' });
  const queryClient = useQueryClient();
  const signOut = useSignOut();

  // Changes made on another device reach every page as signals (ADR-0018). The session names the
  // user, so the signals start even when `me` cannot be loaded.
  const ownerId = session.userId;
  useEffect(() => watchChanges(queryClient, ownerId), [queryClient, ownerId]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
      <header className="border-border flex items-center justify-between gap-2 border-b pb-4">
        <p className="font-semibold">{headline().title}</p>
        <nav aria-label="Main" className="flex items-center">
          <Link to="/projects" className={navLinkClass} data-testid="nav-projects">
            Projects
          </Link>
          <Link to="/account" className={navLinkClass} data-testid="nav-account">
            Account
          </Link>
          <Button
            variant="ghost"
            className="text-text-muted h-11 px-2 font-normal"
            onClick={() => void signOut()}
            data-testid="sign-out"
          >
            Sign out
          </Button>
        </nav>
      </header>
      <main className="pt-8">
        <Outlet />
      </main>
    </div>
  );
}
