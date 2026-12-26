import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { post, currentTime, feedFixture, original } from '../fixtures/public-feed';

test.use({
  channel: 'chromium', locale: 'zh-CN', timezoneId: 'Europe/London',
  launchOptions: { args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] },
});

const offline = pathToFileURL(resolve('WhenReset-offline.html')).href;
const url = pathToFileURL(resolve('WhenReset.html')).href;

test('single file supports three real inputs offline, clock drift, expiry and removal', async ({ page }) => {
  const unexpected: string[] = [];
  page.on('pageerror', error => unexpected.push(error.message));
  page.on('console', message => { if (message.type() === 'error') unexpected.push(message.text()); });
  await page.route('**/*', route => {
    if (route.request().url() === offline) return route.continue();
    unexpected.push(route.request().url());
    return route.abort();
  });
  await page.clock.install({ time: new Date('2026-12-19T11:58:00Z') });
  await page.clock.pauseAt(new Date('2026-12-19T12:00:00Z'));
  await page.goto(offline);
  const clock = page.locator('#clock');
  const duration = page.locator('#distance');
  const notice = page.locator('#notice');
  const slots = page.locator('#window');
  const apply = page.locator('#apply');
  await expect(page.locator('#list .record')).toHaveCount(0);
  await expect(page.locator('#face-title')).toHaveText('当前时间');
  await expect(clock).toHaveText('12:00');
  await notice.fill('Resets in 2h 15m');
  await notice.press('Enter');
  await expect(clock).toHaveText('14:15');
  await expect(duration).toHaveText('还剩约 2 小时 15 分钟');
  await page.selectOption('#target', 'Asia/Shanghai');
  await expect(clock).toHaveText('22:15');
  await expect(duration).toHaveText('还剩约 2 小时 15 分钟');
  await notice.fill('Resets at 9 PM');
  await slots.selectOption('weekly');
  await apply.click();
  await expect(page.locator('#feedback')).toContainText('需补充日期和原时区');
  await expect(page.locator('#date')).toHaveValue('');
  await expect(page.locator('#time')).toHaveValue('21:00');
  await expect(page.locator('#source')).toHaveValue('');
  await expect(page.locator('#list .record')).toHaveCount(1);
  await page.locator('#date').fill('2026-12-21');
  await page.selectOption('#source','UTC');
  await apply.click();
  await expect(page.locator('#day')).toHaveText('2026 年 12 月 22 日');
  await expect(clock).toHaveText('05:00');
  await page.locator('[data-mode="duration"]').click();
  await slots.selectOption('review');
  await page.locator('#minutes').fill('1');
  await apply.click();
  await expect(page.locator('#list .record')).toHaveCount(3);
  await page.locator('[data-key="short"]').click();
  await page.clock.fastForward(60_000);
  await expect(duration).toHaveText('还剩约 2 小时 14 分钟');
  await expect(page.locator('[data-key="review"]')).toContainText('待确认');
  await page.locator('[data-key="review"]').click();
  await expect(clock).toHaveText('—');
  await page.locator('[aria-label="移除代码审查"]').click();
  await expect(page.locator('#list .record')).toHaveCount(2);
  await expect(clock).toHaveText('22:15');
  await page.locator('[data-mode="paste"]').click();
  if (process.env.WHENRESET_CAPTURE) await page.screenshot({ path: 'docs/tool.png', fullPage: true });
  await page.reload();
  await expect(page.locator('#list .record')).toHaveCount(0);
  await expect(notice).toHaveValue('');
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0,0]);
  expect(unexpected).toEqual([]);
});

