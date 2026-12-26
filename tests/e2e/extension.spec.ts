import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';
import { genericPost, postStub } from '../fixtures/public-post';

const usage = 'https://chatgpt.com/codex/settings/usage';
const other = ['https://example.invalid/', 'https://sub.chatgpt.com/', 'http://chatgpt.com/'];
const marker = '[data-whenreset]';
const first = '#first + ' + marker;
const second = '#second + ' + marker;
const sample = await readFile('tests/fixtures/usage.html', 'utf8');
const semantic = await readFile('tests/fixtures/semantic.html', 'utf8');
const secondLayout = usage + '?layout=semantic';
const errors: string[] = [];
const unexpected: string[] = [];
const networkFlags = ['--host-resolver-rules=MAP * ~NOTFOUND', '--disable-background-networking'];
let context: BrowserContext;
let optionsUrl: string;

async function intercept(browser: BrowserContext) {
  // No connection to a real origin. Only local fixture documents can be served.
  await browser.route(url => !['file:', 'chrome-extension:'].includes(url.protocol), route => {
    const request = route.request();
    if (request.resourceType() === 'document' && request.url() === secondLayout) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: semantic });
    }
    if (request.resourceType() === 'document' && [usage, ...other].includes(request.url())) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: sample });
    }
    unexpected.push(request.url());
    return route.abort();
  });
}

async function open(url: string): Promise<Page> {
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  return page;
}

