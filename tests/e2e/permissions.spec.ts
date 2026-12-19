import { chromium, expect, test } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { currentTime, feedFixture, post } from '../fixtures/public-feed';

const host = 'https://tibo.cc/*';
const paths = ['https://tibo.cc/api/v1/status','https://tibo.cc/api/v1/resets?limit=20'];
const archiveUrl = 'https://tibo.cc/api/v1/resets?limit=100';

// The regular suite loads the untouched ZIP. This separate, temporary test
// manifest models a post-consent browser since headless Chromium cannot click a
// native optional-host prompt. Network resolution remains disabled throughout.
for (const offline of [false,true]) {
  test(offline ? 'offline ZIP has no community permission, control or connection' :
    'an isolated granted-host build can read same-shape TIBO fixtures without CORS headers', async ({},info) => {
    const pkg = JSON.parse(await readFile('package.json','utf8'));
    const name = 'artifacts/whenreset-' + pkg.version + (offline ? '-offline' : '') + '.zip';
    const files = unzipSync(await readFile(name));
    const dir = info.outputPath('temporary-extension');
    await mkdir(dir,{recursive:true});
    const manifest = JSON.parse(Buffer.from(files['manifest.json']!).toString());
    expect(manifest.host_permissions).toBeUndefined();
    if (offline) {
      expect(manifest.optional_host_permissions).toBeUndefined();
      expect(manifest.content_security_policy.extension_pages).toContain("connect-src 'none'");
    } else {
      expect(manifest.optional_host_permissions).toEqual([host]);
      manifest.host_permissions = manifest.optional_host_permissions;
      delete manifest.optional_host_permissions;
      files['manifest.json'] = Buffer.from(JSON.stringify(manifest));
    }
    for (const [file,bytes] of Object.entries(files)) {
      expect(file).toMatch(/^[\w-]+(?:\.[\w]+)?$/);
      await writeFile(join(dir,file),bytes);
    }
    const context = await chromium.launchPersistentContext('',{
      channel:'chromium',headless:true,locale:'en-US',timezoneId:'Europe/London',serviceWorkers:'block',
      args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND',
        '--disable-extensions-except='+dir,'--load-extension='+dir],
    });
    try {
      const {status,history}=feedFixture();
      const requests: string[]=[];
      const errors: string[]=[];
      await context.route(url=>!['file:','chrome-extension:'].includes(url.protocol),async route=>{
        const request=route.request();
        requests.push(request.url());
        const headers=await request.allHeaders();
        if (![...paths,archiveUrl].includes(request.url()) || request.method()!=='GET' || request.postData() ||
            headers.cookie || headers.authorization || headers.referer) {
          errors.push('Unexpected request');
          return route.abort();
        }
        const body=request.url()===paths[0] ? status : history;
        return route.fulfill({json:{...body, fetched_at:currentTime, stale:false, is_official:false}});
      });
      const chromePage = await context.newPage();
      await chromePage.goto('chrome://extensions/');
      const id = await chromePage.locator('extensions-item').filter({hasText:'WhenReset'}).getAttribute('id');
      expect(id).toMatch(/^[a-p]{32}$/);
      const page = await context.newPage();
      page.on('pageerror',error=>errors.push(error.message));
      page.on('console',event=>{ if(event.type()==='error')errors.push(event.text()); });
      await page.clock.install({time:new Date('2026-12-19T13:34Z')});
      await page.clock.pauseAt(new Date(currentTime));
      await page.goto('chrome-extension://'+id+'/tool.html');
      await expect(page).toHaveTitle('WhenReset · Reset time');
      if (offline) {
        await expect(page.locator('#latest')).toBeHidden();
        await expect(page.locator('#archive-open')).toBeHidden();
        await expect(page.locator('#fetch')).toBeHidden();
        await page.locator('#notice').fill(post);
        await expect(page.locator('#published')).toHaveValue('');
        await page.locator('#published').fill('2026-12-18');
      } else {
        expect(await page.evaluate(site=>chrome.permissions.contains({origins:[site]}),host)).toBe(true);
        await expect(page.locator('#latest-text')).toHaveText(post);
        await expect(page.locator('#latest-posted')).toContainText('2026-12-18 21:41 PST');
        await expect(page.locator('#notice')).toHaveValue('');
        await expect(page.locator('#clock')).toHaveText('00:00');
        await expect(page.locator('#distance')).toHaveText('10:22:00');
        expect(requests).toEqual([paths[0]]);
        await page.locator('#archive-open').click();
        await expect(page.locator('.archive-row')).toHaveCount(2);
        await page.locator('.archive-row').last().click();
        await expect(page.locator('#face-title')).toHaveText('Recorded time');
        await expect(page.locator('#clock')).toHaveText('12:15');
        await page.locator('#resume').click();
        await expect(page.locator('#clock')).toHaveText('00:00');
        await page.locator('#fetch').click();
        await expect(page.locator('#fetch')).toBeEnabled();
        await page.locator('#notice').fill(post);
        await expect(page.locator('#published')).toHaveValue('2026-12-18');
        await expect(page.locator('#assumption')).toContainText('21:41 UTC-8');
      }
      await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-12-20T00:00:00Z');
      await expect(page.locator('#distance')).toHaveText('≈ 10h 22m left');
      expect(requests).toEqual(offline?[]:[paths[0],archiveUrl,...paths]);
      expect(await page.evaluate(()=>chrome.storage.local.get(null))).toEqual({});
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
}
