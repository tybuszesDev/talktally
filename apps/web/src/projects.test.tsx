// The project screens against the MSW mocks, which follow the API's rules: the projects list, the
// template gallery, the engagement editor, the dashboard skeleton and the project settings.
import { createProject, setEngagement } from '@talktally/client';
import { appSyncError, createMockHandlers, mockUsers } from '@talktally/client/mocks';
import { onlineManager } from '@tanstack/react-query';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, renderApp, setUpMockApi, signInAs } from './mocks/testing';

const server = setUpMockApi();

beforeAll(() => {
  // Radix measures the slider thumb, and jsdom has no ResizeObserver.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});

// Fresh handlers for each test, so every test starts without projects.
beforeEach(() => {
  server.use(...createMockHandlers());
});

afterEach(() => {
  onlineManager.setOnline(true);
});

/** A promise that a mock handler waits for, so a test can act while a request is pending. */
function gate() {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  return {
    opened: promise,
    open: () => {
      resolve(undefined);
    },
  };
}

/** Signs in on the projects page, with the projects of `names` created in this order. */
async function signInWithProjects(...names: string[]) {
  const queryClient = renderApp('/sign-in');
  const user = await signInAs(mockUsers.signedIn);
  expect(await screen.findByRole('heading', { name: 'Projects' })).toBeDefined();
  const projects = [];
  for (const [index, name] of names.entries()) {
    projects.push(await createProject({ templateId: index === 0 ? 'renovation' : 'blank', name }));
  }
  return { user, projects, queryClient };
}

function activeRows() {
  return within(screen.getByTestId('projects-active'))
    .getAllByRole('listitem')
    .map((row) => row.textContent);
}

describe('projects list', () => {
  it('starts empty, and the first project from a template gets the whole capacity', async () => {
    const { user } = await signInWithProjects();
    expect((await screen.findByTestId('projects-empty')).textContent).toMatch(/No projects yet/);

    await user.click(screen.getByRole('link', { name: 'New project' }));
    await user.click(await screen.findByLabelText('Renovation'));
    const name = screen.getByLabelText<HTMLInputElement>('Name');
    expect(name.value).toBe('Renovation');
    expect(screen.getByTestId('new-project-share').textContent).toBe(
      'It gets all of your daily capacity.',
    );
    await user.clear(name);
    await user.type(name, 'Bathroom');
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    expect(await screen.findByRole('heading', { name: 'Bathroom' })).toBeDefined();
    expect((await screen.findByTestId('project-engagement')).textContent).toBe(
      'Renovation template · 100% of your daily capacity',
    );
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Work items',
      'Resources',
      'Metrics',
      'Routines',
    ]);

    await user.click(screen.getByRole('link', { name: 'Projects' }));
    await screen.findByTestId('projects-active');
    expect(activeRows()).toEqual(['Bathroom100%']);
    expect(screen.queryByRole('link', { name: 'Change engagement' })).toBeNull();
  });

  it('says that a later project starts paused, and lists it at 0%', async () => {
    const { user } = await signInWithProjects('Bathroom');
    await user.click(screen.getByRole('link', { name: 'New project' }));

    expect((await screen.findByTestId('new-project-share')).textContent).toMatch(
      /^It starts at 0%\. A project at 0% is paused/,
    );
    await user.type(screen.getByLabelText('Name'), ' English');
    await user.click(screen.getByRole('button', { name: 'Create project' }));
    expect(await screen.findByRole('heading', { name: 'Blank English' })).toBeDefined();
    expect(screen.getByTestId('project-engagement').textContent).toBe(
      'Blank template · Paused at 0% of your daily capacity',
    );

    await user.click(screen.getByRole('link', { name: 'Projects' }));
    await screen.findByTestId('projects-active');
    expect(activeRows()).toEqual(['Bathroom100%', 'Blank English0% · Paused']);
    expect(screen.getByRole('link', { name: 'Change engagement' })).toBeDefined();
  });

  it('keeps the name it cannot create a project with and says why', async () => {
    server.use(api.mutation('CreateProject', () => appSyncError('ValidationFailed', 'Invalid')));
    const { user } = await signInWithProjects();
    await user.click(screen.getByRole('link', { name: 'New project' }));
    await user.click(await screen.findByRole('button', { name: 'Create project' }));

    expect((await screen.findByTestId('create-project-error')).textContent).toBe(
      'Use a name of 1 to 200 characters on one line.',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Blank');
  });

  it('shows a project created on another device without a reload', async () => {
    await signInWithProjects();
    await screen.findByTestId('projects-empty');

    await createProject({ templateId: 'blank', name: 'Leaves' });

    expect(await screen.findByText('Leaves', {}, { timeout: 10_000 })).toBeDefined();
  });

  it('shows changes from another device also when the account cannot be loaded', async () => {
    server.use(api.query('Me', () => appSyncError('InternalFailure', 'Failed')));
    await signInWithProjects();
    await screen.findByTestId('projects-empty');

    await createProject({ templateId: 'blank', name: 'Leaves' });

    expect(await screen.findByText('Leaves', {}, { timeout: 10_000 })).toBeDefined();
  });

  it('offers a retry when the projects cannot be loaded', async () => {
    server.use(api.query('Projects', () => appSyncError('InternalFailure', 'Failed')));
    const { user } = await signInWithProjects();

    expect((await screen.findByTestId('projects-error')).textContent).toBe(
      'Your projects could not be loaded. Check your connection and try again.',
    );
    server.use(...createMockHandlers());
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('projects-empty')).toBeDefined();
  });

  it('says when it waits for the connection', async () => {
    await signInWithProjects();
    cleanup();
    onlineManager.setOnline(false);

    renderApp('/projects');

    expect(await screen.findByText(/You are offline/)).toBeDefined();
    act(() => {
      onlineManager.setOnline(true);
    });
    expect(await screen.findByTestId('projects-empty')).toBeDefined();
  });
});

