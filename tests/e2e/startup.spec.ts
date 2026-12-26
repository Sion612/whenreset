import { test, expect, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { currentTime, feedFixture, post, sourceDeadline } from '../fixtures/public-feed';

test.use({
  channel:'chromium', locale:'zh-CN', timezoneId:'Europe/London',
  viewport: {width:390, height:844},
  launchOptions:{ args:['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] },
});
const url = pathToFileURL(resolve('WhenReset.html')).href;
const statusUrl = 'https://codex-resets.com/api/v1/status';
const cors = {'Access-Control-Allow-Origin':'*', 'Access-Control-Expose-Headers':'Retry-After'};

async function freeze(page: Page, time = currentTime) {
  await page.clock.install({time:new Date(Date.parse(time)-60_000)});
  await page.clock.pauseAt(new Date(time));
}

test('local clock keeps a timestamped snapshot, catches up and stops exactly at expiry without polling',async ({page}) => {
  const {status} = feedFixture();
  const calls: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https?:/,route=>{
    calls.push(route.request().url());
    return route.fulfill({headers:cors,json:status});
  });
  await freeze(page);
  await page.goto(url);
  await expect(page.locator('#distance')).toHaveText('10:22:00');
  await page.clock.fastForward(300_000);
  await expect(page.locator('#latest-note')).toContainText('上次核对 2026-12-19 13:38 UTC+0');
  await expect(page.locator('#distance')).toHaveText('10:17:00');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable:true, value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward(Date.parse(sourceDeadline) - Date.parse(currentTime) - 301_000);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pageshow'));
  });
  await expect(page.locator('#distance')).toHaveText('00:00:01');
  await page.clock.fastForward(1000);
  await expect(page.locator('#distance')).toHaveText('时间已到，待确认');
  await expect(page.locator('#latest-result')).toBeHidden();
  await expect(page.locator('#latest-posted')).toContainText('2026-12-18 21:41 PST');
  await expect(page.locator('.feature')).not.toHaveClass(/live/);
  await page.clock.fastForward(24*3600_000);
  await expect(page.locator('#distance')).toHaveText('时间已到，待确认');
  expect(calls).toEqual([statusUrl]);
  expect(errors).toEqual([]);
});

test('automatic local time uses the future DST offset and preserves the instant and remaining seconds',async ({page}) => {
  const {status,scheduled}=feedFixture();
  const before='2026-03-29T00:30:00Z';
  const after='2026-03-29T01:30:00Z';
  const record={...scheduled,text:'Resets at 2026-03-29T01:30Z',announced_at:'2026-03-28T18:00Z',scheduled_for:after};
  const response={...status,meta:{generated_at:before},data:{scheduled_reset:record,latest_reset:null}};
  let calls=0;
  await page.route(/^https?:/, route=>{
    calls++;
    return route.fulfill({headers:cors,json:response});
  });
  await freeze(page,before);
  await page.goto(url);
  await expect(page.locator('#target')).toHaveValue('');
  await expect(page.locator('#target option').first()).toContainText('Europe/London');
  await expect(page.locator('#clock')).toHaveText('02:30');
  await expect(page.locator('#offset')).toHaveText('UTC+1');
  await expect(page.locator('#distance')).toHaveText('01:00:00');
  await page.selectOption('#target', 'Asia/Kathmandu');
  await expect(page.locator('#clock')).toHaveText('07:15');
  await expect(page.locator('#offset')).toHaveText('UTC+5:45');
  await page.selectOption('#target', 'America/Los_Angeles');
  await expect(page.locator('#clock')).toHaveText('18:30');
  await expect(page.locator('#local-time')).toHaveText('2026-03-28 18:30');
  await expect(page.locator('#clock')).toHaveAttribute('datetime', after);
  await expect(page.locator('#distance')).toHaveText('01:00:00');
  expect(calls).toBe(1);
});

