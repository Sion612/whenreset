import { Temporal } from '@js-temporal/polyfill';
import { resolveInstant, type Moment } from './convert';
import type { Duration } from './countdown';
import { isZone } from './zones';

export interface Notice {
  text: string;
  dateTimes: string[];
  zone?: string;
}
export type Issue = 'date' | 'zone' | 'incomplete' | 'invalid' | 'conflict' | 'ambiguous';
type Problem = { kind: 'problem'; reason: Issue };
export type Parsed = Moment | Duration | Problem;

const problem = (reason: Issue): Problem => ({ kind: 'problem', reason });
const absolute = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d)(?::([0-5]\d)(?:\.\d{1,9})?)?(Z|[+-]\d\d:\d\d)$/i;
const regional = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d(?::[0-5]\d)?)$/;
const zoneSuffix = /(?:\s+([A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+|UTC)|\s*\[([^\]]+)\])$/;
const clock = /^(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?$/i;

export function normalizeClock(raw: string): string | null {
  const match = clock.exec(raw);
  if (!match) return null;
  let hour = Number(match[1]);
  if (match[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (match[3].toLowerCase() === 'pm' ? 12 : 0);
  } else if (!match[2] || hour > 23) return null;
  return `${String(hour).padStart(2, '0')}:${match[2] ?? '00'}`;
}

export function parseDuration(raw: string): Duration | Problem {
  const match = /^(?:(\d{1,3})\s*(?:d(?:ays?)?|天)\s*)?(?:(\d{1,4})\s*(?:h(?:ours?)?|小时)\s*)?(?:(\d{1,5})\s*(?:m(?:in(?:utes?)?)?|分钟|分)\s*)?(?:(\d{1,5})\s*(?:s(?:ec(?:onds?)?)?|秒))?$/i.exec(raw);
  if (!raw || !match) return problem('incomplete');
  const [d = 0, h = 0, m = 0, s = 0] = match.slice(1).map(v => Number(v ?? 0));
  const ms = (((d * 24 + h) * 60 + m) * 60 + s) * 1000;
  const precision = match[4] ? 1000 : match[3] ? 60_000 : match[2] ? 3_600_000 : 86_400_000;
  return { kind: 'duration', ms, precision };
}

function parseMoment(raw: string, source: string | undefined, now: number): Moment | Problem {
  if (absolute.test(raw)) {
    return { kind: 'absolute', instant: Temporal.Instant.from(raw) };
  }
  const suffix = zoneSuffix.exec(raw);
  const embedded = suffix?.[1] ?? suffix?.[2];
  if (source && embedded && source !== embedded) return problem('conflict');
  const zone = embedded ?? source;
  const main = suffix ? raw.slice(0, suffix.index).trim() : raw;
  const tomorrow = /^(?:tomorrow(?:\s+at)?\s+|明天\s*)(.+)$/i.exec(main);
  const parts = regional.exec(main);
  if (tomorrow || parts) {
    if (!isZone(zone)) return problem('zone');
    if (tomorrow) {
      const time = normalizeClock(tomorrow[1]!);
      if (!time) return problem('invalid');
      const date = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(zone)
        .toPlainDate().add({ days: 1 });
      return { kind: 'regional', wall: `${date}T${time}`, zone };
    }
    return { kind: 'regional', wall: `${parts![1]}T${parts![2]}`, zone };
  }
  if (normalizeClock(main)) return problem(zone ? 'date' : 'incomplete');
  if (/\b[A-Z]{2,5}$/.test(main) || /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d$/.test(main)) {
    return problem('zone');
  }
  return problem('incomplete');
}

export function phrase(text: string): { relative: boolean; value: string } | null {
  const line = text.replace(/\s+/g, ' ').trim().replace(/[.。]$/, '');
  const en = /^resets? (at|on|in)\b\s*[:：]?\s*(.*)$/i.exec(line);
  if (en) return { relative: en[1]!.toLowerCase() === 'in', value: en[2]!.trim() };
  const dated = /^resets(?:\s*[:：]\s*|\s+)((?:\d|tomorrow\b).*)$/i.exec(line);
  if (dated) return { relative: false, value: dated[1]!.trim() };
  const remaining = /^(?:额度|用量|限额|配额)?(?:将)?\s*(\d.+?)\s*后重置$/.exec(line);
  if (remaining) return { relative: true, value: remaining[1]!.trim() };
  const zh = /^(?:额度|用量|限额|配额)?(?:将)?[于在]\s*(.*?)\s*(后)?重置$/.exec(line);
  if (zh) return { relative: !!zh[2], value: zh[1]!.trim() };
  const at = /^重置(?:时间)?\s*[:：]\s*(.*)$/.exec(line);
  return at ? { relative: false, value: at[1]!.trim() } : null;
}

// Strictly compare independent complete sources before trusting the structured one.
// All clock and calendar operations are parameterized by the observation time.
export function parseReset(notice: Notice, now: number): Parsed | null {
  const match = phrase(notice.text);
  if (!match || /(?:\blocal time\b|当地时间|本地时间)/i.test(match.value)) return null;
  if (notice.dateTimes.length > 1) return problem('conflict');
  try {
    const raw = notice.dateTimes[0]?.trim();
    const structured = raw ? parseMoment(raw, notice.zone, now) : undefined;
    const body = match.relative ? parseDuration(match.value) : parseMoment(match.value, notice.zone, now);
    if (structured?.kind === 'problem') return problem('conflict');
    if (!structured) return body;
    const instant = resolveInstant(structured);
    if (!instant) return problem('ambiguous');
    if (body.kind === 'duration') {
      return Math.abs(instant.epochMilliseconds - (now + body.ms)) <= body.precision
        ? structured : problem('conflict');
    }
    if (body.kind === 'problem') {
      // Compare every displayed component before using a complete datetime.
      const shown = normalizeClock(match.value);
      const literal = raw?.match(/[T ](\d\d:\d\d)/)?.[1];
      if (!match.value || (shown && shown === literal)) return structured;
      if (!notice.zone && raw && absolute.test(raw) && regional.test(match.value)) {
        const shownWall = match.value.replace(' ', 'T');
        const literalWall = raw.replace(' ', 'T').slice(0, shownWall.length);
        if (literalWall === shownWall) return structured;
      }
      return problem('conflict');
    }
    const other = resolveInstant(body);
    return other?.equals(instant) ? structured : problem('conflict');
  } catch (error) {
    if (error instanceof RangeError) return problem('invalid');
    throw error;
  }
}
