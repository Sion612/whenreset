import { expect, test, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { currentTime, feedFixture } from '../fixtures/public-feed';

const file = pathToFileURL(resolve('WhenReset.html')).href;
const offline = pathToFileURL(resolve('WhenReset-offline.html')).href;
// This needs an unindexed post. The real "Something fast." example now has
// a verified publication date and its own body-match regression tests.
const stream = 'Livestream at 11am PST. A quick demo.';
const statusUrl = 'https://codex-resets.com/api/v1/status';
const historyUrl = 'https://codex-resets.com/api/v1/resets?limit=100';
const cors = {'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Retry-After'};
const posted='2026-12-19T06:15:03.123Z';
const link='https://x.com/example/status/'+((BigInt(Date.parse(posted))-1288834974657n)<<22n | 45n);
test.use({
  channel:'chromium',locale:'zh-CN',timezoneId:'Europe/London',
  viewport:{width:1365,height:688},
  launchOptions:{args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']},
});

async function freeze(page: Page) {
  await page.clock.install({time:new Date('2026-12-19T13:37Z')});
  await page.clock.pauseAt(new Date(currentTime));
}

async function start(page: Page) {
  await freeze(page);
  const calls:string[]=[];
  const {status,older,latest}=feedFixture();
  const old = Array.from({length:76},(_,i)=>({
    ...older,id:String(7000+i),text: i===55 ? 'Historical bulletin 55. '+'Details '.repeat(305) : 'Historical bulletin number '+i,
    source:{url:'https://x.com/example/status/'+(7000+i)},
  }));
  const history={data:[latest,...old],meta:status.meta};
  await page.route(/^https?:/,async route=>{
    const req=route.request();
    const headers=await req.allHeaders();
    calls.push(req.url());
    if (![statusUrl,historyUrl].includes(req.url())||req.method()!=='GET'||req.postData()||headers.cookie||headers.authorization||headers.referer) {
      calls.push('invalid');
      return route.abort();
    }
    return route.fulfill({headers:cors,json:req.url()===statusUrl?status:history});
  });
  await page.goto(file);
  await expect(page.locator('#clock')).toHaveText('00:00');
  return calls;
}

test('a non-reset livestream needs only the event day. Trial dates are opt-in and survive a peek at the latest post',async({page})=>{
  const calls=await start(page);
  const input=page.locator('#notice');
  const clock=page.locator('#clock');
  const date=page.locator('#published');
  await input.fill(stream);
  await expect(page.locator('#window')).toBeHidden();
  await expect(page.locator('#face-title')).toHaveText('原文时间');
  await expect(clock).toHaveText('11:00');
  await expect(clock).toHaveAttribute('datetime','');
  await expect(page.locator('#recognized')).toContainText('19:00 UTC');
  await expect(page.locator('#origin')).toHaveValue('-08:00');
  await expect(date).toHaveValue('');
  await expect(page.locator('#converted')).toContainText('直播日期');
  await expect(page.locator('#apply')).toBeHidden();
  await expect(page.locator('#try-yesterday')).toContainText('12/18 → 19:00');
  await expect(page.locator('#try-today')).toContainText('12/19 → 19:00');
  if (process.env.WHENRESET_CAPTURE) {
    await page.mouse.move(0,0);
    await page.screenshot({path:'docs/old-post.png',fullPage:true});
  }
  await page.locator('#try-yesterday').click();
  await expect(page.locator('#face-title')).toContainText('试算');
  await expect(date).toHaveValue('2026-12-18');
  await expect(clock).toHaveAttribute('datetime','2026-12-18T19:00:00Z');
  await expect(page.locator('#distance')).toContainText('已过去');
  await page.locator('#peek-latest').click();
  await expect(clock).toHaveAttribute('datetime','2026-12-20T00:00:00Z');
  await page.clock.fastForward(3000);
  await expect(page.locator('#distance')).toHaveText('10:21:57');
  await page.locator('#resume').click();
  await expect(input).toHaveValue(stream);
  await expect(date).toHaveValue('2026-12-18');
  await expect(clock).toHaveText('19:00');
  await page.locator('#try-today').click();
  await expect(page.locator('#distance')).toContainText('还剩');
  await date.fill('2026-07-01');
  await expect(clock).toHaveText('20:00');
  await expect(page.locator('#face-title')).toHaveText('直播时间');
  await page.locator('#origin').selectOption('America/Los_Angeles');
  await expect(clock).toHaveText('19:00');
  await page.locator('[data-lang=en]').click();
  await expect(page.locator('#face-title')).toHaveText('Livestream time');
  if (process.env.WHENRESET_CAPTURE) {
    await page.mouse.move(0,0);
    await page.screenshot({path:'docs/old-post-en.png',fullPage:true});
  }
  await page.locator('#target').selectOption('Asia/Shanghai');
  await expect(page.locator('#converted')).toContainText('2026-07-02 02:00');
  await page.locator('#clear').click();
  await expect(clock).toHaveText('08:00');
  await expect(page.locator('#distance')).toHaveText('10:21:57');
  await expect(page.locator('#list .record')).toHaveCount(0);
  expect(calls).toEqual([statusUrl]);
});

test('a local archive lookup selects older records, keeps the draft and matches long posts via their links',async({page})=>{
  const calls=await start(page);
  const input=page.locator('#notice');
  const open=page.locator('#archive-open');
  const search=page.locator('#archive-search');
  await input.fill(stream);
  await page.locator('#try-yesterday').click();
  await open.click();
  await expect(page.locator('#archive-dialog')).toBeVisible();
  await expect(page.locator('.archive-row')).toHaveCount(77);
  await expect(page.locator('#archive-summary')).toContainText('77 / 77');
  await search.fill('missing-words');
  await expect(page.locator('.archive-row:visible')).toHaveCount(0);
  await expect(page.locator('#archive-summary')).toContainText('没有匹配项');
  for (const query of ['2026年12月12日','12 月 12 日','2026/12/12',
    'https://x.com/example/status/10001?s=20','https://twitter.com/example/status/10001#top']) {
    await search.fill(query);
    await expect(page.locator('.archive-row:visible')).toHaveCount(1);
    await expect(page.locator('.archive-row:visible')).toContainText('额外重置机会');
  }
  await search.fill('https://x.com/other/status/10001?s=20');
  await expect(page.locator('.archive-row:visible')).toHaveCount(0);
  await search.fill('Historical bulletin 55');
  await expect(page.locator('.archive-row:visible')).toHaveCount(1);
  await page.locator('.archive-row:visible').click();
  await expect(page.locator('#latest-title')).toContainText('历史');
  await expect(page.locator('#latest-text')).toContainText('Historical bulletin 55');
  await expect(page.locator('#latest-link')).toHaveAttribute('href','https://x.com/example/status/7055');
  await expect(page.locator('#clock')).toHaveText('12:15');
  await expect(page.locator('#face-title')).toHaveText('历史记录时间');
  await expect(page.locator('#distance')).toContainText('已过去');
  await expect(page.locator('.feature')).not.toHaveClass(/live/);
  await page.locator('#target').selectOption('Asia/Shanghai');
  await expect(page.locator('#clock')).toHaveText('20:15');
  await page.locator('#resume').click();
  await expect(input).toHaveValue(stream);
  await expect(page.locator('#published')).toHaveValue('2026-12-18');
  await expect(page.locator('#clock')).toHaveText('03:00');
  await open.click();
  await search.fill('2026-12-12');
  await expect(page.locator('.archive-row:visible')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#archive-dialog')).toBeHidden();
  await input.fill('https://x.com/example/status/7055');
  await expect(page.locator('#face-title')).toHaveText('历史记录时间');
  await expect(page.locator('#apply')).toBeHidden();
  await expect(page.locator('#clock')).toHaveText('20:15');
  await input.fill('Historical bulletin number 57');
  await expect(page.locator('#clock')).toHaveText('20:15');
  await expect(page.locator('#post-link')).toHaveAttribute('href','https://x.com/example/status/7057');
  await page.locator('#clear').click();
  await expect(page.locator('#clock')).toHaveText('08:00');
  expect(calls).toEqual([statusUrl,historyUrl]);
});

test('an old X link helps anchor relative days offline but never supplies a missing event day silently', async({page})=>{
  const other:string[]=[];
  await freeze(page);
  page.on('request',req=>{if(req.url()!==offline)other.push(req.url());});
  await page.goto(offline);
  const input=page.locator('#notice');
  const date=page.locator('#published');
  await expect(page.locator('#archive-open')).toBeHidden();
  await input.fill(link);
  await expect(page.locator('#clock')).toHaveAttribute('datetime',posted);
  await expect(page.locator('#assumption')).toContainText('没有访问 X');
  await input.fill(stream+'\n'+link);
  await expect(date).toHaveValue('');
  await expect(page.locator('#try-post')).toContainText('2026-12-18');
  await expect(page.locator('#try-today')).toBeHidden();
  await page.locator('#try-post').click();
  await expect(page.locator('#clock')).toHaveText('19:00');
  await input.fill('Livestream tomorrow at 11am PST.\n'+link);
  await expect(date).toHaveValue('2026-12-18');
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-12-19T19:00:00Z');
  await expect(page.locator('#assumption')).toContainText('链接推算');
  await input.fill('Posted 2026-12-17T23:59:00Z\nTomorrow at 11am PST.\n'+link);
  await expect(page.locator('#feedback')).toContainText('原帖时间无效');
  await expect(page.locator('#clock')).toHaveText('—');
  await input.fill('Livestream tomorrow at 11am PST.\n'+link.replace('x.com','x.com.example.org'));
  await expect(date).toHaveValue('');
  expect(other).toEqual([]);
});

test('history browsing preserves personal windows and never starts a new timer',async({page})=>{
  const calls=await start(page);
  await page.locator('#notice').fill('Resets in 1h 10m');
  await page.locator('#window').selectOption('weekly');
  await page.locator('#apply').click();
  const clock=page.locator('#clock');
  await expect(clock).toHaveText('14:48');
  await page.locator('#archive-open').click();
  await page.locator('.archive-row').first().click();
  await expect(page.locator('#latest-title')).toContainText('额外重置机会');
  await expect(page.locator('#clock')).toHaveText('04:09');
  await page.clock.fastForward(60_000);
  await page.locator('#resume').click();
  await expect(page.locator('#distance')).toHaveText('还剩约 1 小时 9 分钟');
  await expect(clock).toHaveText('14:48');
  await expect(page.locator('#list .record')).toHaveCount(1);
  expect(calls).toEqual([statusUrl,historyUrl]);
});

test('trial dates use the source calendar across midnight and keep the chosen date fixed', async({page})=>{
  await page.clock.install({time:new Date('2026-12-20T07:58:50Z')});
  await page.clock.pauseAt(new Date('2026-12-20T07:59:00Z'));
  await page.goto(offline);
  await page.locator('#notice').fill(stream);
  await expect(page.locator('#published')).toHaveValue('');
  await expect(page.locator('#trial-label')).toContainText('PST → 伦敦');
  await expect(page.locator('#try-today')).toContainText('12/19 → 19:00');
  await page.locator('#target').selectOption('Asia/Shanghai');
  await expect(page.locator('#try-today')).toContainText('12/19 → 03:00 (+1天)');
  await page.locator('#try-today').click();
  await page.clock.fastForward(61_000);
  await expect(page.locator('#try-today')).toContainText('12/20 → 03:00 (+1天)');
  await expect(page.locator('#try-yesterday')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#published')).toHaveValue('2026-12-19');
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-12-19T19:00:00Z');
});

test('editing a saved stream keeps it a stream across tabs, dates and languages',async({page})=>{
  const calls=await start(page);
  await page.locator('#notice').fill(stream);
  await page.locator('#try-yesterday').click();
  await page.locator('#apply').click();
  await expect(page.locator('#bulletin-title')).toContainText('直播时间');
  await page.locator('#adjust').click();
  await expect(page.locator('#notice')).toHaveValue(/直播|Livestream/i);
  await expect(page.locator('#published')).toHaveValue('2026-12-18');
  await page.locator('[data-mode=duration]').click();
  await page.locator('[data-mode=paste]').click();
  await page.locator('[data-lang=en]').click();
  await expect(page.locator('#face-title')).toHaveText('Livestream time · Trial');
  await page.locator('#published').fill('2026-07-01');
  await expect(page.locator('#clock')).toHaveText('20:00');
  await page.locator('#apply').click();
  await expect(page.locator('#bulletin-title')).toHaveText('Livestream time');
  await expect(page.locator('#list .record')).toHaveCount(0);
  expect(calls).toEqual([statusUrl]);
});

test('the two languages fit narrow screens in the editor, search results and historical view',async({page})=>{
  const calls=await start(page);
  await page.locator('#notice').fill(stream);
  const widths=[320,360,390,620,740,741,900,1365];
  async function check(state:string) {
    for (const width of widths) {
      await page.setViewportSize({width,height:width<600?650:760});
      const clipped=await page.evaluate(()=> {
        const selectors=['html','#archive-dialog','.archive-body','#archive-list',
          '#archive-open','#try-yesterday','#try-today','#resume','#latest','#manual-news'];
        return selectors.filter(sel=>{
          const element=document.querySelector<HTMLElement>(sel);
          return element && element.offsetWidth && element.scrollWidth>element.clientWidth+1;
        });
      });
      expect(clipped,state+' at '+width+'px').toEqual([]);
    }
  }
  for (const language of ['zh','en']) {
    await page.locator('[data-lang='+language+']').click();
    await check(language+' trial');
    await page.locator('#archive-open').click();
    await page.locator('#archive-search').fill('Historical bulletin 55');
    await expect(page.locator('.archive-row:visible')).toHaveCount(1);
    await check(language+' results');
    await page.locator('.archive-row:visible').click();
    await check(language+' entry');
    await page.locator('#resume').click();
    await expect(page.locator('#notice')).toHaveValue(stream);
  }
  expect(calls).toEqual([statusUrl,historyUrl]);
});

test('a failed history lookup cannot cancel a valid live clock and respects Retry-After',async({page})=>{
  const calls=await start(page);
  await page.route(historyUrl,route=>{
    calls.push(historyUrl);
    return route.fulfill({status:429,headers:{...cors,'Retry-After':'25'},json:{}});
  });
  await page.locator('#archive-open').click();
  await expect(page.locator('#archive-notice')).toContainText('频繁');
  await expect(page.locator('#archive-refresh')).toBeDisabled();
  await page.locator('#archive-close').click();
  await expect(page.locator('#distance')).toHaveText('10:22:00');
  await expect(page.locator('#fetch')).toBeDisabled();
  await page.clock.fastForward(25_000);
  await expect(page.locator('#fetch')).toBeEnabled();
  await expect(page.locator('#distance')).toHaveText('10:21:35');
  expect(calls).toEqual([statusUrl,historyUrl]);
});
