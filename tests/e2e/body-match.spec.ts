import { expect, test, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { feedFixture } from '../fixtures/public-feed';
import { postStub } from '../fixtures/public-post';

const stream='Livestream at 11am PST. Something fast.';
const permalink='https://x.com/thsottiaux/status/2132542840286879982';
const status='https://codex-resets.com/api/v1/status';
const url=(offline:boolean)=>pathToFileURL(resolve('WhenReset'+(offline?'-offline':'')+'.html')).href;
test.use({channel:'chromium',timezoneId:'Europe/London',locale:'zh-CN',viewport:{width:608,height:712},
  launchOptions:{args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']}});

async function open(page:Page,offline:boolean) {
  const calls:string[]=[];
  await page.route(/^https?:/,route=>{
    const address=route.request().url();
    calls.push(address);
    if (address!==status || offline) return route.abort();
    return route.fulfill({json:feedFixture().status,headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await page.clock.install({time:new Date('2026-12-19T20:47:00Z')});
  await page.clock.pauseAt(new Date('2026-12-19T20:48:00Z'));
  await page.goto(url(offline));
  return calls;
}

for(const offline of [false,true]) {
  test('exact screenshot text finds the original posting day with no extra requests, '+(offline?'offline':'connected'),async({page})=>{
    const calls=await open(page,offline);
    const input=page.locator('#notice');
    await input.fill('2h 15m');
    await page.selectOption('#window','weekly');
    await input.press('Enter');
    const saved=page.locator('[data-key=weekly]');
    await expect(saved).toContainText('23:03');
    await input.fill(stream);
    await expect(page.locator('#clock')).toHaveAttribute('datetime','2026-12-14T19:00:00Z',{timeout:1500});
    await expect(page.locator('#window')).toBeHidden();
    await expect(page.locator('#feedback')).toBeEmpty();
    await expect(page.locator('#face-title')).toHaveText('直播时间 · 试算');
    await expect(page.locator('#linked-original')).toHaveAttribute('href',permalink);
    await expect(page.locator('#linked-posted')).toContainText('2026-12-14 18:26');
    await expect(page.locator('#linked-text')).toBeHidden();
    await expect(page.locator('#published')).toHaveValue('2026-12-14');
    await expect(page.locator('#origin')).toHaveValue('-08:00');
    await expect(page.locator('#assumption')).toContainText('发帖当天');
    await expect(page.locator('#assumption')).toContainText('2026-12-14 10:26 UTC-8');
    await expect(page.locator('#converted')).toContainText('2026-12-14 19:00');
    await expect(page.locator('#distance')).toContainText('已过去');
    await expect(page.locator('#post-fields')).toBeHidden();
    await expect(input).toHaveValue(stream);
    await page.selectOption('#target','Asia/Shanghai');
    await expect(page.locator('#day')).toContainText('12 月 15 日');
    await expect(page.locator('#clock')).toHaveText('03:00');
    await page.locator('[data-lang=en]').click();
    await expect(page.locator('#face-title')).toHaveText('Livestream time · Trial');
    await page.locator('#check-source').click();
    await page.locator('#published').fill('2026-07-01');
    await page.selectOption('#target','Europe/London');
    await expect(page.locator('#clock')).toHaveText('20:00');
    await expect(page.locator('#face-title')).toHaveText('Livestream time');
    await page.locator('#clear').click();
    await expect(saved).toContainText('23:03');
    await expect(page.locator('#list .record')).toHaveCount(1);
    expect(calls).toEqual(offline?[]:[status]);
  });
}

test('replacing a matched body with its permalink reads the original and never hides its text',async({page})=>{
  const calls=await open(page,false);
  const x='https://publish.x.com/oembed?url='+encodeURIComponent(permalink)+'&omit_script=1&dnt=true&hide_thread=true';
  await page.route(x,r=>{
    calls.push(r.request().url());
    return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{
      url:permalink,author_url:'https://x.com/thsottiaux',
      html:'<blockquote><p>'+stream+'</p> Tibo <a href="'+permalink+'">December 14, 2026</a></blockquote>',
    }});
  });
  const input=page.locator('#notice');
  await input.fill(stream);
  await expect(page.locator('#linked-title')).toContainText('已匹配');
  await input.fill(permalink);
  await page.clock.fastForward(300);
  await expect(page.locator('#linked-text')).toHaveText(stream);
  await expect(page.locator('#linked-text')).toBeVisible();
  await expect(page.locator('#clock')).toHaveText('19:00');
  await input.fill(stream);
  await expect(page.locator('#linked-title')).toContainText('已匹配');
  await expect(page.locator('#linked-text')).toBeHidden();
  expect(calls).toEqual([status,x]);
});

test('a changed word, missing sentence, or stacked link cannot get the same publication day',async({page})=>{
  const calls=await open(page,false);
  const input=page.locator('#notice');
  await input.fill('  LIVESTREAM at 11am PST.\n Something  fast.  ');
  await expect(page.locator('#clock')).toHaveText('19:00');
  for (const line of [stream.replace('fast','slow'),stream.split('.')[0]+'.',stream.replace('11am','10am')]) {
    await input.fill(line);
    await expect(page.locator('#clock')).toHaveAttribute('datetime','');
    await expect(page.locator('#linked')).toBeHidden();
    await expect(page.locator('#published')).toHaveValue('');
    await expect(page.locator('#window')).toBeHidden();
    await expect(page.locator('#converted')).toContainText('X 链接');
  }
  await input.fill(stream+'\n'+permalink);
  await expect(page.locator('#linked')).toBeHidden();
  await expect(page.locator('#try-post')).toContainText('2026-12-14');
  await expect(page.locator('#published')).toHaveValue('');
  expect(calls).toEqual([status]);
});

test('a verified new post can match locally later, and duplicate wording cannot pick either day',async({page})=>{
  const calls=await open(page,false);
  const text='Livestream at 11am PST. A brand new event.';
  const input=page.locator('#notice');
  const day=page.locator('#published');
  const posts=[postStub('2026-12-15T03:40:00Z'),postStub('2026-12-16T04:30:00Z')];
  for(const post of posts){
    await page.route(post.x,route=>{
      calls.push(route.request().url());
      return route.fulfill({json:post.embed(text),headers:{'Access-Control-Allow-Origin':'*'}});
    });
    await input.fill(post.url);
    await page.clock.fastForward(300);
    await expect(page.locator('#linked-text')).toHaveText(text);
    await input.fill(text);
    if (post===posts[0]) {
      await expect(page.locator('#linked-title')).toContainText('已匹配原帖');
      await expect(day).toHaveValue('2026-12-14');
      await expect(page.locator('#clock')).toHaveText('19:00');
    }
  }
  await expect(page.locator('#linked')).toBeHidden();
  await expect(day).toHaveValue('');
  await expect(page.locator('#clock')).toHaveAttribute('datetime','');
  expect(calls).toEqual([status,...posts.map(post=>post.x)]);
});

test('two matching archive entries invalidate a previously unique local posting day',async({page})=>{
  const calls=await open(page,false);
  const history='https://codex-resets.com/api/v1/resets?limit=100';
  const {older,status:sample}=feedFixture();
  await page.route(history,route=>{
    calls.push(route.request().url());
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{
      meta:sample.meta,data:['2026-12-12T18:30:00Z','2026-12-14T18:26:00Z'].map((when,i)=>({
        ...older,text:stream,id:String(7100+i),announced_at:when,
      })),
    }});
  });
  await page.locator('#notice').fill(stream);
  await expect(page.locator('#published')).toHaveValue('2026-12-14');
  await page.locator('#archive-open').click();
  await expect(page.locator('.archive-row')).toHaveCount(2);
  await page.locator('#archive-close').click();
  await expect(page.locator('#linked')).toBeHidden();
  await expect(page.locator('#published')).toHaveValue('');
  await expect(page.locator('#clock')).toHaveAttribute('datetime','');
  expect(calls).toEqual([status,history]);
});

test('a delayed local lookup cannot revive discarded input or disturb a manual countdown',async({page})=>{
  const calls=await open(page,true);
  await page.evaluate(()=>{
    const digest=crypto.subtle.digest.bind(crypto.subtle);
    const pending = new Promise<void>(resolve=>document.addEventListener('resolve-body',()=>resolve(),{once:true}));
    crypto.subtle.digest=async (method,input)=>{
      const value=await digest(method,input);
      await pending;
      return value;
    };
  });
  const input=page.locator('#notice');
  await input.fill(stream);
  await input.fill('2h 15m');
  await expect(page.locator('#clock')).toHaveText('23:03');
  await page.evaluate(()=>document.dispatchEvent(new Event('resolve-body')));
  await page.clock.fastForward(2000);
  await expect(page.locator('#clock')).toHaveText('23:03');
  await expect(page.locator('#linked')).toBeHidden();
  expect(calls).toEqual([]);
});

test('both languages fit the matched body and date editor across the desktop and narrow layout',async({page})=>{
  const calls=await open(page,false);
  await page.locator('#notice').fill(stream);
  await expect(page.locator('#clock')).toHaveText('19:00');
  await expect(page.locator('#build')).toContainText('preview');
  for(const lang of ['zh','en']){
    await page.locator('[data-lang='+lang+']').click();
    for(const expanded of [false,true]) {
      if (expanded) await page.locator('#check-source').click();
      for(const width of [320,360,390,608,740,741,900,1365]){
        await page.setViewportSize({width,height:712});
        const clipped=await page.evaluate(()=>['html','.brand','.bar','#linked','.panel','#clock','#converted','#check-source','#linked-posted','.feature','#distance']
          .filter(sel=>{const el=document.querySelector<HTMLElement>(sel)!;return el.scrollWidth>el.clientWidth+1;}));
        expect(clipped,lang+' '+expanded+' '+width).toEqual([]);
      }
      if (expanded) await page.locator('#check-source').click();
    }
  }
  expect(calls).toEqual([status]);
});
