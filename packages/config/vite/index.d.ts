import type { sentryVitePlugin } from '@sentry/bundler-plugins/vite';

export declare const productVersion: string;
export declare function sentrySourceMaps(project: string): ReturnType<typeof sentryVitePlugin>;
