// GraphQL Code Generator: typed documents for the operations written with `graphql()` in src
// (ADR-0005).
// Run `pnpm --filter @talktally/client codegen` after changing an operation or the schema; the
// package `lint` script fails while the generated files are out of date.
// Options: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client
import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  schema: ['../graphql-schema/appsync.graphql', '../graphql-schema/schema.graphql'],
  documents: ['src/**/*.ts', '!src/generated/**'],
  generates: {
    'src/generated/': {
      preset: 'client',
      presetConfig: {
        // Results are plain objects; fragments are not masked.
        fragmentMasking: false,
      },
      config: {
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
        enumsAsTypes: true,
        useTypeImports: true,
      },
    },
  },
};

export default config;
