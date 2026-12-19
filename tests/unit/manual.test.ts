import { expect, it } from 'vitest';
import { calculate, type Result } from '../../src/tool/input';

const now = Date.parse('2026-12-19T12:00:00Z');
const paste = (text: string) => calculate({ mode: 'paste', text }, now);
const wall = (date: string, time: string, source: string) => calculate({ mode: 'wall', date, time, source }, now);
function iso(result: Result) {
  if ('error' in result) throw new Error(result.error);
  return result.instant.toString();
}

it.each(['Resets in 2h 15m', '2h15m', '2 小时 15 分钟', '额度将在 2小时 15分钟后重置', '2 小时 15 分钟后重置'])('converts %s from the observation clock', text => {
  const result = paste(text);
  expect(iso(result)).toBe('2026-12-19T14:15:00Z');
  expect(result).toMatchObject({ approximate: true });
});

it('accepts explicit, self-contained time inputs across offsets and calendars', () => {
  for (const raw of ['2026-12-19T14:15Z', '2026-12-19T19:45:00+05:30',
    'Resets at 2026-12-19 14:15 Europe/London', '额度将于 2026-12-19T22:15 Asia/Shanghai 重置']) {
    const result = paste(raw);
    expect(iso(result)).toBe('2026-12-19T14:15:00Z');
    expect(result).toMatchObject({ approximate: false });
  }
  expect(iso(wall('2026-12-20', '01:30', 'Asia/Shanghai'))).toBe('2026-12-19T17:30:00Z');
});

it('returns partial fields without guessing a date or source', () => {
  expect(paste('9 PM')).toMatchObject({fields:{date:'',time:'21:00'}});
  expect(paste('Resets at 2026-12-22 02:25')).toMatchObject({fields:{date:'2026-12-22',time:'02:25'}});
  for (const raw of ['CST', '03/04', '明天', '0m', '1234567890', '2h\n3m', 'x'.repeat(241), '<script>1</script>']) {
    expect(paste(raw)).toHaveProperty('error');
  }
});

it('validates manual wall times and rejects both DST transitions', () => {
  for (const date of ['2026-03-29', '2026-10-25']) {
    expect(wall(date, '01:30', 'Europe/London')).toHaveProperty('error');
  }
  expect(wall('2026-12-19', '14:00', 'CST')).toHaveProperty('error');
  expect(wall('', '14:00', 'UTC')).toHaveProperty('error');
  expect(wall('2026-02-29', '14:00', 'UTC')).toHaveProperty('error');
});

it('supports manual durations without accepting blank, negative or fractional units', () => {
  const duration = (days: string, hours: string, minutes: string) => calculate({ mode:'duration',days,hours,minutes }, now);
  expect(iso(duration('1', '2', '15'))).toBe('2026-12-20T14:15:00Z');
  for (const result of [duration('','',''),duration('','0','-1'),duration('1.5','',''),duration('','24','0'),duration('','','60')]) {
    expect(result).toHaveProperty('error');
  }
});