test('guards ambiguous input, supports corrections and stays usable on small screens', async ({ page }) => {
  await page.goto(offline);
  await expect(page.locator('[data-mode]')).toHaveCount(2);
  await page.locator('#notice').fill('01:30');
  await expect(page.locator('#wall')).toBeVisible();
  await page.locator('#date').fill('2026-10-25');
  await page.locator('#time').fill('01:30');
  await page.selectOption('#source','Europe/London');
  await page.locator('#apply').click();
  await expect(page.locator('#feedback')).toContainText('夏令时');
  await expect(page.locator('#list .record')).toHaveCount(0);
  await page.locator('#time').fill('02:30');
  await page.locator('#apply').click();
  await expect(page.locator('#clock')).toHaveText('02:30');
  await page.selectOption('#target', 'Asia/Kathmandu');
  await expect(page.locator('#clock')).toHaveText('08:15');
  for (const width of [950, 742, 740, 390, 320]) {
    await page.setViewportSize({ width, height: 860 });
    for (const mode of ['duration', 'paste']) {
      await page.locator('[data-mode=' + mode + ']').click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});


test('a pasted relative day stays blank until anchored, with independent weekly timers', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.url() !== offline) errors.push(request.url()); });
  await page.clock.install({ time: new Date('2026-12-19T13:35Z') });
  await page.clock.pauseAt(new Date(currentTime));
  await page.setViewportSize({ width: 1365, height: 688 });
  await page.goto(offline);
  const input = page.locator('#notice');
  const apply = page.locator('#apply');
  const published = page.locator('#published');
  const clock = page.locator('#clock');
  const weekly = page.locator('[data-key="weekly"]');
  await input.fill('2h 15m');
  await page.selectOption('#window', 'weekly');
  await expect(clock).toHaveText('15:53');
  await input.press('Enter');
  await expect(weekly).toContainText('2026-12-19 15:53');
  await input.fill(post);
  await expect(page.locator('#recognized')).toContainText('明天 16:00 前');
  await expect(page.locator('#origin')).toHaveValue('-08:00');
  await expect(published).toHaveValue('');
  await expect(page.locator('#window')).toBeHidden();
  await expect(page.locator('#fetch')).toBeHidden();
  await expect(clock).toHaveText('—');
  await expect(page.locator('#converted')).toContainText('原文发布日');
  await published.fill('2026-12-18');
  await expect(page.locator('#face-title')).toHaveText('公告截止时间');
  await expect(page.locator('#recognized')).toHaveText('原帖的“明天”指 12 月 19 日');
  await page.locator('[data-mode=duration]').click();
  await expect(page.locator('#clock')).toHaveText('15:53');
  await page.locator('[data-mode=paste]').click();
  await expect(published).toHaveValue('2026-12-18');
  await expect(page.locator('#converted')).toHaveText('最晚 2026-12-20 00:00 · Europe/London (UTC+0)');
  await expect(page.locator('#zone-name')).toHaveText('2026-12-19 16:00 UTC-8');
  await expect(clock).toHaveAttribute('datetime', '2026-12-20T00:00:00Z');
  await expect(page.locator('#distance')).toHaveText('还剩约 10 小时 22 分钟');
  await expect(apply).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#bulletin')).toBeHidden();
  await published.fill('2026-12-19');
  await expect(page.locator('#distance')).toHaveText('还剩约 1 天 10 小时');
  await expect(page.locator('#day')).toHaveText('2026 年 12 月 21 日');
  await published.fill('2026-12-18');
  await page.selectOption('#target', 'Asia/Shanghai');
  await expect(page.locator('#converted')).toHaveText('最晚 2026-12-20 08:00 · Asia/Shanghai (UTC+8)');
  await apply.click();
  await expect(page.locator('#window')).toHaveValue('weekly');
  await expect(page.locator('#bulletin')).toContainText('2026-12-20 08:00');
  await expect(page.locator('#bulletin')).toContainText('实际可能更早');
  await expect(page.locator('#list .record')).toHaveCount(1);
  await expect(weekly).toContainText('2026-12-19 23:53');
  await expect(input).toHaveValue('');
  await page.selectOption('#target', 'Europe/London');
  await page.locator('#adjust').click();
  await expect(published).toHaveValue('2026-12-18');
  await published.fill('2026-07-01');
  await expect(page.locator('#converted')).toContainText('2026-07-03 01:00');
  await page.selectOption('#origin', 'America/Los_Angeles');
  await expect(published).toHaveValue('2026-07-01');
  await expect(page.locator('#converted')).toContainText('2026-07-03 00:00');
  await expect(page.locator('#bulletin')).toContainText('2026-12-20 00:00');
  await apply.click();
  await expect(page.locator('#bulletin')).toContainText('2026-07-03 00:00');
  await page.clock.fastForward(60_000);
  await weekly.click();
  await expect(clock).toHaveText('15:53');
  await expect(page.locator('#distance')).toHaveText('还剩约 2 小时 14 分钟');
  await page.locator('#dismiss').click();
  await expect(page.locator('#bulletin')).toBeHidden();
  await expect(weekly).toHaveAttribute('aria-pressed','true');
  await input.fill(post);
  await expect(published).toHaveValue('');
  await page.locator('#clear').click();
  await expect(clock).toHaveText('15:53');
  expect(errors).toEqual([]);
});

