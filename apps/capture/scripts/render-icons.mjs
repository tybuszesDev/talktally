// Renders the app icons of the web app manifest from icon.svg with Playwright's Chromium, so the
// PNG files can be made again from their source. Run after changing the SVG:
//   pnpm --filter @talktally/capture icons
// The browser comes from `pnpm --filter @talktally/capture exec playwright install chromium`.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

// The sizes that Chromium requires for installation (MDN, "Making PWAs installable").
const sizes = [192, 512];

const svg = await readFile(new URL('icon.svg', import.meta.url), 'utf8');
const browser = await chromium.launch();
try {
  for (const size of sizes) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<style>html, body { margin: 0 } svg { display: block; width: ${String(size)}px; height: ${String(size)}px }</style>${svg}`,
    );
    const path = fileURLToPath(
      new URL(`../public/icons/icon-${String(size)}.png`, import.meta.url),
    );
    await page.screenshot({ path });
    await page.close();
    console.log(`Wrote ${path}`);
  }
} finally {
  await browser.close();
}
