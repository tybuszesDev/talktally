import {
  useCreateProject,
  useProjects,
  useTemplates,
  type Project,
  type Template,
} from '@talktally/client';
import { nameSchema, newProjectShare } from '@talktally/domain';
import { useNavigate } from '@tanstack/react-router';
import { cn } from 'cn';
import { useId, useState, type SubmitEvent } from 'react';

import { Field } from '#components/field';
import { QueryFallback, RefreshFailed, usableData } from '#components/query-fallback';
import { Button } from '#components/ui/button';

import { moduleNames, orderedModules, saveFailedMessage } from '../project-text';

/** What a new project's share will be, as the API decides it (DOMAIN, "Daily plan allocation"). */
function startingShare(projects: readonly Project[]): number {
  return newProjectShare(
    projects
      .filter(({ status }) => status === 'ACTIVE')
      .map(({ id, engagementPercent }) => ({ projectId: id, engagementPercent })),
  );
}

function TemplateOption({
  template,
  checked,
  onSelect,
}: {
  template: Template;
  checked: boolean;
  onSelect: () => void;
}) {
  const id = useId();
  return (
    <div
      className={cn(
        'relative flex gap-3 rounded-md border p-4',
        checked ? 'border-text' : 'border-border',
      )}
    >
      <input
        id={id}
        type="radio"
        name="template"
        value={template.id}
        checked={checked}
        onChange={onSelect}
        aria-describedby={`${id}-description`}
        className="accent-text relative z-10 mt-1 size-4 shrink-0"
        data-testid={`template-${template.id}`}
      />
      <div className="space-y-1">
        {/* The label covers the whole card, so a click anywhere on it chooses the template. */}
        <label
          htmlFor={id}
          className="block cursor-pointer font-medium after:absolute after:inset-0"
        >
          {template.name}
        </label>
        <p id={`${id}-description`} className="text-text-muted text-sm">
          {template.description}
        </p>
        <p className="text-text-muted text-xs">
          {orderedModules(template.modules)
            .map((module) => moduleNames[module])
            .join(' · ')}
        </p>
      </div>
    </div>
  );
}

function NewProjectForm({
  templates,
  projects,
}: {
  templates: readonly Template[];
  projects: readonly Project[];
}) {
  const create = useCreateProject();
  const navigate = useNavigate();
  const [templateId, setTemplateId] = useState(templates[0]?.id);
  // Until the user types a name, the name follows the chosen template.
  const [typedName, setTypedName] = useState<string>();
  const template = templates.find(({ id }) => id === templateId);
  const name = typedName ?? template?.name ?? '';
  const valid = template !== undefined && nameSchema.safeParse(name).success;
  const share = startingShare(projects);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    create.mutate(
      { templateId: template.id, name: name.trim() },
      {
        onSuccess: (project) =>
          void navigate({ to: '/projects/$projectId', params: { projectId: project.id } }),
      },
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <fieldset className="space-y-3">
        <legend className="mb-3 text-sm font-medium">Template</legend>
        {templates.map((option) => (
          <TemplateOption
            key={option.id}
            template={option}
            checked={option.id === templateId}
            onSelect={() => {
              setTemplateId(option.id);
            }}
          />
        ))}
      </fieldset>
      <Field
        label="Name"
        value={name}
        maxLength={200}
        onChange={(event) => {
          setTypedName(event.target.value);
        }}
        data-testid="project-name"
      />
      <p className="text-text-muted text-sm" data-testid="new-project-share">
        {share === 100
          ? 'It gets all of your daily capacity.'
          : `It starts at ${String(share)}%. A project at 0% is paused until you give it a share under Change engagement.`}
      </p>
      {create.isError ? (
        <p role="alert" className="text-danger text-sm" data-testid="create-project-error">
          {saveFailedMessage(create.error)}
        </p>
      ) : null}
      <Button
        type="submit"
        className="h-11"
        disabled={!valid || create.isPending}
        data-testid="create-project"
      >
        {create.isPending ? 'Creating…' : 'Create project'}
      </Button>
    </form>
  );
}

/** The template gallery: a new project starts from a template and gets a name. */
export function NewProjectPage() {
  const templates = useTemplates();
  const projects = useProjects();
  const templateList = usableData(templates);
  const projectList = usableData(projects);
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">New project</h1>
      {templateList !== undefined && projectList !== undefined ? (
        <>
          <RefreshFailed query={projects} testId="templates" />
          <NewProjectForm templates={templateList} projects={projectList} />
        </>
      ) : (
        <QueryFallback
          query={templateList === undefined ? templates : projects}
          loading="Loading the templates…"
          failed="The templates could not be loaded."
          testId="templates"
        />
      )}
    </div>
  );
}
