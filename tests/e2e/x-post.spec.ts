import { expect, test, type Page, type Route } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { currentTime, feedFixture } from '../fixtures/public-feed';
import { genericPost, longStart, postStub, streamPost } from '../fixtures/public-post';

const url=pathToFileURL(resolve('WhenReset.html')).href;
const offline=pathToFileURL(resolve('WhenReset-offline.html')).href;
const statusUrl='https://codex-resets.com/api/v1/status';
const cors={'access-control-allow-origin':'*','access-control-expose-headers':'Retry-After'};
const first=postStub();
const second=postStub('2026-09-05T00:39:25.112Z',2);
const third=postStub('2026-07-02T10:39:25.115Z',3);
const send=(route:Route,json:unknown)=>route.fulfill({json,headers:cors});

test.use({
  channel:'chromium',timezoneId:'Europe/London',locale:'zh-CN',viewport:{width:1365,height:688},
  launchOptions:{args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']},
});

async function start(page: Page, reply:(route:Route,address:string)=>Promise<void>, cached=false) {
  const {status,scheduled}=feedFixture();
  if (cached) status.data.scheduled_reset={...scheduled,id:first.id,source:{...scheduled.source,url:first.url}};
  const calls:string[]=[];
  await page.clock.install({time:new Date('2026-12-19T13:37:00Z')});
  await page.clock.pauseAt(new Date(currentTime));
  await page.route(/^https?:/,async route=>{
    const request=route.request();
    const address=request.url();
    const h=await request.allHeaders();
    calls.push(address);
    if (request.method()!=='GET'||request.postData()||h.authorization||h.cookie||h.referer) {
      calls.push('unexpected metadata');
      return route.abort();
    }
    if(address===statusUrl)return send(route,status);
    return reply(route,address);
  });
  await page.goto(url);
  await expect(page.locator('#clock')).toHaveText('00:00');
  return calls;
}

async function enter(page:Page,value:string) {
  await page.locator('#notice').fill(value);
  await page.clock.fastForward(260);
}

test('paste one Tibo link and get the text, publication day, verified zone and local target without another click',async({page})=>{
  const calls=await start(page,r=>send(r,first.embed('Hello &amp; welcome!<br>'+genericPost)));
  await enter(page,first.url+'?s=20&t=never_forward#anchor');
  const clock=page.locator('#clock');
  await expect(page.locator('#linked-text')).toHaveText('Hello & welcome!\n'+genericPost);
  await expect(page.locator('#linked-posted')).toHaveAttribute('datetime',first.instant);
  await expect(page.locator('#linked-posted')).toContainText('伦敦 · 2026-12-19 05:41');
  await expect(page.locator('#linked-original')).toHaveAttribute('href',first.url);
  await expect(page.locator('#published')).toHaveValue('2026-12-18');
  await expect(page.locator('#post-fields')).toBeHidden();
  await expect(page.locator('#recognized')).toContainText('12 月 19 日 · 16:00 PST');
  await expect(page.locator('#origin')).toHaveValue('-08:00');
  await expect(page.locator('#converted')).toContainText('2026-12-20 00:00');
  await expect(clock).toHaveAttribute('datetime','2026-12-20T00:00:00Z');
  await expect(page.locator('#distance')).toHaveText('10:22:00');
  await page.clock.fastForward(3000);
  await expect(page.locator('#distance')).toHaveText('10:21:57');
  await expect(page.locator('#list .record')).toHaveCount(0);
  await expect(page.locator('#converted')).toBeInViewport();
  expect(await page.locator('#notice').evaluate(node=>node.scrollHeight<=node.clientHeight+1)).toBe(true);
  if (process.env.WHENRESET_CAPTURE) {
    await page.locator('#notice').blur();
    await page.mouse.move(0,0);
    await page.screenshot({path:'docs/link.png',fullPage:true});
  }
  await page.locator('#check-source').click();
  await expect(page.locator('#published')).toHaveJSProperty('readOnly',true);
  await page.locator('#check-source').click();
  await page.locator('#target').selectOption('Asia/Shanghai');
  await expect(clock).toHaveText('08:00');
  await page.locator('[data-lang=en]').click();
  await expect(page.locator('#linked-posted')).toContainText('Beijing · 2026-12-19 13:41');
  await expect(page.locator('#distance')).toHaveText('10:21:57');
  if (process.env.WHENRESET_CAPTURE) {
    await page.mouse.move(0,0);
    await page.screenshot({path:'docs/link-en.png',fullPage:true});
  }
  await page.locator('#peek-latest').click();
  await page.locator('#resume').click();
  await expect(page.locator('#linked-text')).toContainText(genericPost);
  await page.locator('#clear').click();
  await expect(page.locator('#linked')).toBeHidden();
  await expect(page.locator('#linked-text')).toBeEmpty();
  await enter(page,first.url);
  await expect(page.locator('#linked-text')).toContainText(genericPost);
  expect(calls).toEqual([statusUrl,first.x]);
});

test('one clock and no day uses an explicit posting-day trial, editable without changing the original',async({page})=>{
  const calls=await start(page,r=>send(r,first.embed(streamPost)));
  await enter(page,first.url.replace('x.com','mobile.twitter.com'));
  await expect(page.locator('#face-title')).toHaveText('直播时间 · 试算');
  await expect(page.locator('#assumption')).toContainText('发帖当天');
  await expect(page.locator('#published')).toHaveValue('2026-12-18');
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-12-18T19:00:00Z');
  await expect(page.locator('#distance')).toContainText('已过去');
  await page.locator('#check-source').click();
  await page.locator('#published').fill('2026-07-01');
  await expect(page.locator('#clock')).toHaveText('20:00');
  await page.locator('#origin').selectOption('America/Los_Angeles');
  await expect(page.locator('#clock')).toHaveText('19:00');
  await expect(page.locator('#face-title')).toHaveText('直播时间');
  await page.locator('[data-mode=duration]').click();
  await page.locator('[data-mode=paste]').click();
  await expect(page.locator('#published')).toHaveValue('2026-07-01');
  await expect(page.locator('#linked-text')).toHaveText(streamPost);
  expect(calls).toEqual([statusUrl,first.x]);
});

test('a current public match satisfies the paste without an X request',async({page})=>{
  const calls=await start(page,r=>r.abort(),true);
  await enter(page,first.url+'?ref=ignore');
  await expect(page.locator('#linked-title')).toContainText('已收录');
  await expect(page.locator('#linked-text')).toContainText('tomorrow by 4pm PST');
  await expect(page.locator('#assumption')).toContainText('与来源核对');
  await expect(page.locator('#distance')).toHaveText('10:22:00');
  expect(calls).toEqual([statusUrl]);
});

test('only a clipped public post triggers a full text check and an eligibility cutoff stays separate',async({page})=>{
  const body=longStart+'You can upgrade today before 8pm PT to qualify.';
  const calls=await start(page,(r,address)=>send(r,address===second.x ? second.embed(longStart+'…'):second.full(body)));
  await enter(page,second.url);
  await expect(page.locator('#linked-title')).toContainText('FxEmbed');
  await expect(page.locator('#linked-text')).toHaveText(body);
  await page.setViewportSize({width:360,height:760});
  const expand=page.locator('#linked-expand');
  await expect(expand).toBeVisible();
  await expand.click();
  await expect(expand).toHaveAttribute('aria-expanded','true');
  expect(await page.locator('#linked-text').evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
  await page.locator('[data-lang=en]').click();
  await expect(expand).toHaveText('Show less');
  await expand.click();
  await expect(expand).toHaveAttribute('aria-expanded','false');
  await page.locator('[data-lang=zh]').click();
  await expect(page.locator('#face-title')).toHaveText('开通或升级截止');
  await expect(page.locator('#published')).toHaveValue('2026-09-04');
  await expect(page.locator('#converted')).toContainText('2026-09-05 04:00');
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-09-05T03:00:00Z');
  await expect(page.locator('#distance')).toContainText('已过去');
  await expect(page.locator('#list .record')).toHaveCount(0);
  expect(calls).toEqual([statusUrl,second.x,second.fx]);
});

test('an update without a clock or a partial response shows only the post time',async({page})=>{
  const calls=await start(page,(r,address)=>{
    if(address===first.x)return send(r,first.embed(genericPost));
    if(address===second.x)return send(r,second.embed('The reset has landed!'));
    if(address===third.x)return send(r,third.embed(genericPost+' '+longStart+'…'));
    return r.fulfill({status:503,headers:cors,json:{}});
  });
  await enter(page,first.url);
  await expect(page.locator('#converted')).toContainText('2026-12-20');
  await enter(page,second.url);
  await expect(page.locator('#face-title')).toHaveText('原帖发布时间');
  await expect(page.locator('#clock')).toHaveAttribute('datetime',second.instant);
  await expect(page.locator('#converted')).toBeEmpty();
  await expect(page.locator('#feedback')).toContainText('发帖时间');
  await enter(page,third.url);
  await expect(page.locator('#linked-message')).toContainText('原帖节选');
  await expect(page.locator('#clock')).toHaveAttribute('datetime',third.instant);
  await expect(page.locator('#converted')).toBeEmpty();
  await expect(page.locator('#apply')).toBeHidden();
  expect(calls).toEqual([statusUrl,first.x,second.x,third.x,third.fx]);
});

test('unrelated URLs, unsafe HTML and an unverified identity cannot become an event',async({page})=>{
  const calls=await start(page,(r,address)=>send(r,address===first.x ?
    {...first.embed(genericPost),author_url:'https://x.com/other'} :
    second.embed('<img src="https://example.invalid/a">'+genericPost)));
  for(const raw of [first.url.replace('thsottiaux','someone'),first.url.replace('x.com','x.com.example.org'),
    'Meeting tomorrow at 4pm PST\n'+first.url,first.url+'\n'+second.url]) {
    await enter(page,raw);
    await expect(page.locator('#linked')).toBeHidden();
  }
  expect(calls).toEqual([statusUrl]);
  for(const link of [first,second]){
    await enter(page,link.url);
    await expect(page.locator('#linked-message')).toContainText('无法核对');
    await expect(page.locator('#linked-text')).toBeEmpty();
    await expect(page.locator('#linked-posted')).toBeHidden();
    await expect(page.locator('#clock')).toHaveText('—');
  }
  expect(calls).toEqual([statusUrl,first.x,second.x]);
});

test('late X results cannot override newer input, history or an existing timer',async({page})=>{
  let release!:()=>void;
  const block=new Promise<void>(resolve=>{release=resolve;});
  const calls=await start(page,async(r,address)=>{
    if(address===first.x) {
      await block;
      return send(r,first.embed(genericPost));
    }
    return send(r,second.embed('Livestream today at 11am PT.'));
  });
  await page.locator('#notice').fill('Resets in 1h');
  await page.locator('#apply').click();
  await enter(page,first.url);
  await expect.poll(()=>calls.length).toBe(2);
  await expect(page.locator('#linked-title')).toContainText('正在读取');
  await enter(page,second.url);
  await expect(page.locator('#linked-text')).toContainText('Livestream');
  release();
  await page.clock.fastForward(10_000);
  await expect(page.locator('#linked-original')).toHaveAttribute('href',second.url);
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-09-04T18:00:00Z');
  await page.locator('#clear').click();
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-12-19T14:38:00Z');
  await page.locator('#notice').fill(third.url);
  await page.locator('#clear').click();
  await page.clock.fastForward(1000);
  expect(calls).toEqual([statusUrl,first.x,second.x]);
});

test('no retry or disclosure to a second service when X is limited or missing',async({page})=>{
  const calls=await start(page,(r,address)=>address===first.x ?
    r.fulfill({status:429,json:{},headers:{...cors,'Retry-After':'20'}}):
    r.fulfill({status:404,json:{},headers:cors}));
  await enter(page,first.url);
  await expect(page.locator('#linked-message')).toContainText('请求受限');
  await enter(page,second.url);
  await expect(page.locator('#linked-message')).toContainText('请求受限');
  await page.clock.fastForward(21_000);
  expect(calls).toEqual([statusUrl,first.x]);
  await page.locator('#clear').click();
  await enter(page,second.url);
  await expect(page.locator('#linked-message')).toContainText('公开原文不可用');
  await expect(page.locator('#face-title')).toHaveText('链接时间 · 推算');
  await expect(page.locator('#clock')).toHaveAttribute('datetime',second.instant);
  expect(calls).toEqual([statusUrl,first.x,second.x]);
});

test('an X link in the offline build stays local, even for the supported account',async({page})=>{
  const calls:string[]=[];
  await page.route(/^https?:/,r=>{ calls.push(r.request().url()); return r.abort(); });
  await page.clock.install({time:new Date(currentTime)});
  await page.goto(offline);
  await enter(page,first.url);
  await expect(page.locator('#linked')).toBeHidden();
  await expect(page.locator('#assumption')).toContainText('没有访问 X');
  await expect(page.locator('#face-title')).toHaveText('链接时间 · 推算');
  expect(calls).toEqual([]);
});

test('a second native paste input replaces only a previous standalone link without reading the system clipboard',async({page})=>{
  const calls=await start(page,(r,address)=>send(r,address===first.x?first.embed(genericPost):second.embed(streamPost)));
  const notice=page.locator('#notice');
  const paste=async(value:string)=> {
    await notice.evaluate((node:HTMLTextAreaElement,text)=>{
      node.focus();
      node.setRangeText(text,node.selectionStart,node.selectionEnd,'end');
      node.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste',data:text}));
    },value);
    await page.clock.fastForward(260);
  };
  await paste(first.url+'?s=20');
  await expect(page.locator('#linked-text')).toHaveText(genericPost);
  await paste(second.url);
  await expect(notice).toHaveValue(second.url);
  await expect(page.locator('#linked-text')).toHaveText(streamPost);
  await notice.evaluate((node:HTMLTextAreaElement)=>node.setSelectionRange(12,12));
  await paste(first.url);
  await expect(notice).toHaveValue(first.url);
  await expect(page.locator('#linked-text')).toHaveText(genericPost);
  await paste('\n'+streamPost);
  await expect(notice).toHaveValue(first.url+'\n'+streamPost);
  await expect(page.locator('#linked')).toBeHidden();
  expect(calls).toEqual([statusUrl,first.x,second.x]);
});

test('the public X path is independent of unavailable community data and recovers from a timeout',async({page})=>{
  const calls:string[]=[];
  let release!:()=>void;
  const block=new Promise<void>(resolve=>{release=resolve;});
  await page.clock.install({time:new Date('2026-12-19T13:37:00Z')});
  await page.clock.pauseAt(new Date(currentTime));
  await page.route(/^https?:/,async route=>{
    const address=route.request().url();
    calls.push(address);
    if(address===statusUrl)return route.fulfill({status:503,json:{},headers:cors});
    if(address===first.x)await block;
    return send(route,address===first.x?first.embed(genericPost):second.embed('Livestream at 10am PT today.'));
  });
  await page.goto(url);
  await expect(page.locator('#latest-note')).toContainText('暂时连不上');
  await enter(page,first.url);
  await expect.poll(()=>calls.length).toBe(2);
  await page.clock.fastForward(8100);
  await expect(page.locator('#linked-message')).toContainText('超时');
  release();
  await enter(page,second.url);
  await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-09-04T17:00:00Z');
  await expect(page.locator('#feed-message')).toBeHidden();
  await expect(page.locator('#linked-message')).toBeHidden();
  expect(calls).toEqual([statusUrl,first.x,second.x]);
});

test('the post clock does not invent an instant in a skipped or repeated source hour',async({page})=>{
  const calls=await start(page,(r,address)=>send(r,address===first.x?
    first.embed('Live stream March 29, 2026 at 1:30am Europe/London.'):
    second.embed('Live stream October 25, 2026 at 1:30am Europe/London.')));
  for(const post of [first,second]) {
    await enter(page,post.url);
    await expect(page.locator('#linked-posted')).toHaveAttribute('datetime',post.instant);
    await expect(page.locator('#converted')).toContainText('夏令时');
    await expect(page.locator('#clock')).toHaveText('—');
    await expect(page.locator('#apply')).toBeDisabled();
    await expect(page.locator('#post-fields')).toBeVisible();
  }
  expect(calls).toEqual([statusUrl,first.x,second.x]);
});

test('the post and correction controls fit both languages on narrow screens',async({page})=>{
  const calls=await start(page,r=>send(r,first.embed(streamPost+' '+'a'.repeat(150))));
  await enter(page,first.url);
  await expect(page.locator('#face-title')).toContainText('试算');
  for(const lang of ['zh','en']) {
    await page.locator('[data-lang='+lang+']').click();
    for (const open of [false,true]) {
      if (open) await page.locator('#check-source').click();
      for (const width of [320,360,390,620,740,741,900,1365]) {
        await page.setViewportSize({width,height:780});
        const clipped=await page.evaluate(()=>['html','#linked','.panel','#linked-text','#check-source','#linked-posted','.feature','#distance']
          .filter(key=>{const el=document.querySelector<HTMLElement>(key)!;return el.scrollWidth>el.clientWidth+1;}));
        expect(clipped,lang+' '+open+' '+width).toEqual([]);
      }
      if (open) await page.locator('#check-source').click();
    }
  }
  expect(calls).toEqual([statusUrl,first.x]);
});