describe('engagement editor', () => {
  async function openEditor(...names: string[]) {
    const signedIn = await signInWithProjects(...names);
    await signedIn.user.click(await screen.findByRole('link', { name: 'Change engagement' }));
    await screen.findByTestId('engagement-shares');
    return signedIn;
  }

  /** Moves the slider of `name` with the keyboard (PageUp and PageDown move by 10). */
  async function press(
    name: string,
    keys: string,
    user: Awaited<ReturnType<typeof openEditor>>['user'],
  ) {
    act(() => {
      screen.getByRole('slider', { name }).focus();
    });
    await user.keyboard(keys);
  }

  const total = () => screen.getByTestId('engagement-total').textContent;
  const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save' });

  it('shows what remains and saves only when the shares add up to 100%', async () => {
    const { user } = await openEditor('Bathroom', 'English');
    expect(total()).toBe('The shares add up to 100%.');
    expect(saveButton().disabled).toBe(true);

    await press('Bathroom', '{PageDown}{PageDown}{PageDown}{PageDown}', user);
    expect(total()).toMatch(/^Remaining: 40%\./);
    expect(saveButton().disabled).toBe(true);

    await press('English', '{PageUp}{PageUp}{PageUp}{PageUp}{PageUp}', user);
    expect(total()).toMatch(/^Over by 10%\./);
    expect(saveButton().disabled).toBe(true);

    await press('English', '{ArrowLeft}'.repeat(10), user);
    expect(total()).toBe('The shares add up to 100%.');
    expect(screen.getByRole('slider', { name: 'English' }).getAttribute('aria-valuetext')).toBe(
      '40%',
    );
    await user.click(saveButton());

    expect(await screen.findByText('Saved')).toBeDefined();
    await user.click(screen.getByRole('link', { name: 'Projects' }));
    await screen.findByTestId('projects-active');
    expect(activeRows()).toEqual(['Bathroom60%', 'English40%']);
  });

  it('shows the saved shares again when the projects changed meanwhile', async () => {
    const { user, projects } = await openEditor('Bathroom', 'English');
    server.use(api.mutation('SetEngagement', () => appSyncError('Conflict', 'Changed')));

    await press('Bathroom', '{PageDown}', user);
    await press('English', '{PageUp}', user);
    await user.click(saveButton());

    expect((await screen.findByTestId('engagement-save-error')).textContent).toMatch(
      /changed meanwhile/,
    );
    expect(screen.getByRole('slider', { name: 'Bathroom' }).getAttribute('aria-valuenow')).toBe(
      String(projects[0]?.engagementPercent),
    );
  });

  it('keeps the moved shares when the save cannot reach the API', async () => {
    const { user } = await openEditor('Bathroom', 'English');
    server.use(api.mutation('SetEngagement', () => appSyncError('InternalFailure', 'Failed')));

    await press('Bathroom', '{PageDown}', user);
    await press('English', '{PageUp}', user);
    await user.click(saveButton());

    expect((await screen.findByTestId('engagement-save-error')).textContent).toMatch(
      /could not be saved/,
    );
    expect(screen.getByRole('slider', { name: 'English' }).getAttribute('aria-valuenow')).toBe(
      '10',
    );
  });

  it('keeps the sliders still while saving, and shows the result of that save', async () => {
    const { user } = await openEditor('Bathroom', 'English');
    const pending = gate();
    server.use(
      api.mutation('SetEngagement', async () => {
        await pending.opened;
        return appSyncError('Conflict', 'Changed');
      }),
    );
    await press('Bathroom', '{PageDown}', user);
    await press('English', '{PageUp}', user);
    await user.click(saveButton());

    await press('English', '{PageUp}', user);
    expect(screen.getByRole('slider', { name: 'English' }).getAttribute('aria-valuenow')).toBe(
      '10',
    );
    pending.open();

    expect((await screen.findByTestId('engagement-save-error')).textContent).toMatch(
      /changed meanwhile/,
    );
    expect(screen.getByRole('slider', { name: 'English' }).getAttribute('aria-valuenow')).toBe('0');
  });

  it('reloads the projects after a rejected save before showing the saved shares', async () => {
    const { user } = await openEditor('Bathroom', 'English');
    let reloads = 0;
    server.use(
      api.mutation('SetEngagement', () => appSyncError('ValidationFailed', 'Missing project')),
      api.query('Projects', () => {
        reloads += 1;
        // Nothing returned: the request goes on to the mock API.
      }),
    );
    await press('Bathroom', '{PageDown}', user);
    await press('English', '{PageUp}', user);
    await user.click(saveButton());

    await screen.findByTestId('engagement-save-error');
    expect(reloads).toBeGreaterThan(0);
  });

  it('keeps the moved shares when the projects cannot be refreshed', async () => {
    const { user } = await openEditor('Bathroom', 'English');
    await press('Bathroom', '{PageDown}', user);
    await press('English', '{PageUp}', user);
    server.use(api.query('Projects', () => appSyncError('InternalFailure', 'Failed')));

    // A project created on another device makes the editor refresh the projects.
    await createProject({ templateId: 'blank', name: 'Leaves' });

    expect(
      (await screen.findByTestId('engagement-refresh-error', {}, { timeout: 10_000 })).textContent,
    ).toMatch(/could not be refreshed/);
    expect(screen.getByRole('slider', { name: 'English' }).getAttribute('aria-valuenow')).toBe(
      '10',
    );
  });

  it('offers a new project when no project is active', async () => {
    renderApp('/sign-in');
    await signInAs(mockUsers.signedIn);
    await screen.findByTestId('projects-empty');
    cleanup();
    renderApp('/engagement');
    expect((await screen.findByTestId('engagement-empty')).textContent).toBe(
      'You have no active projects.',
    );
  });
});

