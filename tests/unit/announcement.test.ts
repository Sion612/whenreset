import { expect, it } from 'vitest';
import { Temporal } from '@js-temporal/polyfill';
import { parseAnnouncement, resolveAnnouncement, sourceDate } from '../../src/tool/announcement';

function read(text: string) {
  const parsed = parseAnnouncement(text);
  if (!parsed || 'error' in parsed) throw new Error('Missing announcement');
  return parsed;
}

it.each([
  'Update. Reset landing tomorrow by 4pm PST. Enjoy v2.3!',
  'By tomorrow at 4:00 PM PST, the reset will be live.',
  'Reset expected by 4 p.m. PST tomorrow.',
  '公告：预计在明天下午4点前重置（太平洋标准时间）。',
  'Heads up! Reset landing\ntomorrow by 16:00 UTC-08:00.',
  'Tomorrow by 4p.m. PST',
])('extracts an upper bound from a single pasted announcement', text => {
  const note = read(text);
  expect(note).toMatchObject({ deadline:true, day:'tomorrow', time:'16:00', zone:'-08:00' });
  const result = resolveAnnouncement(note, '2026-12-19', note.zone);
  if ('error' in result) throw new Error(result.error);
  expect(result.instant.toString()).toBe('2026-12-21T00:00:00Z');
  expect(result.instant.toZonedDateTimeISO('Europe/London').hour).toBe(0);
  expect(result.instant.toZonedDateTimeISO('Asia/Shanghai').hour).toBe(8);
});

it('uses the date in the original zone and supports correction and regional DST', () => {
  expect(sourceDate('-08:00', Temporal.Instant.from('2026-12-20T03:00Z'))).toBe('2026-12-19');
  expect(sourceDate('-08:00', null)).toBe('');
  const note = read('A reset is expected tomorrow at 4pm PST.');
  expect(note.deadline).toBe(false);
  const fixed = resolveAnnouncement(note, '2026-07-01', note.zone);
  const regional = resolveAnnouncement(note, '2026-07-01', 'America/Los_Angeles');
  if ('error' in fixed || 'error' in regional) throw new Error('Unexpected dates');
  expect(fixed.instant.toString()).toBe('2026-07-03T00:00:00Z');
  expect(regional.instant.toString()).toBe('2026-07-02T23:00:00Z');
  expect(resolveAnnouncement(read('tomorrow by 1:30am PT'), '2026-10-31', 'America/Los_Angeles')).toHaveProperty('error');
});

it('declines ambiguous dates and competing evidence and preserves the personal parser', () => {
  expect(parseAnnouncement('Resets in 2h 15m')).toBeNull();
  expect(read('Resets at tomorrow 9 PM Asia/Tokyo')).toMatchObject({ zone:'Asia/Tokyo', published:null });
  expect(read('Tomorrow by 4pm CST').zone).toBe('');
  expect(read('Tomorrow by 4pm').zone).toBe('');
  expect(read('Reset by 9pm PST').date).toBe('');
  expect(parseAnnouncement('Tomorrow at 4pm or 6pm PST')).toHaveProperty('error');
  expect(parseAnnouncement('Today or tomorrow by 4pm PST')).toHaveProperty('error');
  expect(parseAnnouncement('Tomorrow by 4pm PST or UTC')).toHaveProperty('error');
  expect(parseAnnouncement('Tomorrow by 25pm PST')).toHaveProperty('error');
});

it.each([
  ['Published 2026-12-19T05:41:43Z\nTomorrow by 4pm PST', '2026-12-18','2026-12-20T00:00:00Z'],
  ['Posted 2026-12-19 13:41:43 UTC+08:00. Tomorrow by 4pm PST', '2026-12-18','2026-12-20T00:00:00Z'],
  ['发布时间：2026-12-19 05:41 UTC，明天下午4点前重置，太平洋标准时间。', '2026-12-18','2026-12-20T00:00:00Z'],
  ['Posted at 2026-07-01T07:30:00-04:00 · reset tomorrow at 4pm PT', '2026-07-01','2026-07-02T23:00:00Z'],
  ['发布于 2026-12-19T22:00Z。预计明天上午9点半重置，日本时间。', '2026-12-20','2026-12-21T00:30:00Z'],
  ['Published 2026-12-19T23:30Z. Expected today at 17:00 UTC+05:45','2026-12-20','2026-12-20T11:15:00Z'],
  ['Posted 2026-12-19T23:30Z. Tomorrow at 9:30am Australia/Adelaide','2026-12-20','2026-12-20T23:00:00Z'],
])('uses a labelled publication instant in the explicit source zone', (raw,date,iso) => {
  const note = read(raw);
  expect(sourceDate(note.zone, note.published)).toBe(date);
  const result = resolveAnnouncement(note, date, note.zone);
  if ('error' in result) throw new Error(result.error);
  expect(result.instant.toString()).toBe(iso);
});

