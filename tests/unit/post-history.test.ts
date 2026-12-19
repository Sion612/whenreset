import { expect, it, vi } from 'vitest';
import { parseAnnouncement, resolveAnnouncement, sourceDate } from '../../src/tool/announcement';
import { postTimeHint, utcClock } from '../../src/tool/post-time';
import { downloadArchive } from '../../src/tool/client';
import { matchPublished, readArchive, readFeed } from '../../src/tool/feed';
import { currentTime, feedFixture } from '../fixtures/public-feed';

const now = Date.parse(currentTime);
const published = '2026-12-19T06:15:03.123Z';
const example = 'https://x.com/example/status/' + ((BigInt(Date.parse(published))-1288834974657n)<<22n | 45n);
const stream = 'Livestream at 11am PST. Something fast.';

it.each([
  stream,
  'Live stream at 11 a.m. PST! A quick demo.',
  'Livestream — 11:00 PST',
  '太平洋标准时间上午11点直播。',
])('recognizes a standalone stream without inventing an event date in %s', raw => {
  const note = parseAnnouncement(raw);
  if (!note || 'error' in note) throw Error('Missing event');
  expect(note).toMatchObject({event:'stream',day:'calendar',date:'',zone:'-08:00',time:'11:00',published:null,deadline:false});
  expect(resolveAnnouncement(note,'',note.zone)).toEqual({error:'needDay'});
  for (const [date,hour] of [['2026-12-18',19],['2026-07-01',20]] as const) {
    const result=resolveAnnouncement(note,date,note.zone);
    if ('error' in result) throw Error(result.error);
    expect(result.instant.toZonedDateTimeISO('Europe/London').hour).toEqual(hour);
  }
});

it('keeps speech about events separate from single personal timestamps', () => {
  expect(parseAnnouncement('Join us at 11am PST. See you there!')).toMatchObject({time:'11:00',zone:'-08:00'});
  expect(parseAnnouncement('Livestream Dec 18, 2026 at 11am PST.')).toMatchObject({date:'2026-12-18'});
  expect(parseAnnouncement('Streaming at 11am CST')).toMatchObject({time:'11:00',zone:''});
  expect(parseAnnouncement('Livestream at 11am PST or 4pm EST')).toEqual({error:'severalTimes'});
  expect(parseAnnouncement('Livestream at 11am PST and PT')).toEqual({error:'severalZones'});
  expect(parseAnnouncement('2026-12-19T12:00Z')).toBeNull();
  expect(parseAnnouncement('Resets in 1h 5m')).toBeNull();
  expect(parseAnnouncement('Resets at 11 AM')).toBeNull();
  expect(parseAnnouncement('Livestream canceled')).toBeNull();
});

it('subtracts yesterday on the posting calendar, including across the year boundary', () => {
  const note = parseAnnouncement('The meetup was yesterday at 11am PST.');
  if (!note || 'error' in note) throw Error('Missing day');
  const result = resolveAnnouncement(note,'2026-01-01',note.zone);
  if ('error' in result) throw Error(result.error);
  expect(result.instant.toString()).toBe('2025-12-31T19:00:00Z');
});

it('shows an offset-based UTC reference without guessing a day in a named region', () => {
  expect(utcClock('11:00','-08:00')).toEqual({time:'19:00', day:0});
  expect(utcClock('01:15','+05:45')).toEqual({time:'19:30', day:-1});
  expect(utcClock('22:45','-08:00')).toEqual({time:'06:45', day:1});
  expect(utcClock('11:00','America/Los_Angeles')).toBeNull();
});

it('decodes only a plausible, standalone X permalink locally, preserving integer precision', () => {
  expect(postTimeHint(example,now)?.toString()).toBe(published);
  expect(postTimeHint(stream+'\n'+example+'?s=20',now)?.toString()).toBe(published);
  expect(postTimeHint(example.replace('x.com','twitter.com'),now)?.toString()).toBe(published);
  expect(sourceDate('-08:00',postTimeHint(example,now))).toBe('2026-12-18');
  for (const raw of [example.split('/').at(-1)!,example+' '+example,'example'+example,
    example.replace('x.com','x.com.example.org'),example.replace('x.com','user@x.com'),
    'https://x.com/example/status/12345','https://x.com/example/status/8999999999999999999',
    example+'/photo/1','https://x.com/example/status/undefined']) {
    expect(postTimeHint(raw,now)).toBeNull();
  }
  expect(postTimeHint(example,Date.parse('2024-01-01'))).toBeNull();
});

it('accepts long historical posts and safely caps the lookup without weakening the parser', () => {
  const {older,status}=feedFixture();
  const body='Long historical message. '.repeat(100);
  const rows=Array.from({length:110},(_,i)=>({...older,id:String(7000+i),text:i===89 ? body : 'Unique public announcement '+i}));
  const data={data:rows,meta:status.meta};
  const archive=readArchive(data)!;
  expect(archive.entries).toHaveLength(100);
  expect(archive.entries[89]!.text).toEqual(body.trim());
  expect(parseAnnouncement(body)).toEqual({error:'tooLong'});
  expect(readFeed(status,data)!.history).toHaveLength(20);
  expect(matchPublished(rows[86]!.text, null, archive)?.id).toEqual('7086');
  expect(matchPublished('Unique public announcement',null,archive)).toBeNull();
  expect(readArchive({...data,data:[{},older,older]})?.skipped).toBe(2);
  expect(readArchive({...data,data:[null]})).toBeNull();
  expect(readArchive({...data,data:[]} )?.entries).toEqual([]);
  expect(readArchive({...data,data:[{...older,text:'X'.repeat(33_000)}]})).toBeNull();
});

it('sends one fixed, credential-free history request only after an explicit action', async () => {
  const {history}=feedFixture();
  const http=vi.fn<typeof fetch>().mockImplementation(async()=>Response.json(history));
  const request=vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  vi.stubGlobal('chrome',{permissions:{request}});
  vi.stubGlobal('fetch',http);
  try {
    expect((await downloadArchive(true)).problem).toBe('denied');
    expect(http).not.toHaveBeenCalled();
    expect((await downloadArchive(true)).data?.entries).toHaveLength(2);
    expect((await downloadArchive(false)).data?.entries).toHaveLength(2);
    expect(http.mock.calls.map(call=>call[0])).toEqual([
      'https://tibo.cc/api/v1/resets?limit=100',
      'https://codex-resets.com/api/v1/resets?limit=100',
    ]);
    for(const [,options] of http.mock.calls) {
      expect(options).toMatchObject({method:'GET',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
      expect(options?.body).toBeUndefined();
    }
  } finally {vi.unstubAllGlobals();}
});
