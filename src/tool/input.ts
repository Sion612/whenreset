import { Temporal } from '@js-temporal/polyfill';
import { resolveInstant } from '../core/convert';
import { normalizeClock, parseDuration, parseReset, phrase } from '../core/parse';
import { isZone } from '../core/zones';

export type Entry =
  | { mode: 'paste'; text: string }
  | { mode: 'duration'; days: string; hours: string; minutes: string }
  | { mode: 'wall'; date: string; time: string; source: string };

export interface Reset {
  instant: Temporal.Instant;
  approximate: boolean;
}
export type InputIssue = 'positive' | 'wall' | 'invalidEntry' | 'duration' | 'needZone' |
  'badLocal' | 'dateAndZone' | 'badTime' | 'unresolved';
export type Result = Reset | { error: InputIssue; fields?: { date: string; time: string } };

function duration(ms: number, now: number): Result {
  if (ms <= 0) return { error: 'positive' };
  return { instant: Temporal.Instant.fromEpochMilliseconds(now + ms), approximate: true };
}

function wallTime(wall: string, zone: string): Result {
  if (!isZone(zone)) return { error: 'needZone' };
  const instant = resolveInstant({ kind: 'regional', wall, zone });
  return instant ? { instant, approximate: false } :
    { error: 'badLocal' };
}

// Manual input never supplies an implicit date or source zone. Partial clocks
// are returned as form fields for the user to complete, never as instants.
export function calculate(entry: Entry, now: number): Result {
  if (entry.mode === 'wall') {
    if (!/^\d{4}-\d\d-\d\d$/.test(entry.date) || !/^\d\d:\d\d$/.test(entry.time)) {
      return { error: 'wall' };
    }
    return wallTime(entry.date + 'T' + entry.time, entry.source);
  }
  if (entry.mode === 'duration') {
    const values = [entry.days, entry.hours, entry.minutes];
    if (values.some(v => !/^\d{0,4}$/.test(v)) || +entry.days > 999 || +entry.hours >= 24 || +entry.minutes >= 60) {
      return { error: 'duration' };
    }
    return duration(((+entry.days * 24 + +entry.hours) * 60 + +entry.minutes) * 60_000, now);
  }
  const input = entry.text.trim().replace(/[\u00a0\u202f]/g, ' ');
  if (!input || input.length > 240 || /[\r\n]/.test(input)) return { error: 'invalidEntry' };
  const direct = parseDuration(input);
  if (direct.kind === 'duration') return duration(direct.ms, now);
  const text = phrase(input) ? input : 'Resets at ' + input;
  // Pasted relative dates need the original posting date. Only the separate
  // announcement editor may resolve them from an explicit reference.
  if (/\b(?:tomorrow|today)\b|明天|明日|今天|今日/i.test(input)) return { error: 'unresolved' };
  const parsed = parseReset({ text, dateTimes: [] }, now);
  if (parsed?.kind === 'duration') return duration(parsed.ms, now);
  if (parsed?.kind === 'absolute') return { instant: parsed.instant, approximate: false };
  if (parsed?.kind === 'regional') return wallTime(parsed.wall, parsed.zone);
  const value = phrase(text)?.value ?? '';
  const local = /^(?:(\d{4}-\d\d-\d\d)[T ])?(\d{1,2}(?::\d\d)?(?:\s*[AP]M)?)$/i.exec(value);
  const time = local && normalizeClock(local[2]!);
  if (time) {
    return {
      error: local[1] ? 'needZone' : 'dateAndZone',
      fields: { date: local[1] ?? '', time },
    };
  }
  if (parsed?.reason === 'invalid') return { error: 'badTime' };
  return { error: 'unresolved' };
}
