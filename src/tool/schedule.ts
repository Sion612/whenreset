import type { Temporal } from '@js-temporal/polyfill';
import { parseAnnouncement, resolveAnnouncement, sourceDate, type NoteError } from './announcement';
import { readInstant, type PublicNotice } from './feed';

export type Schedule = {
  instant: Temporal.Instant;
  source: Temporal.ZonedDateTime;
  zoneHint: string;
  kind: 'deadline' | 'announced' | 'reference';
} | { error: NoteError | 'conflict' | 'unconfirmed' };

// An automatic clock requires a scheduled instant. An explicit time in the
// original post is an independent check, never a substitute for a missing
// schedule, a prediction or a recorded event.
export function resolveSchedule(post: PublicNotice): Schedule {
  const instant = post.deadline;
  if (!instant) return { error: 'unconfirmed' };
  const absolute = post.text.match(/\b\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)\b/gi) ?? [];
  const note = parseAnnouncement(post.text, 'post');
  if (note && 'error' in note) return note;
  if (note?.published && !note.published.equals(post.announced)) return { error: 'conflict' };
  const publication = note?.published;
  const stamps = absolute.map(readInstant).filter(value => !publication || !value?.equals(publication));
  if (stamps.length > 1) return { error: 'severalTimes' };
  if (stamps.length && !stamps[0]?.equals(instant)) return { error: 'conflict' };
  if (!note || stamps.length) {
    // A time supplied only by the API is a reference. UTC here is a display
    // convention, never a guess about the author's actual location.
    return { instant, source: instant.toZonedDateTimeISO('UTC'), zoneHint: 'UTC', kind: 'reference' };
  }
  const date = note.day === 'calendar' ? note.date : sourceDate(note.zone, post.announced);
  const stated = resolveAnnouncement(note, date, note.zone);
  if ('error' in stated) return stated;
  if (!stated.instant.equals(instant)) return { error: 'conflict' };
  return { ...stated, zoneHint: note.zoneHint, kind: note.deadline ? 'deadline' : 'announced' };
}

export function timeLeft(ms: number, chinese: boolean) {
  if (ms <= 0) return chinese ? '时间已到，待确认' : 'Awaiting confirmation';
  const total = Math.ceil(ms / 1000);
  const days = Math.floor(total / 86_400);
  const clock = [Math.floor(total / 3600) % 24, Math.floor(total / 60) % 60, total % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
  return (days ? days + (chinese ? ' 天 ' : 'd ') : '') + clock;
}
