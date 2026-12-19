import { Temporal } from '@js-temporal/polyfill';

// https://docs.x.com/fundamentals/x-ids and the archived Twitter Snowflake
// IdWorker describe the 2010 epoch and the 5+5+12 bits below the timestamp.
// A permalink can supply a time hint. It cannot authenticate the post,
// identify its author or establish which day an event took place.
export function postTimeHint(raw: string, now: number): Temporal.Instant | null {
  if (raw.length > 2200) return null;
  const links = raw.match(/https?:\/\/[^\s]+/ig);
  if (links?.length !== 1) return null;
  const link = links[0]!;
  const offset = raw.indexOf(link);
  if (offset && !/\s/.test(raw[offset - 1]!)) return null;
  if (raw.slice(offset + link.length).trim() && raw.slice(0, offset).trim()) return null;
  const match = /^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:[a-z0-9_]{1,20}\/status|i\/web\/status)\/([1-9]\d{16,18})\/?(?:[?#][^\s]*)?$/i.exec(link);
  if (!match) return null;
  const ms = Number((BigInt(match[1]!) >> 22n) + 1288834974657n);
  if (ms > now + 60_000) return null;
  return Temporal.Instant.fromEpochMilliseconds(ms);
}

// Use an offset only for a time-of-day reference. No device date, event
// date or regional DST assumption enters this calculation.
export function utcClock(time: string, zone: string) {
  const fixed = /^([+-])(\d\d):(\d\d)$/.exec(zone);
  if (!fixed || !/^\d\d:\d\d$/.test(time)) return null;
  const offset = (fixed[1] === '-' ? -1 : 1) * (Number(fixed[2])*60 + Number(fixed[3]));
  const minutes = Number(time.slice(0,2))*60 + Number(time.slice(-2)) - offset;
  const day = Math.floor(minutes / 1440);
  const clock = (minutes + 1440) % 1440;
  const hh = String(Math.floor(clock / 60)).padStart(2, '0');
  const mm = String(clock % 60).padStart(2, '0');
  return {time: hh + ':' + mm, day};
}
