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
};
const documents: Documents = {
    "\n  subscription OnChange($ownerId: ID!) {\n    onChange(ownerId: $ownerId) {\n      ownerId\n      projectId\n      entityType\n      entityId\n      changeKind\n    }\n  }\n": types.OnChangeDocument,
    "\n  fragment MeFields on Me {\n    id\n    minimumClientVersion\n    settings {\n      timeZone\n      dictationLanguage\n      autoApplyThreshold\n      dailyCapacity {\n        defaultMinutes\n        weekdayOverrides {\n          weekday\n          minutes\n        }\n      }\n      activeProjectId\n    }\n  }\n": types.MeFieldsFragmentDoc,
    "\n  query Me {\n    me {\n      ...MeFields\n    }\n  }\n": types.MeDocument,
    "\n  mutation UpdateSettings($input: UpdateSettingsInput!) {\n    updateSettings(input: $input) {\n      ...MeFields\n    }\n  }\n": types.UpdateSettingsDocument,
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

export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}

export type DocumentType<TDocumentNode extends DocumentNode<any, any>> = TDocumentNode extends DocumentNode<  infer TType,  any>  ? TType  : never;