import { describe, expect, it, vi } from 'vitest';
import { isFresh, matchPublished, readFeed, readInstant, retryTime } from '../../src/tool/feed';
import { download } from '../../src/tool/client';
import { parseAnnouncement, resolveAnnouncement, sourceDate } from '../../src/tool/announcement';
import { calculate } from '../../src/tool/input';
import { currentTime, feedFixture, original, post } from '../fixtures/public-feed';

const now = Date.parse(currentTime);

describe('public record identity, source calendar and cutoff', () => {
  it('uses the source day rather than the paste date or the feed generation date', () => {
    const {status,history} = feedFixture();
    const feed = readFeed(status,history)!;
    const record = matchPublished('  ' + post.replace(' ', '\n') + '  ', feed)!;
    expect(record.id).toBe('12345');
    expect(record).toBe(feed.scheduled);
    expect(matchPublished(original + '?lang=en', feed)).toBe(record);
    expect(matchPublished(post + ' ' + original,feed)).toBe(record);
    expect(matchPublished('A different announcement ' + original,feed)).toBeNull();
    expect(matchPublished(post.replace('4pm', '5pm'), feed)).toBeNull();
    expect(matchPublished('tomorrow by 4pm PST', feed)).toBeNull();
    expect(matchPublished('https://x.com/other/status/12345', feed)).toBeNull();
    expect(matchPublished('https://x.com.example.org/example/status/12345', feed)).toBeNull();
    const parsed = parseAnnouncement(record.text);
    if (!parsed || 'error' in parsed) throw new Error('Expected time phrase');
    const day = sourceDate(parsed.zone, record.announced);
    expect(day).toBe('2026-12-18');
    expect(sourceDate('Asia/Shanghai', record.announced)).toBe('2026-12-19');
    const resolved = resolveAnnouncement(parsed, day, parsed.zone);
    if ('error' in resolved) throw new Error(resolved.error);
    expect(resolved.instant.equals(record.deadline!)).toBe(true);
    expect(resolved.instant.toString()).toBe('2026-12-20T00:00:00Z');
    expect(feed.history[1]!.link).toBe('');
    expect(feed.latest?.type).toBe('banked');
    expect(isFresh(feed,now)).toBe(true);
    expect(isFresh(feed,now+300_000)).toBe(false);
  });

  it('does not assume today even if a pasted personal line supplies a zone', () => {
    expect(calculate({mode:'paste',text:'Resets at tomorrow 9 PM Asia/Tokyo'}, now)).toHaveProperty('error');
    const parsed = parseAnnouncement('Tomorrow by 4pm PST');
    if (!parsed || 'error' in parsed) throw new Error('Expected an unanchored day');
    expect(resolveAnnouncement(parsed, '', parsed.zone)).toEqual({error:'needPublication'});
  });

  it('accepts a current translation only to identify the record, never as a source of times', () => {
    const {status,scheduled} = feedFixture();
    const cn = '更新！重置将在明天下午四点前落地，敬请注意。';
    const data = (stale:boolean) => readFeed({...status,data:{...status.data,scheduled_reset:{
      ...scheduled,translation:{text:cn,language:'zh-CN',stale},
    }}})!;
    expect(matchPublished(cn,data(false))?.text).toBe(scheduled.text);
    expect(matchPublished(cn,data(true))).toBeNull();
  });

  it('does not use the latest, a forecast or a withdrawn notice in place of a missing schedule', () => {
    const { status, scheduled } = feedFixture();
    const none = readFeed({...status,data:{...status.data,scheduled_reset:null},notice_context:{record:scheduled}});
    expect(none?.scheduled).toBeNull();
    const noTime = readFeed({...status,data:{...status.data,scheduled_reset:{...scheduled,scheduled_for:null}}});
    expect(noTime?.scheduled?.deadline).toBeNull();
    expect(readFeed({...status,time_assessment:{timeline_relation:{retires_current_schedule:true}}})?.withdrawn).toBe(true);
    expect(readFeed({...status,data:{...status.data,latest_reset:{...scheduled,announced_at:'2026-12-19T06:00Z'}}})?.withdrawn).toBe(true);
    expect(readFeed({...status,data:{...status.data,latest_reset:{...scheduled,id:'56',reset_type:'banked',announced_at:'2026-12-19T06:00Z'}}})?.withdrawn).toBe(false);
  });

  it('ignores competing, missing, unsafe or non-absolute evidence', () => {
    const {status,scheduled,history} = feedFixture();
    for(const value of [null, {}, {data:null}, {data:[]}, {data:status.data}, {...status, error:{code:'bad'}}]) {
      expect(readFeed(value)).toBeNull();
    }
    for(const value of [null, 'tomorrow', 1771234567,'2026-12-19T14:20','2026-02-30T02:00Z']) {
      expect(readInstant(value)).toBeNull();
    }
    for(const bad of [{...scheduled, announced_at:null}, {...scheduled,scheduled_for:'4 PM'}, {...scheduled,id:12345}]) {
      expect(readFeed({...status,data:{...status.data,scheduled_reset:bad}})).toBeNull();
    }
    const duplicate = readFeed(status,{ ...history,data:[...history.data,{...scheduled,id:'987654'}] })!;
    expect(matchPublished(post,duplicate)).toBeNull();
    expect(matchPublished(original,duplicate)).toBe(duplicate.scheduled);
  });

  it.each([
    ['2026-12-19T13:38:02Z','2026-12-19T13:59:00Z'],
    ['2026-12-19T13:59:00Z','2026-12-19T13:38:02Z'],
    ['2026-12-19T13:38:02Z',null],
    [null,'2026-12-19T13:38:02Z'],
  ])('stops at the earliest explicit cutoff (%s, %s)', (outer, inner) => {
    const feed = readFeed({...feedFixture().status, fresh_until:outer, time_assessment:{fresh_until:inner}})!;
    expect(isFresh(feed,now+1999)).toBe(true);
    expect(isFresh(feed,now+2000)).toBe(false);
    expect(feed.validUntil).toBe(now+2000);
  });

  it.each([
    ['2026-12-19T13:38:01',undefined],
    [undefined,'2026-12-19T13:38:01'],
    ['2026-12-19T13:37Z','invalid'],
    [false,'2026-12-19T13:59Z'],
    ['2026-12-19T13:59Z','2026-02-30T13:59Z'],
  ])('keeps the post but never counts on an invalid cutoff (%s, %s)', (outer,inner) => {
    const feed = readFeed({...feedFixture().status, fresh_until:outer, time_assessment:{fresh_until:inner}})!;
    expect(feed.scheduled?.id).toBe('12345');
    expect(isFresh(feed,now)).toBe(false);
  });

  it('preserves local snapshots when both explicit cutoffs are absent', () => {
    const feed = readFeed({...feedFixture().status, fresh_until:null, time_assessment:{fresh_until:null}})!;
    expect(isFresh(feed,now)).toBe(true);
    expect(feed.expires).toBe(now+300_000);
    expect(feed.validUntil).toBe(Infinity);
  });

  it('respects TIBO staleness, retrieval time and the shorter freshness limit', () => {
    const {status}=feedFixture();
    const data = { ...status, fetched_at:'2026-12-19T13:37:43+00:00',
      time_assessment:{fresh_until:'2026-12-19T13:39:00Z'} };
    expect(isFresh(readFeed(data)!,now)).toBe(true);
    expect(isFresh(readFeed(data)!,now+60_000)).toBe(false);
    expect(isFresh(readFeed({...data,stale:true})!,now)).toBe(false);
    expect(isFresh(readFeed({...data,time_assessment:{state:'needs_review'}})!,now)).toBe(false);
    expect(isFresh(readFeed({...data,fetched_at:'2026-12-19T13:50Z'})!,now)).toBe(false);
  });
});

