import { useProject, useTemplates, type Project } from '@talktally/client';
import { Link, useParams } from '@tanstack/react-router';

import { QueryFallback } from '#components/query-fallback';
import { Button } from '#components/ui/button';

import { moduleNames, orderedModules } from '../project-text';

/** Shown instead of a project the user does not have, for example after a wrong link. */
export function ProjectMissing() {
  return (
    <div className="space-y-3">
      <p className="text-sm" data-testid="project-missing">
        This project does not exist in your account.
      </p>
      <Button asChild variant="outline" className="h-11">
        <Link to="/projects" data-testid="project-missing-back">
          All projects
        </Link>
      </Button>
    </div>
  );
}

function engagementText({ status, engagementPercent }: Project): string {
  if (status === 'ARCHIVED') return 'Archived';
  if (engagementPercent === 0) return 'Paused at 0% of your daily capacity';
  return `${String(engagementPercent)}% of your daily capacity`;
}

/**
 * The project dashboard: the project and a section for each enabled module. The modules fill
 * their sections in later features; the sections follow from the modules, not from the template
 * (ADR-0009).
 */
function Dashboard({ project }: { project: Project }) {
  // The template's name is known once the templates have loaded; until then the line leaves it out.
  const template = useTemplates().data?.find(({ id }) => id === project.templateId);
  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="text-xl font-semibold break-words" data-testid="project-name">
            {project.name}
          </h1>
          <p className="text-text-muted text-sm" data-testid="project-engagement">
            {[template ? `${template.name} template` : undefined, engagementText(project)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <Button asChild variant="outline" className="h-11 shrink-0">
          <Link
            to="/projects/$projectId/settings"
            params={{ projectId: project.id }}
            data-testid="project-settings"
          >
            Settings
          </Link>
        </Button>
      </div>
      {orderedModules(project.modules).map((module) => (
        <section
          key={module}
          aria-labelledby={`module-${module}`}
          className="border-border space-y-1 border-t pt-4"
          data-testid={`module-${module}`}
        >
          <h2 id={`module-${module}`} className="font-semibold">
            {moduleNames[module]}
          </h2>
          <p className="text-text-muted text-sm">Shown here in a later version.</p>
        </section>
      ))}
    </div>
  );
}

export function ProjectPage() {
  const { projectId } = useParams({ from: '/signed-in/projects/$projectId' });
  const project = useProject(projectId);
  if (!project.isSuccess) {
    return (
      <QueryFallback
        query={project}
        loading="Loading the project…"
        failed="The project could not be loaded."
        testId="project"
      />
    );
  }
  return project.data ? <Dashboard project={project.data} /> : <ProjectMissing />;
}
