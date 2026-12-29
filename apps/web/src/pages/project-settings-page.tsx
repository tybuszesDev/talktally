import { useArchiveProject, useProject, useUpdateProject, type Project } from '@talktally/client';
import { nameSchema } from '@talktally/domain';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState, type SubmitEvent } from 'react';

import { Field } from '#components/field';
import { QueryFallback, RefreshFailed, usableData } from '#components/query-fallback';
import { Button } from '#components/ui/button';

import { saveFailedMessage } from '../project-text';
import { ProjectMissing } from './project-page';

function RenameForm({ project }: { project: Project }) {
  const update = useUpdateProject();
  // `undefined` until the user types, so a name changed on another device shows here.
  const [typedName, setTypedName] = useState<string>();
  const name = typedName ?? project.name;
  const valid = nameSchema.safeParse(name).success && name.trim() !== project.name;

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    const submitted = name;
    update.mutate(
      { id: project.id, name: submitted.trim() },
      {
        // Text typed while the rename was saved stays in the field.
        onSuccess: () => {
          setTypedName((typed) => (typed === submitted ? undefined : typed));
        },
      },
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <Field
        label="Project name"
        value={name}
        maxLength={200}
        onChange={(event) => {
          setTypedName(event.target.value);
        }}
        data-testid="rename-name"
      />
      <div className="flex items-center gap-4">
        <Button
          type="submit"
          className="h-11"
          disabled={!valid || update.isPending}
          data-testid="rename-save"
        >
          Save name
        </Button>
        <p role="status" className="text-text-muted text-sm" data-testid="rename-status">
          {update.isPending
            ? 'Saving…'
            : update.isSuccess && typedName === undefined
              ? 'Saved'
              : ''}
        </p>
      </div>
      {update.isError ? (
        <p role="alert" className="text-danger text-sm" data-testid="rename-error">
          {saveFailedMessage(update.error)}
        </p>
      ) : null}
    </form>
  );
}

function ArchiveSection({ project }: { project: Project }) {
  const archive = useArchiveProject();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);

  if (project.status === 'ARCHIVED') {
    return (
      <p className="text-text-muted text-sm" data-testid="archived-note">
        This project is archived. It keeps its data and gets no plan suggestions.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-text-muted text-sm">
        An archived project keeps its data but gets no plan suggestions. Its share of{' '}
        {project.engagementPercent}% goes to your other active projects.
      </p>
      {confirming ? (
        <div className="space-y-3" role="group" aria-labelledby="archive-question">
          <p id="archive-question" className="text-sm font-medium">
            Archive {project.name}? An archived project cannot be made active again.
          </p>
          <div className="flex gap-2">
            <Button
              variant="destructive"
              className="h-11"
              disabled={archive.isPending}
              onClick={() => {
                archive.mutate(project.id, {
                  onSuccess: () => void navigate({ to: '/projects' }),
                });
              }}
              data-testid="archive-confirm"
            >
              Archive
            </Button>
            <Button
              variant="ghost"
              className="h-11"
              onClick={() => {
                setConfirming(false);
              }}
              data-testid="archive-cancel"
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="outline"
          className="h-11"
          onClick={() => {
            setConfirming(true);
          }}
          data-testid="archive-project"
        >
          Archive project
        </Button>
      )}
      {archive.isError ? (
        <p role="alert" className="text-danger text-sm" data-testid="archive-error">
          {saveFailedMessage(archive.error)}
        </p>
      ) : null}
    </div>
  );
}

/** Renaming and archiving a project. */
export function ProjectSettingsPage() {
  const { projectId } = useParams({ from: '/signed-in/projects/$projectId/settings' });
  const project = useProject(projectId);
  const data = usableData(project);
  if (data === undefined) {
    return (
      <QueryFallback
        query={project}
        loading="Loading the project…"
        failed="The project could not be loaded."
        testId="project"
      />
    );
  }
  if (data === null) return <ProjectMissing />;
  return (
    <div className="space-y-8">
      <RefreshFailed query={project} testId="project" />
      <div className="space-y-1">
        <Link
          to="/projects/$projectId"
          params={{ projectId }}
          className="text-text-muted hover:text-text inline-flex min-h-11 items-center text-sm break-all"
          data-testid="back-to-project"
        >
          {data.name}
        </Link>
        <h1 className="text-xl font-semibold">Project settings</h1>
      </div>
      <section aria-labelledby="rename-heading" className="space-y-4">
        <h2 id="rename-heading" className="font-semibold">
          Name
        </h2>
        <RenameForm project={data} />
      </section>
      <section aria-labelledby="archive-heading" className="border-border space-y-4 border-t pt-6">
        <h2 id="archive-heading" className="font-semibold">
          Archive
        </h2>
        <ArchiveSection project={data} />
      </section>
    </div>
  );
}