it.each([
  'Tomorrow 4pm-6pm PST',
  'Tomorrow from 16:00-17:00 PT',
  'Tomorrow 3–4pm PST',
  'Tomorrow 3 to 4 p.m. PT',
  'Tomorrow at 3 or 4pm PT',
  '明天下午3到4点，北京时间',
  '明天北京时间下午4点半-6点',
  '明天北京时间下午3或4点',
])('does not choose one of several possible times in %s', text => {
  expect(parseAnnouncement(text)).toEqual({error:'severalTimes'});
});

it('keeps a single clock with a negative offset distinct from a range', () => {
  expect(read('Posted 2026-12-18T14:00-08:00. Tomorrow at 16:00 UTC-08:00'))
    .toMatchObject({day:'tomorrow', time:'16:00', zone:'-08:00'});
  expect(parseAnnouncement('2026-12-18 14:00-08:00')).toBeNull();
});

it.each([
  ['Tomorrow 4pm UTC + 8.', '+08:00'],
  ['Tomorrow 4pm (GMT − 03:30).', '-03:30'],
  ['Tomorrow 4pm utc + 0545, thanks!', '+05:45'],
  ['明天下午4点，UTC＋８。', '+08:00'],
  ['Tomorrow 4pm UTC - see you there!', 'UTC'],
  ['Tomorrow 4pm UTC - 3 days left.', 'UTC'],
  ['Tomorrow UTC - 4pm.', 'UTC'],
  ['Tomorrow 4pm Etc/GMT+8.', 'Etc/GMT+8'],
  ['Tomorrow 4pm GMT.', 'UTC'],
  ['4pm UTC + 08:00', '+08:00'],
])('reads a complete source zone without counting its minutes as a clock in %s', (text, zone) => {
  expect(read(text)).toMatchObject({time:'16:00', zone});
});

it.each(['UTC+08:0', 'GMT−7:', 'UTC + 25', 'UTC+08:90', 'UTC+08:001', 'GMT+5.5', 'UTC+', 'UTC+08000', 'UTC+8 :30'])(
  'asks for the source zone instead of reading a prefix of %s', token => {
    const note = read('Tomorrow 4pm ' + token);
    expect(note.zone).toBe('');
    expect(resolveAnnouncement(note, '2026-12-18', note.zone)).toEqual({error:'needZone'});
  },
);

it('distinguishes additional clocks and zones from numeric offsets', () => {
  expect(parseAnnouncement('Tomorrow 4pm UTC - 6pm')).toEqual({error:'severalTimes'});
  expect(parseAnnouncement('Tomorrow 4pm UTC + 8 or PT')).toEqual({error:'severalZones'});
});

it('rejects an invalid explicit publication timestamp instead of using the device date', () => {
  expect(parseAnnouncement('Posted 2026-02-30T00:00Z. Tomorrow by 4pm PST.')).toMatchObject({error:'badPublication'});
  expect(parseAnnouncement('Posted 2026-02-25T00:00. Tomorrow by 4pm PST.')).toHaveProperty('error');
});

it('keeps an explicit source clock even when the target date is missing', () => {
  expect(read('4pm PST')).toMatchObject({day:'calendar',date:'',zone:'-08:00',time:'16:00'});
  expect(read('9 PM CST')).toMatchObject({date:'',zone:''});
  expect(read('9:00 Europe/London')).toMatchObject({date:'',zone:'Europe/London'});
  expect(parseAnnouncement('9 PM')).toBeNull();
  expect(parseAnnouncement('Resets at 9 PM')).toBeNull();
  expect(parseAnnouncement('Resets at 2026-12-19 14:15 Europe/London')).toBeNull();
});

it('does not interpret an attribution or a lower bound as a latest time', () => {
  expect(read('Announcement by the team. Reset tomorrow at 4pm PT.').deadline).toBe(false);
  for (const text of ['Not before tomorrow at 4pm PST','Reset after 4pm PT tomorrow','明天下午4点以后重置，北京时间']) {
    expect(parseAnnouncement(text)).toHaveProperty('error');
  }
});

it('parses fully spelled calendar dates without inventing an omitted year', () => {
  expect(read('Reset expected by December 19, 2026 at 4pm PST')).toMatchObject({date:'2026-12-19',deadline:true});
  expect(read('Reset due by 19 Dec 2026, 16:00 PT')).toMatchObject({date:'2026-12-19',zone:'America/Los_Angeles'});
  expect(read('公告：预计在北京时间2026年12月20日上午8点前重置。')).toMatchObject({date:'2026-12-20',time:'08:00',zone:'Asia/Shanghai'});
  expect(read('Reset expected by December 19 at 4pm PST')).toMatchObject({date:''});
});