test('each new page gets its own status. Explicit source expiry stops the clock earlier', async ({page}) => {
  const {status,scheduled} = feedFixture();
  let calls = 0;
  await page.route(/^https?:/,route=>{
    calls++;
    const data = calls===1 ? {...status, time_assessment:{fresh_until:'2026-12-19T13:38:02Z'}} :
      {...status,data:{...status.data,scheduled_reset:{...scheduled,text:'Schedule updated.',scheduled_for:'2026-12-20T00:45:00Z'}}};
    return route.fulfill({headers:cors,json:data});
  });
  await freeze(page);
  await page.goto(url);
  await expect(page.locator('#clock')).toHaveText('00:00');
  await page.clock.fastForward(2000);
  await expect(page.locator('#distance')).toHaveText('待刷新核对');
  await expect(page.locator('#latest-result')).toBeHidden();
  await page.reload();
  await expect(page.locator('#clock')).toHaveText('00:45');
  await expect(page.locator('#face-title')).toHaveText('公告参考时间');
  await expect(page.locator('#distance')).toHaveText('11:06:58');
  await expect(page.locator('#latest-text')).toHaveText('Schedule updated.');
  expect(calls).toBe(2);
});

test('the earliest source cutoff stops the snapshot and only a valid refresh restarts it',async ({page}) => {
  const {status,history}=feedFixture();
  const calls:string[] = [];
  const updates = [
    {...status, fresh_until:'2026-12-19T13:43:02Z', time_assessment:{fresh_until:'2026-12-19T14:00Z'}},
    {...status, meta:{generated_at:'2026-12-19T13:43:02Z'}, time_assessment:{fresh_until:'2026-12-19T13:43:30'}},
    {...status, meta:{generated_at:'2026-12-19T13:43:02Z'}, fresh_until:'2026-12-19T13:44Z'},
  ];
  await page.route(/^https?:/, route=>{
    const request = route.request().url();
    calls.push(request);
    return route.fulfill({headers:cors,json:request===statusUrl ? updates.shift() : history});
  });
  await freeze(page);
  await page.goto(url);
  await expect(page.locator('#distance')).toHaveText('10:22:00');
  await page.clock.fastForward(301_000);
  await expect(page.locator('#distance')).toHaveText('10:16:59');
  await page.clock.fastForward(1000);
  await expect(page.locator('#distance')).toHaveText('待刷新核对');
  await expect(page.locator('#latest-result')).toBeHidden();
  await page.locator('#fetch').click();
  await expect(page.locator('#fetch')).toBeEnabled();
  await expect(page.locator('#distance')).toHaveText('待刷新核对');
  await expect(page.locator('#latest-result')).toBeHidden();
  await expect(page.locator('#latest-text')).toHaveText(post);
  await page.locator('#fetch').click();
  await expect(page.locator('#distance')).toHaveText('10:16:58');
  const historyUrl='https://codex-resets.com/api/v1/resets?limit=20';
  expect(calls).toEqual([statusUrl,statusUrl,historyUrl,statusUrl,historyUrl]);
});

test('an expired public clock never adopts a saved personal target', async ({page}) => {
  const {status} = feedFixture();
  const data = {...status, time_assessment:{fresh_until:'2026-12-19T13:38:02Z'}};
  await page.route(/^https?:/, route => route.fulfill({headers:cors, json:data}));
  await freeze(page);
  await page.goto(url);
  await expect(page.locator('#clock')).toHaveText('00:00');
  await page.locator('#notice').fill('1h');
  await page.selectOption('#window', 'weekly');
  await page.locator('#apply').click();
  const weekly = page.locator('[data-key=weekly]');
  await expect(weekly).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#community summary').first().click();
  await page.locator('#return-latest').click();
  await expect(page.locator('#clock')).toHaveText('00:00');
  await expect(weekly).toHaveAttribute('aria-pressed', 'false');

  await page.clock.fastForward(2000);
  await expect(page.locator('#distance')).toHaveText('待刷新核对');
  await expect(page.locator('#face-title')).toHaveText('当前时间');
  await expect(page.locator('#clock')).toHaveText('13:38');
  await expect(weekly).toHaveAttribute('aria-pressed', 'false');
  await expect(weekly).toContainText('14:38');
  await weekly.click();
  await expect(weekly).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#clock')).toHaveAttribute('datetime', '2026-12-19T14:38:00Z');
});

