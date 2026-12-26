import { expect, it, vi } from 'vitest';
import { Temporal } from '@js-temporal/polyfill';
import { genericPost, longStart, postStub, streamPost } from '../fixtures/public-post';
import { downloadPost } from '../../src/tool/client';
import { canTryPostDay, linkedTime } from '../../src/tool/linked-time';
import { resolveAnnouncement, sourceDate } from '../../src/tool/announcement';
import { communityPost, embedUrl, readEmbed, readFullPost, tiboLink } from '../../src/tool/x-post';

const now = Date.parse('2026-12-19T13:38Z');
const fixture = postStub('2026-12-19T05:41:43.697Z');
const link = tiboLink(fixture.url,now)!;
const {url,embed,full} = fixture;
const valid = embed(genericPost);

it('canonicalizes only a standalone Tibo link and discards every shared parameter',()=>{
  for (const raw of [url,url+'?t=test&s=20',url+'/#fragment',url+'/photo/1',url+'/video/2',
    url.replace('x.com','mobile.twitter.com'),url.replace('https://',''),url.toUpperCase()]) {
    const found=tiboLink('\n'+raw+' ',now);
    expect(found?.url).toBe(url);
    expect(found?.time.toString()).toBe(fixture.instant);
    expect(embedUrl(found!.id)).toBe(fixture.x);
  }
  for (const raw of [url+' more', 'some text '+url, url+'\n'+url, url+'/followers',url+'/../../other',
    url.replace('thsottiaux','someone'),url.replace('x.com','x.com.example.org'),
    url.replace('x.com','example@x.com'),url.replace('https:','http:'),
    url.replace('x.com','x.com:443'),url.replace('x.com','x.coｍ'),url+'%0A',url.replace(fixture.id,'123'),
    postStub('2030-01-01T01:00Z').url, url+'?x='+'a'.repeat(2050)]) {
    expect(tiboLink(raw,now)).toBeNull();
  }
  expect(()=>embedUrl(fixture.id+'?a=1')).toThrow(RangeError);
});

it('reads the oEmbed paragraph as text, preserving line breaks without decoding markup into nodes',()=>{
  const html='Hello &amp; &#39;friends&#x27;!<br><br />&lt;script&gt; &gt; <a href="https://t.co/abc">more</a>';
  const post=readEmbed(embed(html),link)!;
  expect(post.text).toBe("Hello & 'friends'!\n\n<script> > more");
  expect(post.published.toString()).toBe('2026-12-19T05:41:43Z');
  expect(post.partial).toBe(false);
  expect(readEmbed({...valid,url:valid.url.replace('x.com','twitter.com')},link)?.text).toBe(genericPost);
});

it('rejects wrong author, wrong status, day disagreement, invalid markup and embedded resources',()=>{
  for (const data of [{...valid,url:url.replace('thsottiaux','other')},{...valid,author_url:'https://x.com/other'},
    {...valid,author_url:'https://x.com/thsottiaux.fake'}, {...valid,url:url+'0'},
    {...valid,html:valid.html.replace(fixture.day,'December 20, 2026')},
    {...valid,html:valid.html.replace(fixture.id,'123')},embed('<script>bad()</script>'),
    embed('<img src="https://example.invalid/image">'), embed(' '),embed('z'.repeat(65000)),
    {html:'some text'},'error',undefined,null]) {
    expect(readEmbed(data,link)).toBeNull();
  }
  const row = {id:link.id,link:url,text:'Post',type:'regular' as const,deadline:null,announced:link.time};
  expect(communityPost(row,link)?.source).toBe('community');
  expect(communityPost({...row,announced:row.announced.add({seconds:1})},link)).toBeNull();
});

it('accepts the full text only if ID, account, timestamp and visible beginning agree',()=>{
  const short=readEmbed(embed(longStart+'…'),link)!;
  expect(short.partial).toBe(true);
  expect(linkedTime(short)).toBeNull();
  const body=longStart+'If you upgrade before 8pm PT you qualify.';
  const data=full(body);
  const final=readFullPost(data,link,short)!;
  expect(final).toMatchObject({source:'fx',partial:false,text:body});
  expect(linkedTime(final)).toMatchObject({event:'eligibility',deadline:true,zone:'America/Los_Angeles'});
  for(const changes of [{id:'123'},{created_timestamp:0},{created_timestamp:Date.parse(fixture.instant)},
    {author:{screen_name:'other'}},{url:url+'3'},{text:'Different '+body},{text:longStart},{type:'reply'}]) {
    expect(readFullPost({status:{...data.status,...changes}},link,short)).toBeNull();
  }
});