describe('public requests on open and manual refresh', () => {
  it('opens a portable page with a single status GET and never probes TIBO from file URLs', async () => {
    const {status} = feedFixture();
    const http = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(status));
    vi.stubGlobal('fetch', http);
    try {
      const result = await download(false, 'open');
      expect(result.problem).toBeNull();
      expect(result.data?.history).toEqual([]);
      expect(result.data?.scheduled?.id).toBe('12345');
      expect(result.data?.latest?.type).toBe('banked');
      expect(http).toHaveBeenCalledTimes(1);
      expect(http).toHaveBeenCalledWith('https://codex-resets.com/api/v1/status', expect.objectContaining({
        method:'GET', credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer', redirect:'error',
      }));
    } finally { vi.unstubAllGlobals(); }
  });

  it('checks the grant on open without ever requesting one or falling back to other hosts', async () => {
    const contains = vi.fn().mockResolvedValueOnce(false).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(true);
    const request = vi.fn();
    const http = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(feedFixture().status));
    vi.stubGlobal('chrome', { permissions: { contains, request } });
    vi.stubGlobal('fetch', http);
    try {
      expect((await download(true, 'open')).problem).toBe('permission');
      expect((await download(true, 'open')).problem).toBe('denied');
      expect(http).not.toHaveBeenCalled();
      expect((await download(true, 'open')).problem).toBeNull();
      expect(contains).toHaveBeenCalledWith({origins:['https://tibo.cc/*']});
      expect(request).not.toHaveBeenCalled();
      expect(http.mock.calls.map(([url]) => url)).toEqual(['https://tibo.cc/api/v1/status']);
    } finally { vi.unstubAllGlobals(); }
  });

  it('sends two allowlisted credential-free GETs and accepts JSON only', async () => {
    const { status, history } = feedFixture();
    const http = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(status))
      .mockResolvedValueOnce(Response.json(history)).mockResolvedValueOnce(new Response('<html>'));
    vi.stubGlobal('fetch',http);
    try {
      expect((await download(false)).data?.scheduled?.id).toBe('12345');
      expect(http.mock.calls.map(call=>call[0])).toEqual(['https://codex-resets.com/api/v1/status','https://codex-resets.com/api/v1/resets?limit=20']);
      for (const [,opts] of http.mock.calls) {
        expect(opts).toMatchObject({ method:'GET',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store' });
        expect(opts?.body).toBeUndefined();
      }
      expect((await download(false)).problem).toBe('empty');
      expect(http).toHaveBeenCalledTimes(3);
    } finally {vi.unstubAllGlobals();}
  });

  it('requests only the TIBO host in the extension and sends nothing on denial', async () => {
    const {status,history} = feedFixture();
    const request = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const http = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(status)).mockResolvedValueOnce(Response.json(history));
    vi.stubGlobal('chrome',{permissions:{request}});
    vi.stubGlobal('fetch',http);
    try {
      expect((await download(true)).problem).toBe('denied');
      expect(request).toHaveBeenCalledWith({origins:['https://tibo.cc/*']});
      expect(http).not.toHaveBeenCalled();
      expect((await download(true)).problem).toBeNull();
      expect(http.mock.calls.map(call=>call[0])).toEqual(['https://tibo.cc/api/v1/status','https://tibo.cc/api/v1/resets?limit=20']);
    } finally {vi.unstubAllGlobals();}
  });

  it('does not retry after timeout, empty body or 429 and honors both Retry-After forms', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const http = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('',{status:429,headers:{'Retry-After':'23'}}))
      .mockResolvedValueOnce(Response.json({data:null}))
      .mockImplementationOnce((_,opts) => new Promise((_,reject) => opts!.signal!.addEventListener('abort', () => reject(new Error('timeout')))));
    vi.stubGlobal('fetch',http);
    try {
      expect(await download(false)).toEqual({problem:'rate',data:null,retry:now+23_000});
      expect(retryTime(new Date(now+82_000).toUTCString(),now)).toBe(now+82_000);
      expect(retryTime('invalid',now)).toBe(now+60_000);
      expect((await download(false)).problem).toBe('empty');
      const pending = download(false);
      await vi.advanceTimersByTimeAsync(8100);
      expect((await pending).problem).toBe('timeout');
      await vi.advanceTimersByTimeAsync(100_000);
      expect(http).toHaveBeenCalledTimes(3);
    } finally {vi.unstubAllGlobals();vi.useRealTimers();}
  });
});
