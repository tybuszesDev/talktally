import { ApiError, useProjects, useSetEngagement, type Project } from '@talktally/client';
import { Link } from '@tanstack/react-router';
import { useState, type SubmitEvent } from 'react';

import { QueryFallback, RefreshFailed, usableData } from '#components/query-fallback';
import { Button } from '#components/ui/button';
import { Slider } from '#components/ui/slider';

import { saveFailedMessage } from '../project-text';

/** Shares the user has moved but not saved yet, by project ID. */
type Draft = Readonly<Record<string, number>>;

function totalText(total: number): string {
  if (total === 100) return 'The shares add up to 100%.';
  return total < 100
    ? `Remaining: ${String(100 - total)}%. The shares must add up to 100% before you save.`
    : `Over by ${String(total - 100)}%. The shares must add up to 100% before you save.`;
}

/** A failure after which the saved shares differ from what the user saw: they are reloaded. */
function projectsChanged(error: Error): boolean {
  return (
    error instanceof ApiError &&
    ['Conflict', 'NotFound', 'ValidationFailed'].includes(error.errorType)
  );
}

function ShareRow({
  project,
  value,
  disabled,
  onChange,
}: {
  project: Project;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const valueText = value === 0 ? '0%, paused' : `${String(value)}%`;
  return (
    <li className="space-y-1 py-3">
      <div className="flex items-baseline justify-between gap-4">
        <span className="min-w-0 truncate" id={`share-${project.id}`}>
          {project.name}
        </span>
        <span className="text-text-muted shrink-0 text-sm tabular-nums" aria-hidden="true">
          {value === 0 ? '0% · Paused' : `${String(value)}%`}
        </span>
      </div>
      <Slider
        value={[value]}
        min={0}
        max={100}
        step={1}
        disabled={disabled}
        onValueChange={([next]) => {
          if (next !== undefined) onChange(next);
        }}
        thumbProps={{
          'aria-labelledby': `share-${project.id}`,
          'aria-valuetext': valueText,
          'data-testid': `share-${project.id}`,
        }}
      />
    </li>
  );
}

function EngagementForm({ active }: { active: readonly Project[] }) {
  const save = useSetEngagement();
  const [draft, setDraft] = useState<Draft>();
  const valueOf = (project: Project) => draft?.[project.id] ?? project.engagementPercent;
  const total = active.reduce((sum, project) => sum + valueOf(project), 0);
  const changed = active.some((project) => valueOf(project) !== project.engagementPercent);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (total !== 100 || !changed) return;
    save.mutate(
      active.map((project) => ({ projectId: project.id, engagementPercent: valueOf(project) })),
      {
        onSuccess: () => {
          setDraft(undefined);
        },
        onError: (error) => {
          if (projectsChanged(error)) setDraft(undefined);
        },
      },
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <ul className="divide-border border-border divide-y border-y" data-testid="engagement-shares">
        {active.map((project) => (
          <ShareRow
            key={project.id}
            project={project}
            value={valueOf(project)}
            // While a save is pending the shares stay as they were sent, so its result applies.
            disabled={save.isPending}
            onChange={(value) => {
              setDraft({ ...draft, [project.id]: value });
              save.reset();
            }}
          />
        ))}
      </ul>
      <p
        id="engagement-total"
        role="status"
        className="text-sm tabular-nums"
        data-testid="engagement-total"
      >
        {totalText(total)}
      </p>
      {save.isError ? (
        <p role="alert" className="text-danger text-sm" data-testid="engagement-save-error">
          {projectsChanged(save.error)
            ? 'Your projects changed meanwhile, for example on another device. The saved shares are shown again; adjust them and save.'
            : saveFailedMessage(save.error)}
        </p>
      ) : null}
      <div className="flex items-center gap-4">
        <Button
          type="submit"
          className="h-11"
          disabled={total !== 100 || !changed || save.isPending}
          aria-describedby="engagement-total"
          data-testid="engagement-save"
        >
          Save
        </Button>
        <p role="status" className="text-text-muted text-sm" data-testid="engagement-status">
          {save.isPending ? 'Saving…' : save.isSuccess && !changed ? 'Saved' : ''}
        </p>
      </div>
    </form>
  );
}

/**
 * The engagement editor: the active projects divide the daily capacity between them, and the
 * shares are saved together once they add up to 100% (DOMAIN, "Daily plan allocation").
 */
export function EngagementPage() {
  const projects = useProjects();
  const data = usableData(projects);
  const active = data?.filter(({ status }) => status === 'ACTIVE') ?? [];
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Engagement</h1>
        <p className="text-text-muted text-sm">
          Divide your daily capacity between your active projects. A project at 0% is paused: it
          keeps its data but gets no plan suggestions.
        </p>
      </div>
      {data === undefined ? (
        <QueryFallback
          query={projects}
          loading="Loading your projects…"
          failed="Your projects could not be loaded."
          testId="engagement"
        />
      ) : active.length === 0 ? (
        <div className="space-y-3">
          <p className="text-text-muted text-sm" data-testid="engagement-empty">
            You have no active projects.
          </p>
          <Button asChild variant="outline" className="h-11">
            <Link to="/projects/new" data-testid="engagement-new-project">
              New project
            </Link>
          </Button>
        </div>
      ) : (
        <>
          <RefreshFailed query={projects} testId="engagement" />
          <EngagementForm active={active} />
        </>
      )}
    </div>
  );
}
