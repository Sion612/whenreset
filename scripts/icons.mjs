// Optional maintenance step, only needed after changing the original vector mark.
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const browser = await chromium.launch({ channel: 'chromium' });
try {
  const page = await browser.newPage();
  const svg = await readFile('assets/mark.svg', 'utf8');
  await page.setContent('<style>body{margin:0}svg{display:block}</style>' + svg);
  for (const size of [16, 32, 48, 128]) {
    await page.setViewportSize({ width: size, height: size });
    await page.screenshot({ path: `assets/icon${size}.png`, omitBackground: true });
  }
} finally {
  await browser.close();
}
