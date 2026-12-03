// GraphQL Code Generator: TypeScript types for every type of the schema (ADR-0005).
// Run `pnpm --filter @talktally/graphql-schema codegen` after changing a .graphql file; the
// package `lint` script fails while the generated file is out of date.
// Options: https://the-guild.dev/graphql/codegen/plugins/typescript/typescript
import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  schema: ['appsync.graphql', 'schema.graphql'],
  generates: {
    'src/generated/types.ts': {
      plugins: ['typescript'],
      config: {
        // Every scalar is mapped below; a new one fails the generation instead of becoming `any`.
        strictScalars: true,
        // Wire formats from https://docs.aws.amazon.com/appsync/latest/devguide/scalars.html
        scalars: {
          ID: 'string',
          AWSDate: 'string',
          AWSTime: 'string',
          AWSDateTime: 'string',
          AWSTimestamp: 'number',
          AWSEmail: 'string',
          AWSJSON: 'string',
          AWSURL: 'string',
          AWSPhone: 'string',
          AWSIPAddress: 'string',
        },
        // String unions instead of TypeScript enums, which have runtime code.
        enumsAsTypes: true,
        useTypeImports: true,
      },
    },
  },
};

export default config;
