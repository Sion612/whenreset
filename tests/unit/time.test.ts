import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseReset, type Notice } from '../../src/core/parse';
import { formatReset, resolveInstant } from '../../src/core/convert';
import { isZone } from '../../src/core/zones';
import { observeDuration } from '../../src/core/countdown';

const london = 'Europe/London';
function parse(text: string, attributes: Partial<Notice> = {}) {
  return parseReset({ text, dateTimes: [], ...attributes }, Date.now());
}
function convert(text: string, zone = london, attributes?: Partial<Notice>) {
  const parsed = parse(text, attributes);
  if (!parsed || parsed.kind === 'problem' || parsed.kind === 'duration') return null;
  const instant = resolveInstant(parsed);
  return instant && formatReset(instant, zone);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-07-01T23:20:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('reset times at the target date', () => {
  it.each([
    ['03-29T00:30:00Z', '03-29 00:30', '+0'],
    ['03-29T01:30:00Z', '03-29 02:30', '+1'],
    ['10-25T00:30:00Z', '10-25 01:30', '+1'],
    ['10-25T01:30:00Z', '10-25 01:30', '+0'],
    ['07-01T23:30:00Z', '07-02 00:30', '+1'],
  ])('2026-%s in London', (iso, local, offset) => {
    expect(convert('Resets at 2026-' + iso)).toBe(`2026-${local} · Europe/London (UTC${offset})`);
  });
  it.each(['03-29', '10-25'])('rejects London 01:30 on %s', day => {
    const result = parse(`Resets at 2026-${day} 01:30 Europe/London`);
    expect(result?.kind).toBe('regional');
    if (result?.kind === 'regional') expect(resolveInstant(result)).toBeNull();
  });
  it('accepts a repeated clock with an explicit offset', () => {
    expect(convert('Resets at 2026-10-25T01:30+01:00', 'UTC')).toContain('00:30 · UTC');
  });
  it('rolls the date forward in Shanghai', () => {
    expect(convert('额度将于 2026-12-19T20:00Z 重置', 'Asia/Shanghai'))
      .toBe('2026-12-20 04:00 · Asia/Shanghai (UTC+8)');
  });
  it.each([
    ['Asia/Kolkata', '05:30', '+5:30'], ['Asia/Kathmandu', '05:45', '+5:45'],
    ['America/St_Johns', '20:30', '-3:30'],
  ])('keeps fractional hours for %s', (zone, clock, offset) => {
    expect(convert('Resets at 2026-12-19T00:00Z', zone)).toContain(`${clock} · ${zone} (UTC${offset})`);
  });
  it('uses the calendar date at the source, not the host', () => {
    expect(convert('Resets at tomorrow 9 PM Asia/Tokyo', 'UTC')).toContain('2026-07-03 12:00');
    expect(convert('额度将于明天 08:00重置', 'UTC', { zone: 'Asia/Shanghai' })).toContain('2026-07-03 00:00');
  });
  it('rejects tomorrow in an omitted spring hour', () => {
    vi.setSystemTime(new Date('2026-03-28T12:00Z'));
    expect(convert('Resets at tomorrow 01:30 Europe/London')).toBeNull();
  });
  it('converts explicit regional time and a source zone attribute', () => {
    expect(convert('Resets at 2026-07-02 00:30 [Europe/London]', 'UTC')).toContain('07-01 23:30');
    expect(convert('重置时间：2026-07-02T00:30', 'UTC', { zone: london })).toContain('07-01 23:30');
  });
});

describe('reject incomplete or conflicting evidence', () => {
  it.each(['9 PM', 'CST', '03/04', 'tomorrow 9 PM', '2026-02-30T20:00Z', '2026-03-29 01:30',
    '2026-09-10 09:00 CST', '2026-02-29 12:20 UTC', '1751347200', '2026-12-19T20:00Z plus more',
    '2026-12-19T20:00+99:00', '2026-07-01 10:00 A/B', '2026-03-29T01:30:00'])('refuses %s', raw => {
    expect(convert('Resets at ' + raw)).toBeNull();
  });
  it('does not offset an explicitly local time again or scan arbitrary text', () => {
    expect(parse('Resets at 2026-12-01T09:00Z (local time)')).toBeNull();
    expect(parse('额度将于当地时间 15:00 重置')).toBeNull();
    expect(parse('Some text says Resets at 2026-07-01T23:30Z')).toBeNull();
  });
  it('prioritizes a complete associated datetime and compares instants across offsets', () => {
    const attrs = { dateTimes: ['2026-07-01T23:30Z'] };
    expect(convert('Resets at', london, attrs)).toContain('07-02 00:30');
    expect(convert('Resets at 23:30', london, attrs)).toContain('07-02 00:30');
    expect(convert('Resets at 2026-07-01 23:30', london, attrs)).toContain('07-02 00:30');
    expect(parse('Resets at 2026-07-02 23:30', attrs)).toMatchObject({ reason: 'conflict' });
    expect(convert('Resets at 2026-07-02T00:30+01:00', london, attrs)).toContain('07-02 00:30');
    for (const value of ['2026-07-01T23:31Z', '9 PM', '2026-07-01 23:30 Europe/London']) {
      expect(parse('Resets at ' + value, attrs)).toMatchObject({ reason: 'conflict' });
    }
    expect(parse('Resets at 2026-07-01T23:30Z', { dateTimes: ['bogus'] })).toMatchObject({ reason: 'conflict' });
    expect(parse('Resets at', { dateTimes: ['2026-07-01T20:00Z', '2026-08-01T20:00Z'] }))
      .toMatchObject({ reason: 'conflict' });
  });
  it('allows only a minute of structured countdown rounding', () => {
    const attrs = { dateTimes: ['2026-07-01T23:30:00Z'] };
    expect(parse('Resets in 9m', attrs)?.kind).toBe('absolute');
    expect(parse('Resets in 8m', attrs)).toMatchObject({ reason: 'conflict' });
  });
  it('validates identifiers before saving them', () => {
    for (const invalid of ['PST', 'CST', '+08:00', 'Etc/Made_Up', '', null, 3]) expect(isZone(invalid)).toBe(false);
    for (const valid of ['UTC', london, 'Asia/Shanghai']) expect(isZone(valid)).toBe(true);
  });
});

it('anchors English and Chinese durations, tolerates rounding, and never moves a target later', () => {
  const parsed = parse('Resets in 2h 15m');
  expect(parsed).toEqual({ kind: 'duration', ms: 135 * 60000, precision: 60000 });
  expect(parse('额度将在 2小时 15分钟后重置')).toEqual(parsed);
  if (parsed?.kind !== 'duration') throw new Error('Expected a duration');
  const first = observeDuration(undefined, parsed, Date.now());
  vi.advanceTimersByTime(125_000);
  expect(observeDuration(first, parsed, Date.now())).toBe(first);
  const rounded = observeDuration(first, { ...parsed, ms: 132 * 60000 }, Date.now());
  expect(rounded.target).toBe(first.target);
  expect(observeDuration(rounded, parsed, Date.now()).target).toBe(first.target);
  expect(observeDuration(rounded, { ...parsed, ms: 1000 }, Date.now()).target).toBe(Date.now() + 1000);
});
