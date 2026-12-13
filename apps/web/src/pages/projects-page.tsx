import { useProjects, type Project } from '@talktally/client';
import { Link } from '@tanstack/react-router';

import { QueryFallback } from '#components/query-fallback';
import { Button } from '#components/ui/button';

import { shareText } from '../project-text';

function ProjectRow({ project }: { project: Project }) {
  return (
    <li>
      <Link
        to="/projects/$projectId"
        params={{ projectId: project.id }}
        className="hover:bg-surface flex min-h-11 items-center justify-between gap-4 px-2 py-3"
        data-testid={`project-${project.id}`}
      >
        <span className="min-w-0 truncate">{project.name}</span>
        <span className="text-text-muted shrink-0 text-sm tabular-nums">{shareText(project)}</span>
      </Link>
    </li>
  );
}

function ProjectList({ projects }: { projects: readonly Project[] }) {
  const active = projects.filter(({ status }) => status === 'ACTIVE');
  const archived = projects.filter(({ status }) => status === 'ARCHIVED');
  if (projects.length === 0) {
    return (
      <p className="text-text-muted text-sm" data-testid="projects-empty">
        No projects yet. Start one from a template.
      </p>
    );
  }
  return (
    <>
      {active.length > 0 ? (
        <section aria-labelledby="active-heading" className="space-y-3">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="active-heading" className="font-semibold">
              Active
            </h2>
            <p className="text-text-muted text-sm">Share of your daily capacity</p>
          </div>
          <ul
            className="divide-border border-border divide-y border-y"
            data-testid="projects-active"
          >
            {active.map((project) => (
              <ProjectRow key={project.id} project={project} />
            ))}
          </ul>
          {active.length > 1 ? (
            <Button asChild variant="outline" className="h-11">
              <Link to="/engagement" data-testid="change-engagement">
                Change engagement
              </Link>
            </Button>
          ) : null}
        </section>
      ) : null}
      {archived.length > 0 ? (
        <section aria-labelledby="archived-heading" className="space-y-3">
          <h2 id="archived-heading" className="font-semibold">
            Archived
          </h2>
          <ul
            className="divide-border border-border divide-y border-y"
            data-testid="projects-archived"
          >
            {archived.map((project) => (
              <ProjectRow key={project.id} project={project} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** The start page: the user's projects with their engagement shares. */
export function ProjectsPage() {
  const projects = useProjects();
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">Projects</h1>
        <Button asChild className="h-11">
          <Link to="/projects/new" data-testid="new-project">
            New project
          </Link>
        </Button>
      </div>
      {projects.isSuccess ? (
        <ProjectList projects={projects.data} />
      ) : (
        <QueryFallback
          query={projects}
          loading="Loading your projects…"
          failed="Your projects could not be loaded."
          testId="projects"
        />
      )}
    </div>
  );
}