test('missing, unconfirmed, expired, stale or archived posts never turn a prediction or a banked record into a clock',async ({page}) => {
  const {status,scheduled} = feedFixture();
  const feeds = [
    {...status,data:{...status.data, scheduled_reset:null}},
    {...status,data:{...status.data, scheduled_reset:{...scheduled,scheduled_for:null}}},
    {...status,data:{...status.data, scheduled_reset:{...scheduled,scheduled_for:'2026-12-19T12:00:00Z'}}},
    {...status,stale:true},
    {...status,time_assessment:{state:'newer_record'}},
  ];
  const outcomes = ['暂无待执行公告','时间待核对','时间已到，待确认','待刷新核对','暂无待执行公告'];
  let count=0;
  await page.route(/^https?:/, route=>route.fulfill({headers:cors,json:feeds[count++]}));
  await freeze(page);
  for (const [index,outcome] of outcomes.entries()) {
    await page.goto(url);
    await expect(page.locator('#distance')).toHaveText(outcome);
    await expect(page.locator('#latest-result')).toBeHidden();
    await expect(page.locator('.feature')).not.toHaveClass(/live/);
    await expect(page.locator('#list .record')).toHaveCount(0);
    if (index===0 || index===4) {
      await expect(page.locator('#latest-posted')).toContainText('额外重置机会');
      await expect(page.locator('#latest-text')).not.toHaveText(post);
    }
    if (index===1) await expect(page.locator('#latest-note')).toContainText('没有明确排期');
    if (index>=1 && index<=3) await expect(page.locator('#latest-posted')).toContainText('2026-12-18 21:41 PST');
    if (index===3) await expect(page.locator('#latest-note')).toContainText('历史缓存');
  }
  expect(count).toBe(feeds.length);
});

test('network errors, malformed data and rate limits stop on open, while manual entry works',async ({page}) => {
  let count = 0;
  await page.route(/^https?:/,route=>{
    count++;
    if (count===1) return route.abort('internetdisconnected');
    if (count===2) return route.fulfill({headers:cors, contentType:'text/html',body:'bad gateway'});
    return route.fulfill({headers:{...cors,'Retry-After':'30'},status:429,json:{}});
  });
  await freeze(page);
  await page.goto(url);
  await expect(page.locator('#latest-note')).toContainText('暂时连不上');
  await page.locator('#notice').fill('Resets in 2h 15m');
  await expect(page.locator('#clock')).toHaveText('15:53');
  await page.locator('#notice').fill(post);
  await expect(page.locator('#fetch')).toHaveText('用 Tibo 核对发布日');
  await expect(page.locator('#published')).toHaveValue('');
  await page.locator('#published').fill('2026-12-18');
  await expect(page.locator('#clock')).toHaveText('00:00');
  await page.clock.fastForward(600_000);
  expect(count).toBe(1);
  await page.reload();
  await expect(page.locator('#latest-note')).toContainText('未读到有效数据');
  await page.reload();
  await expect(page.locator('#latest-note')).toContainText('频繁');
  await expect(page.locator('#fetch')).toBeDisabled();
  await page.clock.fastForward(29_000);
  await expect(page.locator('#fetch')).toBeDisabled();
  await page.clock.fastForward(1000);
  await expect(page.locator('#fetch')).toBeEnabled();
  await page.clock.fastForward(600_000);
  expect(count).toBe(3);
});

test('a late public response cannot select, change or postpone a personal timer. Switching back uses the local copy', async ({page}) => {
  const {status}=feedFixture();
  let release!: () => void;
  const pending = new Promise<void>(done=>{ release=done; });
  let count=0;
  await page.route(/^https?:/,async route=>{
    count++;
    await pending;
    return route.fulfill({headers:cors,json:status});
  });
  await freeze(page);
  await page.goto(url);
  await expect(page.locator('#distance')).toContainText('正在获取');
  await page.locator('[data-mode=duration]').click();
  await page.locator('#hours').fill('1');
  await page.locator('#window').selectOption('weekly');
  await page.locator('#apply').click();
  await page.clock.fastForward(3000);
  release();
  await expect(page.locator('#feed-title')).toContainText('已收录预告');
  await expect(page.locator('#clock')).toHaveText('14:38');
  await page.locator('[data-mode=paste]').click();
  await expect(page.locator('#clock')).toHaveText('14:38');
  await page.locator('#community summary').first().click();
  await page.locator('#return-latest').click();
  await expect(page.locator('#clock')).toHaveText('00:00');
  await expect(page.locator('#distance')).toHaveText('10:21:57');
  await expect(page.locator('[data-key=weekly]')).toContainText('14:38');
  await page.locator('[data-key=weekly]').click();
  await expect(page.locator('#clock')).toHaveText('14:38');
  expect(count).toBe(1);
});