test('ambiguous notices require correction, and a posted timestamp follows the source day', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-20T02:58Z') });
  await page.clock.pauseAt(new Date('2026-12-20T03:00Z'));
  await page.goto(offline);
  const input = page.locator('#notice');
  const apply = page.locator('#apply');
  const date = page.locator('#published');
  const result = page.locator('#converted');
  await input.fill('Reset landing tomorrow by 4pm CST.');
  await expect(page.locator('#origin')).toHaveValue('');
  await expect(date).toHaveValue('');
  await expect(apply).toBeDisabled();
  await expect(result).toContainText('请选择原文使用的时区');
  await input.fill('Posted 2026-12-19T05:41:43Z\nTomorrow 4pm UTC+08:0');
  await expect(page.locator('#origin')).toHaveValue('');
  await expect(result).toContainText('请选择原文使用的时区');
  await expect(apply).toBeDisabled();
  await input.fill('Reset landing tomorrow by 4pm CST.');
  await page.selectOption('#origin','Asia/Shanghai');
  await expect(date).toHaveValue('');
  await input.fill('Posted 2026-12-19T05:41:43Z\nReset landing tomorrow by 4pm CST.');
  await page.selectOption('#origin','Asia/Shanghai');
  await expect(date).toHaveValue('2026-12-19');
  await expect(result).toContainText('2026-12-20 08:00');
  await page.selectOption('#origin','-08:00');
  await expect(date).toHaveValue('2026-12-18');
  await expect(result).toContainText('2026-12-20 00:00');
  await input.fill('Reset by 4pm PST');
  await expect(date).toHaveValue('');
  await expect(apply).toBeDisabled();
  await expect(result).toContainText('目标日期');
  for (const text of ['Tomorrow by 4pm or 5pm PST.', 'Posted 2026-12-19T05:41:43Z\nTomorrow 4pm-6pm PST.']) {
    await input.fill(text);
    await expect(page.locator('#feedback')).toContainText('多个日期或钟点');
    await expect(apply).toBeDisabled();
  }
  await input.fill('Reset scheduled tomorrow at 1:30am PT.');
  await date.fill('2026-10-31');
  await expect(result).toContainText('夏令时');
  await expect(apply).toBeDisabled();
  await expect(page.locator('#clock')).toHaveText('—');
  await page.selectOption('#origin','-07:00');
  await expect(result).toContainText('预计 2026-11-01 08:30');
  await expect(apply).toBeEnabled();
  await input.fill('公告\n预计明天下午4点前重置（太平洋标准时间）');
  await expect(date).toHaveValue('');
  await date.fill('2026-12-19');
  await expect(result).toContainText('最晚 2026-12-21 00:00');
  for (const width of [742, 740, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await apply.click();
  await expect(page.locator('#bulletin')).toBeVisible();
  await expect(page.locator('#list .record')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#bulletin')).toBeHidden();
  await expect(input).toHaveValue('');
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0,0]);
});

const endpoints = ['https://codex-resets.com/api/v1/status', 'https://codex-resets.com/api/v1/resets?limit=20'];
const cors = {'Access-Control-Allow-Origin':'*', 'Access-Control-Expose-Headers':'Retry-After'};

