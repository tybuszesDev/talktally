/* eslint-disable */
import * as types from './graphql';
import type { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';

/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n  subscription OnChange($ownerId: ID!) {\n    onChange(ownerId: $ownerId) {\n      ownerId\n      projectId\n      entityType\n      entityId\n      changeKind\n    }\n  }\n": typeof types.OnChangeDocument,
    "\n  fragment MeFields on Me {\n    id\n    minimumClientVersion\n    settings {\n      timeZone\n      dictationLanguage\n      autoApplyThreshold\n      dailyCapacity {\n        defaultMinutes\n        weekdayOverrides {\n          weekday\n          minutes\n        }\n      }\n      activeProjectId\n    }\n  }\n": typeof types.MeFieldsFragmentDoc,
    "\n  query Me {\n    me {\n      ...MeFields\n    }\n  }\n": typeof types.MeDocument,
    "\n  mutation UpdateSettings($input: UpdateSettingsInput!) {\n    updateSettings(input: $input) {\n      ...MeFields\n    }\n  }\n": typeof types.UpdateSettingsDocument,
    "\n  fragment ProjectFields on Project {\n    id\n    name\n    status\n    engagementPercent\n    templateId\n    templateVersion\n    modules\n    createdAt\n    updatedAt\n    version\n  }\n": typeof types.ProjectFieldsFragmentDoc,
    "\n  query Templates {\n    templates {\n      id\n      version\n      name\n      description\n      modules\n    }\n  }\n": typeof types.TemplatesDocument,
    "\n  query Projects {\n    projects {\n      ...ProjectFields\n    }\n  }\n": typeof types.ProjectsDocument,
    "\n  query Project($id: ID!) {\n    project(id: $id) {\n      ...ProjectFields\n    }\n  }\n": typeof types.ProjectDocument,
    "\n  mutation CreateProject($input: CreateProjectInput!) {\n    createProject(input: $input) {\n      ...ProjectFields\n    }\n  }\n": typeof types.CreateProjectDocument,
    "\n  mutation UpdateProject($input: UpdateProjectInput!) {\n    updateProject(input: $input) {\n      ...ProjectFields\n    }\n  }\n": typeof types.UpdateProjectDocument,
    "\n  mutation ArchiveProject($id: ID!) {\n    archiveProject(id: $id) {\n      ...ProjectFields\n    }\n  }\n": typeof types.ArchiveProjectDocument,
    "\n  mutation SetEngagement($input: [EngagementInput!]!) {\n    setEngagement(input: $input) {\n      ...ProjectFields\n    }\n  }\n": typeof types.SetEngagementDocument,
};
const documents: Documents = {
    "\n  subscription OnChange($ownerId: ID!) {\n    onChange(ownerId: $ownerId) {\n      ownerId\n      projectId\n      entityType\n      entityId\n      changeKind\n    }\n  }\n": types.OnChangeDocument,
    "\n  fragment MeFields on Me {\n    id\n    minimumClientVersion\n    settings {\n      timeZone\n      dictationLanguage\n      autoApplyThreshold\n      dailyCapacity {\n        defaultMinutes\n        weekdayOverrides {\n          weekday\n          minutes\n        }\n      }\n      activeProjectId\n    }\n  }\n": types.MeFieldsFragmentDoc,
    "\n  query Me {\n    me {\n      ...MeFields\n    }\n  }\n": types.MeDocument,
    "\n  mutation UpdateSettings($input: UpdateSettingsInput!) {\n    updateSettings(input: $input) {\n      ...MeFields\n    }\n  }\n": types.UpdateSettingsDocument,
    "\n  fragment ProjectFields on Project {\n    id\n    name\n    status\n    engagementPercent\n    templateId\n    templateVersion\n    modules\n    createdAt\n    updatedAt\n    version\n  }\n": types.ProjectFieldsFragmentDoc,
    "\n  query Templates {\n    templates {\n      id\n      version\n      name\n      description\n      modules\n    }\n  }\n": types.TemplatesDocument,
    "\n  query Projects {\n    projects {\n      ...ProjectFields\n    }\n  }\n": types.ProjectsDocument,
    "\n  query Project($id: ID!) {\n    project(id: $id) {\n      ...ProjectFields\n    }\n  }\n": types.ProjectDocument,
    "\n  mutation CreateProject($input: CreateProjectInput!) {\n    createProject(input: $input) {\n      ...ProjectFields\n    }\n  }\n": types.CreateProjectDocument,
    "\n  mutation UpdateProject($input: UpdateProjectInput!) {\n    updateProject(input: $input) {\n      ...ProjectFields\n    }\n  }\n": types.UpdateProjectDocument,
    "\n  mutation ArchiveProject($id: ID!) {\n    archiveProject(id: $id) {\n      ...ProjectFields\n    }\n  }\n": types.ArchiveProjectDocument,
    "\n  mutation SetEngagement($input: [EngagementInput!]!) {\n    setEngagement(input: $input) {\n      ...ProjectFields\n    }\n  }\n": types.SetEngagementDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 *
 *
 * @example
 * ```ts
 * const query = graphql(`query GetUser($id: ID!) { user(id: $id) { name } }`);
 * ```
 *
 * The query argument is unknown!
 * Please regenerate the types.
 */
export function graphql(source: string): unknown;

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  subscription OnChange($ownerId: ID!) {\n    onChange(ownerId: $ownerId) {\n      ownerId\n      projectId\n      entityType\n      entityId\n      changeKind\n    }\n  }\n"): (typeof documents)["\n  subscription OnChange($ownerId: ID!) {\n    onChange(ownerId: $ownerId) {\n      ownerId\n      projectId\n      entityType\n      entityId\n      changeKind\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment MeFields on Me {\n    id\n    minimumClientVersion\n    settings {\n      timeZone\n      dictationLanguage\n      autoApplyThreshold\n      dailyCapacity {\n        defaultMinutes\n        weekdayOverrides {\n          weekday\n          minutes\n        }\n      }\n      activeProjectId\n    }\n  }\n"): (typeof documents)["\n  fragment MeFields on Me {\n    id\n    minimumClientVersion\n    settings {\n      timeZone\n      dictationLanguage\n      autoApplyThreshold\n      dailyCapacity {\n        defaultMinutes\n        weekdayOverrides {\n          weekday\n          minutes\n        }\n      }\n      activeProjectId\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Me {\n    me {\n      ...MeFields\n    }\n  }\n"): (typeof documents)["\n  query Me {\n    me {\n      ...MeFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateSettings($input: UpdateSettingsInput!) {\n    updateSettings(input: $input) {\n      ...MeFields\n    }\n  }\n"): (typeof documents)["\n  mutation UpdateSettings($input: UpdateSettingsInput!) {\n    updateSettings(input: $input) {\n      ...MeFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ProjectFields on Project {\n    id\n    name\n    status\n    engagementPercent\n    templateId\n    templateVersion\n    modules\n    createdAt\n    updatedAt\n    version\n  }\n"): (typeof documents)["\n  fragment ProjectFields on Project {\n    id\n    name\n    status\n    engagementPercent\n    templateId\n    templateVersion\n    modules\n    createdAt\n    updatedAt\n    version\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Templates {\n    templates {\n      id\n      version\n      name\n      description\n      modules\n    }\n  }\n"): (typeof documents)["\n  query Templates {\n    templates {\n      id\n      version\n      name\n      description\n      modules\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Projects {\n    projects {\n      ...ProjectFields\n    }\n  }\n"): (typeof documents)["\n  query Projects {\n    projects {\n      ...ProjectFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Project($id: ID!) {\n    project(id: $id) {\n      ...ProjectFields\n    }\n  }\n"): (typeof documents)["\n  query Project($id: ID!) {\n    project(id: $id) {\n      ...ProjectFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateProject($input: CreateProjectInput!) {\n    createProject(input: $input) {\n      ...ProjectFields\n    }\n  }\n"): (typeof documents)["\n  mutation CreateProject($input: CreateProjectInput!) {\n    createProject(input: $input) {\n      ...ProjectFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateProject($input: UpdateProjectInput!) {\n    updateProject(input: $input) {\n      ...ProjectFields\n    }\n  }\n"): (typeof documents)["\n  mutation UpdateProject($input: UpdateProjectInput!) {\n    updateProject(input: $input) {\n      ...ProjectFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ArchiveProject($id: ID!) {\n    archiveProject(id: $id) {\n      ...ProjectFields\n    }\n  }\n"): (typeof documents)["\n  mutation ArchiveProject($id: ID!) {\n    archiveProject(id: $id) {\n      ...ProjectFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetEngagement($input: [EngagementInput!]!) {\n    setEngagement(input: $input) {\n      ...ProjectFields\n    }\n  }\n"): (typeof documents)["\n  mutation SetEngagement($input: [EngagementInput!]!) {\n    setEngagement(input: $input) {\n      ...ProjectFields\n    }\n  }\n"];

export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}

export type DocumentType<TDocumentNode extends DocumentNode<any, any>> = TDocumentNode extends DocumentNode<  infer TType,  any>  ? TType  : never;