describe('project settings', () => {
  async function openSettings(...names: string[]) {
    const signedIn = await signInWithProjects(...names);
    const first = signedIn.projects[0];
    if (!first) throw new Error('No project');
    cleanup();
    const queryClient = renderApp(`/projects/${first.id}/settings`);
    await screen.findByRole('heading', { name: 'Project settings' });
    return { ...signedIn, queryClient };
  }

  it('renames a project', async () => {
    const { user } = await openSettings('Bathroom');
    const name = screen.getByLabelText('Project name');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save name' }).disabled).toBe(
      true,
    );

    await user.clear(name);
    await user.type(name, 'Bathroom upstairs');
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    expect(await screen.findByText('Saved')).toBeDefined();
    expect((await screen.findByTestId('back-to-project')).textContent).toBe('Bathroom upstairs');
  });

  it('keeps the text typed while the rename is saved', async () => {
    const { user } = await openSettings('Bathroom');
    const pending = gate();
    server.use(
      api.mutation('UpdateProject', async () => {
        await pending.opened;
        // Nothing returned: the request goes on to the mock API.
      }),
    );
    const name = screen.getByLabelText<HTMLInputElement>('Project name');
    await user.clear(name);
    await user.type(name, 'Bathroom upstairs');
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    await user.type(name, ' left');
    pending.open();

    expect(
      await screen.findByText('Bathroom upstairs', { selector: '[data-testid="back-to-project"]' }),
    ).toBeDefined();
    expect(name.value).toBe('Bathroom upstairs left');
    expect(screen.getByTestId('rename-status').textContent).toBe('');
  });

  it('never caches a project saved after sign-out, which the next user could see', async () => {
    const { user, projects, queryClient } = await openSettings('Bathroom');
    const bathroom = projects[0];
    if (!bathroom) throw new Error('No project');
    const pending = gate();
    server.use(
      api.mutation('UpdateProject', async () => {
        await pending.opened;
      }),
    );
    await user.type(screen.getByLabelText('Project name'), ' upstairs');
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByLabelText('Email');
    pending.open();

    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(0);
    });
    expect(queryClient.getQueryData(['projects', bathroom.id])).toBeUndefined();
  });

  it('says so when the project is gone', async () => {
    server.use(api.mutation('UpdateProject', () => appSyncError('NotFound', 'Gone')));
    const { user } = await openSettings('Bathroom');

    await user.type(screen.getByLabelText('Project name'), ' 2');
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    expect((await screen.findByTestId('rename-error')).textContent).toMatch(/changed meanwhile/);
  });

  it('archives a project after a confirmation and gives its share to the others', async () => {
    const { user, projects } = await openSettings('Bathroom', 'English', 'Leaves');
    const [bathroom, english, leaves] = projects;
    if (!bathroom || !english || !leaves) throw new Error('Missing project');
    await setEngagement([
      { projectId: bathroom.id, engagementPercent: 60 },
      { projectId: english.id, engagementPercent: 30 },
      { projectId: leaves.id, engagementPercent: 10 },
    ]);

    await user.click(await screen.findByRole('button', { name: 'Archive project' }));
    expect(screen.getByText(/Archive Bathroom\?/)).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Archive project' }));
    await user.click(screen.getByRole('button', { name: 'Archive' }));

    await screen.findByTestId('projects-archived');
    expect(activeRows()).toEqual(['English75%', 'Leaves25%']);
    expect(within(screen.getByTestId('projects-archived')).getByRole('listitem').textContent).toBe(
      'BathroomArchived',
    );

    await user.click(screen.getByRole('link', { name: /^Bathroom/ }));
    expect((await screen.findByTestId('project-engagement')).textContent).toBe(
      'Renovation template · Archived',
    );
    await user.click(screen.getByRole('link', { name: 'Settings' }));
    expect((await screen.findByTestId('archived-note')).textContent).toMatch(/is archived/);
  });

  it('says that a project does not exist', async () => {
    await signInWithProjects();
    cleanup();
    renderApp('/projects/mock-project-404/settings');
    expect((await screen.findByTestId('project-missing')).textContent).toBe(
      'This project does not exist in your account.',
    );
  });
});