test.beforeAll(async ({}, info) => {
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  const archive = `artifacts/whenreset-${pkg.version}.zip`;
  const bytes = await readFile(archive);
  expect(createHash('sha256').update(bytes).digest('hex'))
    .toBe((await readFile(archive + '.sha256', 'utf8')).split(' ')[0]);
  const dir = info.outputPath('unpacked');
  await mkdir(dir, { recursive: true });
  const files = unzipSync(bytes);
  expect(files['manifest.json']).toBeDefined();
  for (const [name, data] of Object.entries(files)) {
    expect(name).toMatch(/^[\w-]+(?:\.[\w]+)?$/);
    expect(Buffer.from(data).equals(await readFile(join('dist', name)))).toBe(true);
    await writeFile(join(dir, name), data);
  }
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, timezoneId: 'Europe/London', locale: 'zh-CN',
    serviceWorkers: 'block', deviceScaleFactor: process.env.WHENRESET_CAPTURE ? 2 : 1,
    args: [...networkFlags, `--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
  });
  console.log('Chromium', context.browser()?.version());
  await intercept(context);
  // No background worker or externally accessible resources needed to find the ID.
  const registry = await open('chrome://extensions/');
  const item = registry.locator('extensions-item').filter({ hasText: 'WhenReset' });
  await expect(item).toHaveCount(1);
  const id = await item.getAttribute('id');
  expect(id).toMatch(/^[a-p]{32}$/);
  optionsUrl = `chrome-extension://${id}/options.html`;
  await registry.close();
});

test.afterEach(async () => {
  for (const page of context.pages()) if (page.url() !== 'about:blank') await page.close();
  expect(errors).toEqual([]);
  expect(unexpected).toEqual([]);
});
test.afterAll(async () => { await context?.close(); });

test('injects the unmodified release on the exact HTTPS host and nowhere else', async () => {
  const page = await open(usage);
  await expect(page.locator(first + ' [data-wr-time]')).toHaveText('2026-07-02 00:30 · Europe/London (UTC+1)');
  await expect(page.locator(second + ' [data-wr-time]')).toHaveText('2026-12-19 20:00 · Europe/London (UTC+0)');
  await expect(page.locator(first + ' [data-wr-distance]')).toHaveText(/left|ago|reached/);
  await expect(page.locator(second + ' [data-wr-distance]')).toHaveText(/还剩|已过去|已到/);
  await expect(page.locator('#limit ' + marker)).toHaveText('Date or time zone missing');
  await expect(page.locator('#blocked ' + marker)).toHaveCount(0);
  await expect(page.locator('#first')).toHaveText('Resets at 23:30');
  for (const url of other) {
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    await expect(page.locator(marker)).toHaveCount(0);
    await expect(page.locator('#first')).toHaveText('Resets at 23:30');
  }
});

test('updates two windows through DST and handles conflict, cleanup and new cards', async () => {
  const page = await open(usage);
  await expect(page.locator(marker)).toHaveCount(3);
  await page.locator('#first time').evaluate(node => node.setAttribute('datetime', '2026-10-25T00:30Z'));
  await expect(page.locator(first)).toHaveText('Conflicting times');
  for (const [date, left, right] of [
    ['03-29', '00:30 · Europe/London (UTC+0)', '02:30 · Europe/London (UTC+1)'],
    ['10-25', '01:30 · Europe/London (UTC+1)', '01:30 · Europe/London (UTC+0)'],
  ] as const) {
    await page.evaluate(day => {
      for (let i = 0; i < 8; i++) {
        document.querySelector('#first')!.textContent = `Resets at 2026-${day}T00:30Z`;
        document.querySelector('#second')!.firstChild!.nodeValue = `Resets at 2026-${day}T01:30Z`;
      }
    }, date);
    await expect(page.locator(first)).toContainText(left);
    await expect(page.locator(second)).toContainText(right);
    await expect(page.locator(marker)).toHaveCount(3);
  }
  await page.locator('#first').evaluate(el => { el.textContent = 'Nothing to display'; });
  await expect(page.locator(first)).toHaveCount(0);
  await page.evaluate(() => {
    const card = document.createElement('section');
    card.dataset.testid = 'codex-usage-card';
    card.textContent = 'Resets at 2026-10-25 01:30 Europe/London';
    document.body.append(card);
  });
  await expect(page.locator('[data-testid="codex-usage-card"] ' + marker)).toContainText('ambiguous');
});

test('popup validates regions, persists the sole preference and updates the open tab', async () => {
  const page = await open(usage);
  const options = await open(optionsUrl);
  const auto = options.locator('#auto');
  const zone = options.locator('#zone');
  await expect(options.locator('#save')).toBeEnabled();
  await auto.uncheck();
  await zone.fill('CST');
  await options.locator('#save').click();
  await expect(options.locator('#status')).toHaveClass('error');
  await expect(page.locator(first)).toContainText('Europe/London');
  await zone.fill('Asia/Shanghai');
  await options.locator('#save').click();
  await expect(page.locator(second + ' [data-wr-time]')).toHaveText('2026-12-20 04:00 · Asia/Shanghai (UTC+8)');
  await options.reload();
  await expect(zone).toHaveValue('Asia/Shanghai');
  expect(await options.evaluate(() => chrome.storage.local.get(null))).toEqual({ timeZone: 'Asia/Shanghai' });
  const opening = context.waitForEvent('page');
  await options.locator('#tool').click();
  const calculator = await opening;
  await calculator.waitForLoadState();
  expect(calculator.url()).toBe(optionsUrl.replace('options.html', 'tool.html'));
  expect(await calculator.evaluate(() => chrome.permissions.contains({ origins:['https://tibo.cc/*'] }))).toBe(false);
  await expect(calculator.locator('#fetch')).toBeEnabled();
  await expect(calculator.locator('#latest-text')).toContainText('tibo.cc');
  await expect(calculator.locator('#latest-result')).toBeHidden();
  await options.locator('#language').click();
  await expect(options.locator('#device')).toHaveText('Follow device time zone');
  await expect(options.locator('#tool')).toHaveAttribute('href','tool.html#en');
  await expect(zone).toHaveValue('Asia/Shanghai');
  await options.locator('#language').click();
  await expect(calculator.locator('#target option').first()).toContainText('Asia/Shanghai');
  await calculator.locator('#notice').fill('2026-12-19T20:00Z');
  await calculator.locator('#apply').click();
  await expect(calculator.locator('#clock')).toHaveText('04:00');
  await expect(calculator.locator('#day')).toHaveText('2026 年 12 月 20 日');
  await calculator.locator('#notice').fill('Update. Reset landing tomorrow by 4pm PST.');
  await calculator.locator('#published').fill('2026-12-19');
  await expect(calculator.locator('#converted')).toContainText('最晚 2026-12-21 08:00 · Asia/Shanghai');
  await calculator.locator('#apply').click();
  await expect(calculator.locator('#list .record')).toHaveCount(1);
  await expect(calculator.locator('#bulletin-time')).toContainText('2026-12-21 08:00');
  await calculator.locator('[data-key="short"]').click();
  await expect(calculator.locator('#clock')).toHaveText('04:00');
  expect(await calculator.evaluate(() => chrome.storage.local.get(null))).toEqual({ timeZone: 'Asia/Shanghai' });
  await page.reload();
  await expect(page.locator(first)).toContainText('07:30 · Asia/Shanghai');
  if (process.env.WHENRESET_CAPTURE) {
    await options.setViewportSize({ width: 520, height: 610 });
    await options.screenshot({ path: 'docs/options.png' });
  }
  await auto.check();
  await options.locator('#save').click();
  await expect(page.locator(first)).toContainText('Europe/London');
  await expect(calculator.locator('#clock')).toHaveText('20:00');
  await expect(calculator.locator('#bulletin-time')).toContainText('2026-12-21 00:00 · Europe/London');
  expect(await options.evaluate(() => chrome.storage.local.get(null))).toEqual({});
});

test('the unmodified extension reads a pasted public Tibo link over CORS without any new host grant',async () => {
  const page=await context.newPage();
  const stub=postStub('2026-08-01T02:10:00Z');
  const calls:string[]=[];
  await page.route(/^https?:/,async route=>{
    const request=route.request();
    const headers=await request.allHeaders();
    calls.push(request.url());
    if (request.url()!==stub.x||request.method()!=='GET'||request.postData()||headers.authorization||headers.cookie||headers.referer) {
      return route.abort();
    }
    return route.fulfill({json:stub.embed(genericPost),headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await page.clock.install({time:new Date('2026-12-19T13:00Z')});
  await page.goto(optionsUrl.replace('options.html','tool.html'));
  await expect(page.locator('#latest-text')).toContainText('tibo.cc');
  expect(calls).toEqual([]);
  const origins=()=>page.evaluate(async()=> (await chrome.permissions.getAll()).origins ?? []);
  const old=await origins();
  expect(old).not.toContain('https://publish.x.com/*');
  expect(old).not.toContain('https://api.fxtwitter.com/*');
  await page.locator('#notice').fill('Livestream at 11am PST. Something fast.');
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-12-14T19:00:00Z');
  await expect(page.locator('#linked-title')).toContainText('已匹配原帖');
  expect(calls).toEqual([]);
  await page.locator('#notice').fill(stub.url+'?s=20');
  await expect(page.locator('#linked-text')).toHaveText(genericPost);
  await expect(page.locator('#published')).toHaveValue('2026-07-31');
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-08-02T00:00:00Z');
  await expect(page.locator('#clock')).toHaveText('01:00');
  expect(calls).toEqual([stub.x]);
  expect(await origins()).toEqual(old);
  expect(await page.evaluate(()=>chrome.storage.local.get(null))).toEqual({});
  await page.close();
});

test('release recognizes semantic usage cards only while on the usage route', async () => {
  const page = await open(secondLayout);
  await expect(page.locator(marker)).toHaveCount(2);
  await expect(page.locator('#short [data-wr-distance]')).toHaveText('≈ 2h 15m left');
  await expect(page.locator('#week [data-wr-time]')).toHaveText('2026-12-19 20:00 · Europe/London (UTC+0)');
  await expect(page.locator('#decoy ' + marker + ', article ' + marker)).toHaveCount(0);
  await page.evaluate(() => history.pushState(null, '', '/c/synthetic'));
  await expect(page.locator(marker)).toHaveCount(0);
  await page.evaluate(() => history.pushState(null, '', '/codex/settings/usage'));
  await expect(page.locator(marker)).toHaveCount(2);
  await page.locator('#week strong').evaluate(title => { title.textContent = 'Other information'; });
  await expect(page.locator(marker)).toHaveCount(1);
});

test('a card reused for a different wrapped quota title starts its own timer', async () => {
  const page = await open(secondLayout);
  const remaining = page.locator('#week [data-wr-distance]');
  await page.locator('#week p').evaluate(row => { row.textContent = 'Resets in 10m'; });
  await expect(remaining).toHaveText('≈ 10m left');
  await page.locator('#week').evaluate(card => {
    card.querySelector('strong')!.textContent = '代码审查';
    card.querySelector('p')!.textContent = 'Resets in 3h';
  });
  await expect(remaining).toHaveText('≈ 3h left');
  await expect(page.locator('#week ' + marker)).toHaveCount(1);
  await expect(page.locator('article ' + marker)).toHaveCount(0);
});

test('waits for page confirmation after expiry and survives a redraw', async () => {
  const page = await open(usage);
  await page.locator('#first').evaluate(row => { row.textContent = 'Resets in 1s'; });
  await expect(page.locator(first)).toHaveAttribute('data-status', 'estimate');
  await expect(page.locator(first)).toHaveText('Awaiting confirmation');
  await page.locator('#first').evaluate(row => { row.replaceWith(row.cloneNode(true)); });
  await expect(page.locator(first)).toHaveText('Awaiting confirmation');
  await page.locator('[data-window="five"]').evaluate(section => { section.setAttribute('data-cycle', 'two'); });
  await expect(page.locator(first)).toHaveAttribute('data-status', 'estimate');
});

test('without the extension the fixture retains its original text and structure', async () => {
  const browser = await chromium.launch({ channel: 'chromium', args: networkFlags });
  try {
    const clean = await browser.newContext({ serviceWorkers: 'block' });
    await intercept(clean);
    const page = await clean.newPage();
    await page.goto(usage);
    await expect(page.locator(marker)).toHaveCount(0);
    await expect(page.locator('#first')).toHaveText('Resets at 23:30');
    await expect(page.locator('#second')).toHaveText('额度将于 2026-12-19T20:00Z 重置');
  } finally {
    await browser.close();
  }
});

test('local file demo is interactive and fits a narrow screen', async () => {
  const page = await open(pathToFileURL(resolve('preview/index.html')).href);
  await page.setViewportSize({ width: 1280, height: 940 });
  await expect(page.locator(first)).toContainText('2026-07-02 00:30');
  await expect(page.locator(marker)).toHaveCount(4);
  if (process.env.WHENRESET_CAPTURE) await page.screenshot({ path: 'docs/demo.png', fullPage: true });
  await page.locator('[data-case="autumn"]').click();
  await expect(page.locator(first)).toContainText('01:30 · Europe/London (UTC+1)');
  await expect(page.locator(second)).toContainText('01:30 · Europe/London (UTC+0)');
  await page.locator('#zone').selectOption('Asia/Kathmandu');
  await expect(page.locator(second)).toContainText('07:15 · Asia/Kathmandu (UTC+5:45)');
  await page.locator('#enabled').uncheck();
  await expect(page.locator(marker)).toHaveCount(0);
  await page.locator('#enabled').check();
  await expect(page.locator(marker)).toHaveCount(4);
  for (const width of [920, 745, 390, 320]) {
    await page.setViewportSize({ width, height: 860 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(page.locator('#distance')).toBeVisible();
    expect(await page.locator('.distance').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.locator('#lang').click();
    await expect(page.locator('h1')).toHaveText('Reset time');
    await expect(page.locator('#second')).toContainText('Resets at');
    await expect(page.locator(marker)).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.locator('#lang').click();
  }
});

test('dial separates local clock time from distance and does not restart on switches', async () => {
  const page = await open('about:blank');
  await page.clock.install({ time: new Date('2026-12-19T11:59:00Z') });
  await page.clock.pauseAt(new Date('2026-12-19T12:00:00Z'));
  await page.goto(pathToFileURL(resolve('preview/index.html')).href);
  const distance = page.locator('#distance');
  await expect(page.locator('#time')).toHaveText('00:30');
  await expect(distance).toHaveText('已过去约 170 天 13 小时');
  await page.locator('[data-case="upcoming"]').click();
  await expect(page.locator('#time')).toHaveText('14:15');
  await expect(distance).toHaveText('还剩约 2 小时 15 分钟');
  await page.locator('#zone').selectOption('Asia/Shanghai');
  await expect(page.locator('#time')).toHaveText('22:15');
  await expect(distance).toHaveText('还剩约 2 小时 15 分钟');
  await page.clock.fastForward(60_000);
  await expect(distance).toHaveText('还剩约 2 小时 14 分钟');
  await page.locator('[data-case="spring"]').click();
  await expect(distance).toContainText('已过去');
  await page.locator('[data-case="upcoming"]').click();
  await expect(distance).toHaveText('还剩约 2 小时 14 分钟');
  await page.clock.fastForward(133 * 60_000 + 30_000);
  await expect(distance).toHaveText('还剩不到 1 分钟');
  await page.clock.fastForward(30_000);
  await expect(distance).toHaveText('已到时间，待确认');
});
