import { describe, expect, it } from 'vitest';
import { readFeed, readInstant, type PublicNotice } from '../../src/tool/feed';
import { resolveSchedule, timeLeft } from '../../src/tool/schedule';
import { feedFixture } from '../fixtures/public-feed';

const post = readFeed(feedFixture().status)!.scheduled!;
function schedule(text: string, overrides: Partial<PublicNotice> = {}) {
  return resolveSchedule({...post, text, ...overrides});
}

describe('automatic public clock', () => {
  it('anchors tomorrow in the source zone even when the reader is already on a different day', () => {
    const result = resolveSchedule(post);
    if ('error' in result) throw new Error(result.error);
    expect(result.kind).toEqual('deadline');
    expect(result.zoneHint).toBe('PST');
    expect(result.instant.toString()).toBe('2026-12-20T00:00:00Z');
    expect(result.source.toPlainDateTime().toString()).toBe('2026-12-19T16:00:00');
  });
  it('uses the rules for the announced day, including Pacific spring DST', () => {
    const result = schedule('Reset tomorrow by 4pm PT.', {
      announced:readInstant('2026-03-08T06:41Z')!, deadline:readInstant('2026-03-08T23:00Z'),
    });
    if ('error' in result) throw new Error(result.error);
    expect(result.source.offset).toBe('-07:00');
    expect(result.source.toPlainDateTime().toString()).toBe('2026-03-08T16:00:00');
  });
  it('preserves the difference between by, at and a reference from the feed alone', () => {
    expect(schedule('Reset tomorrow at 4pm PST.')).toHaveProperty('kind','announced');
    expect(schedule('Reset tomorrow at 4pm UTC − 08:00.')).toHaveProperty('kind','announced');
    expect(schedule('A reset is scheduled.')).toHaveProperty('kind','reference');
    expect(schedule('Resets at 2026-12-20T00:00Z')).toHaveProperty('kind','reference');
    expect(schedule('New window expected 2026-12-20T08:00:00+08:00')).toHaveProperty('kind','reference');
    expect(schedule('New window expected 2026-12-19T16:00-08:00')).toHaveProperty('kind','reference');
    expect(schedule('公告预计明天太平洋标准时间下午4点前重置。')).toHaveProperty('kind','deadline');
  });
  it.each([
    ['tomorrow by 5pm PST', 'conflict'],
    ['tomorrow by 4pm CST', 'needZone'],
    ['tomorrow by 4pm UTC-08:0', 'needZone'],
    ['tomorrow by 4pm or 5pm PST', 'severalTimes'],
    ['tomorrow 4pm-6pm PST', 'severalTimes'],
    ['tomorrow 4-6pm PST', 'severalTimes'],
    ['Reset landing tomorrow around 4pm PST', 'uncertainBound'],
    ['Posted 2026-12-19T10:00Z Reset tomorrow by 4pm PST', 'conflict'],
    ['Resets at 2026-12-21T00:00Z', 'conflict'],
    ['Resets at 2026-12-19 09:00 Europe/London', 'conflict'],
    ['Reset by 4pm PST', 'needDay'],
  ])('blocks ambiguous or inconsistent evidence in %s', (raw, error) => {
    expect(schedule(raw)).toEqual({ error });
  });
  it('requires an actual scheduled instant for automatic mode and refuses a DST gap', () => {
    expect(schedule(post.text, {deadline:null})).toEqual({error:'unconfirmed'});
    expect(schedule('Announced for tomorrow at 01:30 Europe/London', {
      announced: readInstant('2026-03-28T12:20Z')!, deadline:readInstant('2026-03-29T01:30Z'),
    })).toEqual({error:'badLocal'});
  });
  it('counts to an absolute instant without displaying zero early or a negative timer', () => {
    expect(timeLeft(183_845_000,true)).toBe('2 天 03:04:05');
    expect(timeLeft(183_845_000,false)).toBe('2d 03:04:05');
    expect(timeLeft(1500,true)).toBe('00:00:02');
    expect(timeLeft(1,false)).toBe('00:00:01');
    expect(timeLeft(0,false)).toBe('Awaiting confirmation');
    expect(timeLeft(-1000,true)).toContain('待确认');
  });
});