it.each([
 [genericPost,'2026-12-20T00:00:00Z',false],
 [streamPost,'2026-12-18T19:00:00Z',true],
 ['Today and today only. Live stream at 11 am PST.','2026-12-18T19:00:00Z',false],
 ['重置时间是明天下午 4 点 PST。','2026-12-20T00:00:00Z',false],
 ['Reset at 2026-12-22T20:25:00+05:30','2026-12-22T14:55:00Z',false],
 ['Livestream July 1, 2026 at 11am PST','2026-07-01T19:00:00Z',false],
] as const)('resolves the source calendar for %s', (body,expected,trial)=>{
  const data=readEmbed(embed(body),link)!;
  const note=linkedTime(data);
  if(!note || 'error' in note)throw new Error('Unresolved note '+JSON.stringify(note));
  expect(canTryPostDay(data,note)).toBe(trial);
  const date=note.date||sourceDate(note.zone,note.published);
  const result=resolveAnnouncement(note,date,note.zone);
  if('error' in result)throw new Error(result.error);
  expect(result.instant.equals(Temporal.Instant.from(expected))).toBe(true);
});

it('leaves unknown calendar expressions and ambiguous clocks unresolved',()=>{
  for (const body of ['Livestream on Friday at 11am PST','Live on 03/04 at 11am PT','Livestream next week at 4pm PT']){
    const data=readEmbed(embed(body),link)!;
    const note=linkedTime(data);
    if(!note||'error' in note)throw Error('Missing note');
    expect(canTryPostDay(data,note)).toBe(false);
    expect(note.date).toBe('');
  }
  expect(linkedTime(readEmbed(embed('Reset done.'),link)!)).toBeNull();
  expect(linkedTime(readEmbed(embed('Today or tomorrow at 11am PST'),link)!)).toHaveProperty('error');
  expect(linkedTime(readEmbed(embed('At 11am or 2pm PT'),link)!)).toHaveProperty('error');
  expect(linkedTime(readEmbed(embed('Today at about 4pm PT.'),link)!)).toEqual({error:'uncertainBound'});
  expect(linkedTime(readEmbed(embed('From 2am to 4am PT.'),link)!)).toHaveProperty('error');
  expect(linkedTime(readEmbed(embed('Live tomorrow 3–4pm PT.'),link)!)).toEqual({error:'severalTimes'});
  expect(linkedTime(readEmbed(embed('At 11am CST'),link)!)).toMatchObject({zone:''});
  expect(linkedTime(readEmbed(embed('Posted 2026-12-19T05:41:43Z'),link)!)).toBeNull();
  expect(linkedTime(readEmbed(embed('Expected around 2026-12-25T10:30:00Z'),link)!)).toHaveProperty('error');
  expect(linkedTime(readEmbed(embed('Published 2026-12-17T01:00:00Z. Tomorrow at 11am PST.'),link)!)).toHaveProperty('error');
});

it('uses no credentials or referrer and does not fall through on a missing, malformed or denied post',async()=>{
  const request=vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(valid))
    .mockResolvedValueOnce(Response.json({}, {status:403}))
    .mockResolvedValueOnce(Response.json({author_url:'https://x.com/other'}))
    .mockResolvedValueOnce(Response.json({}, {status:429,headers:{'Retry-After':'42'}}));
  vi.stubGlobal('fetch',request);
  vi.spyOn(Date,'now').mockReturnValue(now);
  try {
    const get=()=>downloadPost(link,new AbortController().signal);
    expect((await get()).post?.text).toBe(genericPost);
    expect((await get()).problem).toBe('empty');
    expect((await get()).problem).toBe('mismatch');
    expect((await get()).retry).toBe(now+42_000);
    expect(request).toHaveBeenCalledTimes(4);
    for(const [target,opts] of request.mock.calls) {
      expect(target).toBe(fixture.x);
      expect(opts).toMatchObject({method:'GET',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
      expect(opts?.body).toBeUndefined();
    }
  } finally {vi.unstubAllGlobals();vi.restoreAllMocks();}
});

it('can abort a pending public lookup and avoids a long-post request after cancellation',async()=>{
  const cancel=new AbortController();
  const request=vi.fn<typeof fetch>().mockImplementation(async()=>{
    cancel.abort();
    return Response.json(embed(longStart+'…'));
  });
  vi.stubGlobal('fetch',request);
  try {
    await downloadPost(link,cancel.signal);
    await downloadPost(link,cancel.signal);
    expect(request).toHaveBeenCalledTimes(1);
  }finally{vi.unstubAllGlobals();}
});