test('no click on open, one status GET, local matching, independent bilingual countdown and optional history', async ({page}) => {
  const errors: string[] = [];
  const calls: string[] = [];
  const { status,history } = feedFixture();
  page.on('pageerror',error => errors.push(error.message));
  page.on('console', message => { if (['error','warning'].includes(message.type())) errors.push(message.text()); });
  await page.route('**/*', async route => {
    const request = route.request();
    if (request.url() === url) return route.continue();
    const headers = await request.allHeaders();
    calls.push(request.url());
    if (!endpoints.includes(request.url()) || request.method() !== 'GET' || request.postData() ||
      headers.cookie || headers.authorization || headers.referer) {
      errors.push('unexpected request');
      return route.abort();
    }
    return route.fulfill({headers:cors, json:request.url()===endpoints[0] ? status : history});
  });
  await page.clock.install({ time: new Date('2026-12-19T13:35Z') });
  await page.clock.pauseAt(new Date(currentTime));
  await page.setViewportSize({ width: 1365, height: 688 });
  await page.goto(url);
  await expect(page).toHaveTitle('WhenReset · 重置时间');
  await expect(page).toHaveURL(url);
  await expect(page.locator('h1')).toHaveText('额度重置时间');
  await expect(page.locator('vite-error-overlay,#webpack-dev-server-client-overlay')).toHaveCount(0);
  await expect(page.locator('[data-mode]')).toHaveCount(2);
  const notice = page.locator('#notice');
  await expect(page.locator('#latest-text')).toHaveText(post);
  await expect(page.locator('#latest-link')).toHaveAttribute('href', original);
  await expect(notice).toHaveAccessibleName('X 链接或公告原文');
  await expect(page.locator('#latest-posted')).toHaveText('发布于 2026-12-18 21:41 PST · UTC-8');
  await expect(page.locator('#face-title')).toHaveText('公告截止时间');
  await expect(page.locator('#clock')).toHaveText('00:00');
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-12-20T00:00:00Z');
  await expect(page.locator('#local-time')).toHaveText('2026-12-20 00:00');
  await expect(page.locator('#zone-name')).toHaveText('2026-12-19 16:00 UTC-8');
  await expect(page.locator('#distance')).toHaveText('10:22:00');
  await expect(page.locator('#distance')).toBeInViewport({ratio:1});
  await expect(page.locator('#local-time')).toBeInViewport({ratio:1});
  await expect(page.locator('#history')).toBeHidden();
  await expect(notice).toHaveValue('');
  await expect(page.locator('#apply')).toBeHidden();
  expect(calls).toEqual([endpoints[0]]);
  await page.mouse.move(0,0);
  if (process.env.WHENRESET_CAPTURE) await page.screenshot({path:'docs/announcement.png',fullPage:true});
  await page.clock.fastForward(1000);
  await expect(page.locator('#distance')).toHaveText('10:21:59');
  await page.selectOption('#target','Asia/Shanghai');
  await page.locator('[data-lang=en]').click();
  await page.locator('[data-lang=en]').blur();
  await expect(page.locator('#clock')).toHaveText('08:00');
  await expect(page.locator('#local-time')).toHaveText('2026-12-20 08:00');
  await expect(page.locator('#latest-posted')).toContainText('Posted 2026-12-18 21:41 PST');
  await expect(notice).toHaveAccessibleName('X link or notice');
  await expect(page.locator('#distance')).toHaveText('10:21:59');
  if (process.env.WHENRESET_CAPTURE) await page.screenshot({path:'docs/announcement-en.png',fullPage:true});
  for (const width of [1280, 900, 741, 740, 390, 320]) {
    await page.setViewportSize({width, height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(page.locator('#distance')).toBeInViewport({ratio:1});
    await expect(page.locator('#local-time')).toBeInViewport({ratio:1});
  }
  await page.setViewportSize({width:1365,height:688});
  await page.locator('[data-lang=zh]').click();
  await page.selectOption('#target','Europe/London');
  await notice.fill(post);
  await expect(page.locator('#latest')).toBeHidden();
  await expect(page.locator('#published')).toHaveValue('2026-12-18');
  await expect(page.locator('#assumption')).toContainText('21:41 UTC-8');
  await expect(page.locator('#post-link')).toHaveAttribute('href',original);
  await expect(page.locator('#converted')).toContainText('最晚 2026-12-20 00:00');
  await expect(page.locator('#distance')).toHaveText('还剩约 10 小时 22 分钟');
  expect(calls).toEqual([endpoints[0]]);
  await page.locator('#published').fill('2026-12-19');
  await expect(page.locator('#converted')).toContainText('冲突');
  await expect(page.locator('#apply')).toBeDisabled();
  await page.locator('#clear').click();
  await notice.fill(original);
  await expect(page.locator('#published')).toHaveValue('2026-12-18');
  await expect(page.locator('#clock')).toHaveText('00:00');
  await notice.fill('Reset landing tomorrow by 4pm PST.');
  await expect(page.locator('#published')).toHaveValue('');
  await expect(page.locator('#clock')).toHaveText('—');
  await notice.fill(post);
  await expect(page.locator('#published')).toHaveValue('2026-12-18');
  await page.selectOption('#target','Asia/Shanghai');
  await page.locator('[data-lang=en]').click();
  await expect(notice).toHaveValue(post);
  await expect(page.locator('#converted')).toHaveText('By 2026-12-20 08:00 · Asia/Shanghai (UTC+8)');
  await expect(page.locator('#recognized')).toHaveText('“Tomorrow” means 19 Dec');
  await expect(page.locator('#distance')).toHaveText('≈ 10h 22m left');
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-12-20T00:00:00Z');
  await expect(page.locator('[data-mode=duration]')).toHaveText('Countdown');
  await page.locator('[data-lang=en]').blur();
  expect(calls).toEqual([endpoints[0]]);
  await page.locator('#fetch').click();
  await expect(page.locator('#fetch')).toBeEnabled();
  expect(calls).toEqual([endpoints[0], ...endpoints]);
  for (const width of [1280, 900, 741, 740, 390, 320]) {
    await page.setViewportSize({ width, height:844 });
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.locator('#apply').click();
  await expect(page.locator('#list .record')).toHaveCount(0);
  await expect(page.locator('#bulletin')).toContainText('Posted 2026-12-18');
  await page.locator('#community summary').first().click();
  await expect(page.locator('#current-news')).toContainText('Banked reset');
  await expect(page.locator('#current-news')).toContainText('Reference deadline');
  await page.locator('#history-title').click();
  await expect(page.locator('#history-list a')).toHaveCount(0);
  await expect(page.locator('#credits a')).toHaveCount(2);
  await page.clock.fastForward(300_000);
  await expect(page.locator('#bulletin-distance')).toContainText('Refresh to verify');
  await expect(page.locator('#feed-message')).toContainText('Cached');
  expect(calls).toEqual([endpoints[0], ...endpoints]);
  expect(errors).toEqual([]);
});

test('ordinary pasted text never contacts the service, and failures do not retry or replace a personal timer', async ({page}) => {
  const {status, history}=feedFixture();
  let count=0;
  await page.route('https://codex-resets.com/**', route => {
    count++;
    if (count===1) return route.fulfill({headers:cors,json:status});
    if (count===2) return route.fulfill({status:429,headers:{...cors,'Retry-After':'45'},json:{error:'too many requests'}});
    if (count===3) return route.fulfill({headers:cors,json:{data:null}});
    if (count===4) return route.fulfill({headers:cors,json:{...status,data:{...status.data,scheduled_reset:null}}});
    return route.fulfill({headers:cors,json:history});
  });
  await page.clock.install({ time: new Date('2026-12-19T13:35Z') });
  await page.clock.pauseAt(new Date(currentTime));
  await page.goto(url);
  const input = page.locator('#notice');
  const fetchButton = page.locator('#fetch');
  await expect(page.locator('#latest-text')).toHaveText(post);
  await input.fill('Resets in 2h 15m');
  await page.locator('[data-lang=en]').click();
  await page.clock.fastForward(60_000);
  await page.locator('[data-lang=zh]').click();
  await expect(page.locator('#clock')).toHaveText('15:53');
  await page.locator('#apply').click();
  await input.fill(post);
  expect(count).toBe(1);
  await expect(page.locator('#published')).toHaveValue('2026-12-18');
  await expect(page.locator('#clock')).toHaveText('00:00');
  await fetchButton.click();
  await expect(fetchButton).toBeDisabled();
  await expect(page.locator('#feed-message')).toContainText('频繁');
  await expect(page.locator('#updated')).toContainText('2026-12-19 13:38');
  await expect(page.locator('#apply')).toBeDisabled();
  await page.clock.fastForward(46_000);
  await expect(fetchButton).toBeEnabled();
  expect(count).toBe(2);
  await fetchButton.click();
  await expect(page.locator('#feed-message')).toContainText('有效数据');
  await fetchButton.click();
  await expect(page.locator('#feed-title')).toContainText('暂无待执行公告');
  await expect(page.locator('#published')).toHaveValue('');
  await expect(page.locator('#clock')).toHaveText('—');
  await expect(page.locator('[data-key=short]')).toContainText('15:53');
  expect(count).toBe(5);
});

test('offline artifact has no public fetch control and honors an English locale', async ({browser}) => {
  const page = await browser.newPage({locale:'en-GB',timezoneId:'Asia/Kathmandu'});
  const requests: string[]=[];
  page.on('request',request=>requests.push(request.url()));
  await page.goto(offline);
  await expect(page).toHaveTitle('WhenReset · Reset time');
  await expect(page.locator('#fetch')).toBeHidden();
  await expect(page.locator('#target option').first()).toContainText('Automatic');
  await page.locator('#notice').fill('Published 2026-12-19T05:41:43Z\n' + post);
  await expect(page.locator('#clock')).toHaveText('05:45');
  await expect(page.locator('#published')).toHaveValue('2026-12-18');
  await page.locator('#apply').click();
  await expect(page.locator('#bulletin-time')).toContainText('05:45');
  expect(requests).toEqual([offline]);
  await page.close();
});

test('a delayed response never replaces the user’s newer input', async ({page}) => {
  const {status,history}=feedFixture();
  const calls: string[]=[];
  let resume!: () => void;
  const hold = new Promise<void>(resolve=> {resume=resolve;});
  await page.route('https://codex-resets.com/**',async route=>{
    calls.push(route.request().url());
    if (calls.length===1) await hold;
    await route.fulfill({headers:cors,json:calls.length===1 ? status : history});
  });
  await page.clock.install({ time: new Date('2026-12-19T13:35Z') });
  await page.clock.pauseAt(new Date('2026-12-19T13:38:58Z'));
  await page.goto(url);
  await expect(page.locator('#fetch')).toBeDisabled();
  await page.locator('#notice').fill('Resets in 2h 15m');
  await page.clock.fastForward(4_000);
  resume();
  await expect(page.locator('#feed-title')).toContainText('已收录预告');
  await expect(page.locator('#notice')).toHaveValue('Resets in 2h 15m');
  await expect(page.locator('#clock')).toHaveText('15:53');
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-12-19T15:53:58Z');
  expect(calls).toEqual([endpoints[0]]);
});

test('respects a changed schedule, old source, and timestamp conflicts without manufacturing a reset', async ({page}) => {
  const {status,history,scheduled}=feedFixture();
  let step = 0;
  await page.route('https://codex-resets.com/**',route=>{
    if(route.request().url()===endpoints[1])return route.fulfill({headers:cors,json:history});
    step++;
    const record = step===1 ? {...scheduled,scheduled_for:'2026-12-21T00:00:00Z'} :
      {...scheduled, text:'New post. Reset landing tomorrow by 5pm PST.',id:'88100',
        source:{url:'https://x.com/example/status/88100',type:'x_post'},scheduled_for:'2026-12-20T01:00:00Z'};
    return route.fulfill({headers:cors,json:{...status,data:{...status.data,scheduled_reset:record},
      stale:step===3, time_assessment:step===4 ? {timeline_relation:{retires_current_schedule:true}} : null}});
  });
  await page.clock.install({ time: new Date('2026-12-19T13:35Z') });
  await page.clock.pauseAt(new Date(currentTime));
  await page.goto(url);
  const button=page.locator('#fetch');
  await expect(page.locator('#latest-note')).toContainText('冲突');
  await expect(page.locator('#latest-result')).toBeHidden();
  await expect(page.locator('#distance')).toHaveText('时间待核对');
  await expect(page.locator('.feature')).not.toHaveClass(/live/);
  await button.click();
  await expect(page.locator('#clock')).toHaveText('01:00');
  await expect(page.locator('#latest-text')).toHaveText('New post. Reset landing tomorrow by 5pm PST.');
  await expect(page.locator('#notice')).toHaveValue('');
  await button.click();
  await expect(page.locator('#latest-note')).toContainText('历史缓存');
  await expect(page.locator('#latest-result')).toBeHidden();
  await expect(page.locator('#distance')).toContainText('待刷新');
  await button.click();
  await expect(page.locator('#feed-title')).toContainText('原预告已归档');
  await expect(page.locator('#published')).toHaveValue('');
  await expect(page.locator('#current-news')).not.toContainText('5pm PST');
  await expect(page.locator('#list .record')).toHaveCount(0);
});
