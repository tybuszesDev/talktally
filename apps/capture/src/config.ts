// Runtime configuration (ADR-0010): config.json next to the app, written from the Terraform output
// `capture_app_config` by the deploy job (ADR-0037), or locally by `pnpm config:dev`. One build
// serves every environment.
import { clientConfigSchema, type ClientConfig } from '@talktally/client';

export async function loadConfig(): Promise<ClientConfig> {
  const response = await fetch(`${import.meta.env.BASE_URL}config.json`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`config.json: HTTP ${String(response.status)}`);
  return clientConfigSchema.parse(await response.json());
}
