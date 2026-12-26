import { Temporal } from '@js-temporal/polyfill';
import { normalizeClock } from '../core/parse';
import { isZone } from '../core/zones';
import { readInstant } from './feed';

// Interpret explicit source-zone words in announcements only. Personal usage
// cards use the strict parser in core and never inherit these suggestions.
const zoneHints: Record<string, string> = {
  PST: '-08:00', PDT: '-07:00', PT: 'America/Los_Angeles',
  'PACIFIC TIME': 'America/Los_Angeles', 'PACIFIC STANDARD TIME': '-08:00',
  'PACIFIC DAYLIGHT TIME': '-07:00', '太平洋时间': 'America/Los_Angeles',
  '太平洋标准时间': '-08:00', '太平洋夏令时': '-07:00',
  UTC: 'UTC', GMT: 'UTC', '北京时间': 'Asia/Shanghai', '中国标准时间': 'Asia/Shanghai',
  ET: 'America/New_York', EDT: '-04:00', 'EASTERN TIME': 'America/New_York',
  JST: 'Asia/Tokyo', KST: 'Asia/Seoul', '日本时间': 'Asia/Tokyo', '纽约时间': 'America/New_York',
  '伦敦时间': 'Europe/London', '洛杉矶时间': 'America/Los_Angeles',
};
const offset = /^[+-](?:[01]\d|2[0-3]):[0-5]\d$/;

export type Announcement = {
  event?: 'stream' | 'event' | 'eligibility';
  day: 'tomorrow' | 'today' | 'yesterday' | 'calendar';
  date: string;
  time: string;
  deadline: boolean;
  zoneHint: string;
  zone: string;
  published: Temporal.Instant | null;
};

export type AnnouncementTime = {
  instant: Temporal.Instant;
  source: Temporal.ZonedDateTime;
};
export type NoteError = 'tooLong' | 'severalTimes' | 'severalZones' | 'badClock' | 'badPublication' |
  'needZone' | 'needDay' | 'needPublication' | 'badLocal' | 'uncertainBound';
export type ParseNote = Announcement | { error: NoteError } | null;

function readClock(text: string) {
  const chinese = /^(上午|下午|早上|晚上|中午)?\s*(\d{1,2})\s*(?:点|时)(?:\s*(半|\d{1,2})分?)?$/.exec(text);
  if (!chinese) return normalizeClock(text);
  const minutes = chinese[3] === '半' ? '30' : (chinese[3] ?? '0').padStart(2, '0');
  const period = !chinese[1] ? '' : /上午|早上/.test(chinese[1]) ? 'am' : 'pm';
  return normalizeClock(`${chinese[2]}:${minutes}${period}`);
}

function suggestedZone(token: string): string {
  const upper = token.toUpperCase();
  if (Object.hasOwn(zoneHints, upper)) return zoneHints[upper]!;
  const numeric = /^(?:UTC|GMT)\s*([+-])(\d{1,2})(?::?(\d\d))?$/.exec(upper);
  if (numeric) {
    const result = numeric[1]! + numeric[2]!.padStart(2, '0') + ':' + (numeric[3] ?? '00');
    return offset.test(result) ? result : '';
  }
  return isZone(token) ? token : '';
}

const months = ['january','february','march','april','may','june','july','august','september','october','november','december'];
function calendarDates(input: string): string {
  const format = (year: string, month: string, day: string) =>
    year + '-' + month.padStart(2,'0') + '-' + day.padStart(2,'0');
  function named(raw: string, name: string, day: string, year: string) {
    const key = name.toLowerCase();
    const index = months.findIndex(month => month === key || month.slice(0,3) === key);
    return index < 0 ? raw : format(year,String(index+1),day);
  }
  return input
    .replace(/(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/g,
      (_, year:string, month:string, day:string) => format(year,month,day) + ' ')
    .replace(/\b([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b/gi, named)
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9})\.?,? (\d{4})\b/gi,
      (raw,day:string,month:string,year:string) => named(raw,month,day,year));
}

export function parseAnnouncement(raw: string, contextKind: 'draft' | 'post' = 'draft'): ParseNote {
  if (raw.length > 2000) return { error: 'tooLong' };
  let text = raw.normalize('NFKC').replace(/\s+/g, ' ').replace(/−/g, '-')
    .replace(/(?<![a-z])([ap])\.m\./gi, '$1m').trim()
    // Keep offset minutes attached to the sign before scanning for clocks.
    .replace(/\b(UTC|GMT)\s*([+-])\s*(?=[+-]?\d|$)(?!\d{1,2}(?::\d\d)?\s*(?:[ap]m|days?|hours?)\b)/gi, '$1$2');
  // A labelled ISO publication timestamp can be pasted with the body. It
  // identifies an instant, not the calendar date of the announced event.
  const stamp = /(?:\b(?:published|posted|announced)(?:\s+at)?|发布于|发布时间)\s*:?\s*(\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?\s*(?:Z|(?:UTC)?[+-]\d\d:\d\d|UTC))(?![\w:+-])/i.exec(text);
  const published = stamp ? readInstant(stamp[1]!.replace(/^(.{10}) /, '$1T').replace(/\s*(UTC|Z)$/i, 'Z')
    .replace(/\s*(?:UTC)?(?=[+-]\d\d:\d\d$)/i,'')) : null;
  if (stamp && !published) return { error: 'badPublication' };
  if (stamp) text = text.replace(stamp[0], '').trim();
  text = calendarDates(text.replace(/https?:\/\/\S+/gi, '').trim());
  const deadline = /\b(?:by|no later than|before)\s+(?:(?:the end of|around|about)\s+)?(?:\d|tomorrow|today|[a-z]{3,9}\s+\d)|最迟|最晚|不晚于|截止|之前|(?:点|时|分|[0-9])前/i.test(text);
  const days = [...text.matchAll(/\b(?:tomorrow|today|yesterday)\b|明天|明日|今天|今日|昨天|昨日|\b\d{4}-\d\d-\d\d\b/gi)];
  const stream = /\b(?:live[\s-]?stream(?:ing)?|stream(?:ing)?|going live|webinar)\b|直播|开播/i.test(text);
  const event = stream || /\b(?:event|keynote|meeting|demo|show|starts?|begins?|conference|presentation)\b|活动|会议|发布会|演示|讲座/i.test(text);
  const context = /\b(?:landing|roll(?:ing)? out|scheduled|expected|announc(?:e|ement)|launch(?:es)?|will reset)\b|公告|预计|发布|上线|落地/i;
  // Preserve the strict personal-card parser for plain dates and resets.
  const compactClock = /^(?:resets? at )?\d{1,2}(?::\d\d)?\s*(?:am|pm)?\s+(?:[a-z]{2,5}|[a-z]+\/[a-z0-9_+/-]+|(?:UTC|GMT)[+-][\d:]+)\.?$/i.test(text) &&
    !/^(?:resets? at )?\d{1,2}(?::\d\d)?\s*[ap]m\.?$/i.test(text);
  // A manually pasted sentence may mention an ordinary event. Keep direct
  // timestamps and bare personal reset lines on the strict input path.
  const prose = !/^(?:resets?\s+(?:at|in)\b|额度|重置|(?:\d{4}-\d\d-\d\d[T ])?\d)/i.test(text) &&
    /(?:\bat\s+\d|\d{1,2}(?::\d\d)?\s*[ap]m\b|\d\d?:\d\d\b|(?:上午|下午|早上|晚上|中午)\s*\d{1,2}\s*[点时])/i.test(text);
  if (contextKind === 'draft' && !published && !compactClock && !deadline && !context.test(text) && !event && !prose &&
    !days.some(match => /tomorrow|today|yesterday|今|明|昨/i.test(match[0]))) return null;
  // The clock scanner skips negative offsets and requires a clock marker.
  // In "4pm-6pm" or "3–4pm" that can hide either endpoint, or both.
  const pairedClocks = /(?<![\w:+.-])\d{1,2}(?::\d\d)?(?:\s*[ap]m|\s*[点时](?:半|\d{1,2}分?)?)?\s*(?:[-–—~至到]|或者?|\b(?:to|or)\b)\s*(?:上午|下午|早上|晚上|中午)?\s*\d{1,2}(?::\d\d|\s*[ap]m\b|\s*[点时])/i;
  if (pairedClocks.test(text)) return { error: 'severalTimes' };
  const clocks = [...text.matchAll(/(?<![\d:+.-])(?:\d{1,2}(?::\d\d)?\s*[ap]m\b|(?:上午|下午|早上|晚上|中午)?\s*\d{1,2}\s*(?:点|时)(?:\s*(?:半|\d{1,2})分?)?|\d{1,2}:\d\d(?![\d:]))/gi)];
  if (!clocks.length) return null;
  // "About our launch" is a topic. Only "about" qualifying a time is
  // evidence that the advertised clock is approximate.
  if (/\b(?:not before|no earlier than|until|after|around|between|roughly|approximately)\b|\babout\s+(?:\d|(?:at|noon|midnight|tomorrow|today|yesterday|the same time|then)\b)|最早|不早于|之后|以后|左右/i.test(text)) {
    return { error:'uncertainBound' };
  }
  if (days.length > 1 || clocks.length > 1) return { error: 'severalTimes' };
  const time = readClock(clocks[0]![0].trim());
  if (!time) return { error: 'badClock' };
  const token = days[0]?.[0] ?? '';
  const day = /tomorrow|明/i.test(token) ? 'tomorrow' : /today|今/i.test(token) ? 'today' :
    /yesterday|昨/i.test(token) ? 'yesterday' : 'calendar';
  // Pass the entire offset token to suggestedZone. A malformed UTC+08:0
  // must leave the zone unselected instead of matching UTC+08 or UTC.
  const matches = [...text.matchAll(/\b(?:UTC|GMT)\b(?:[+-][\w:+-]*(?:[.,]\d+|\s+:\d*)?)?|\b(?:(?:Pacific|Eastern)(?: Standard| Daylight)? Time|PST|PDT|PT|CST|CDT|CT|EST|EDT|ET|MST|MDT|IST|BST|JST|KST|(?:America|Asia|Europe|Australia|Africa|Pacific|Atlantic|Indian|Antarctica|Arctic|Etc)\/[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)?)\b|北京时间|中国标准时间|太平洋(?:标准时间|夏令时|时间)|(?:纽约|伦敦|日本|洛杉矶)时间/gi)];
  if (matches.length > 1) return { error: 'severalZones' };
  const zoneHint = matches[0]?.[0] ?? '';
  return {
    ...(stream ? {event:'stream' as const} : event || (prose && !/\breset|重置/i.test(text)) ? {event:'event' as const} : {}),
    day, time, deadline, zoneHint, zone: suggestedZone(zoneHint), published,
    date: day === 'calendar' ? token : '',
  };
}

export function sourceDate(zone: string, publication: Temporal.Instant | null): string {
  if (!publication || (!isZone(zone) && !offset.test(zone))) return '';
  return publication.toZonedDateTimeISO(zone).toPlainDate().toString();
}

export function resolveAnnouncement(
  note: Announcement, date: string, zone: string,
): AnnouncementTime | { error: NoteError } {
  if (!isZone(zone) && !offset.test(zone)) return { error: 'needZone' };
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) {
    return { error: note.day === 'calendar' ? 'needDay' : 'needPublication' };
  }
  try {
    const calendar = Temporal.PlainDate.from(date).add({ days: note.day === 'tomorrow' ? 1 : note.day === 'yesterday' ? -1 : 0 });
    const source = calendar.toPlainDateTime(note.time)
      .toZonedDateTime(zone, { disambiguation: 'reject' });
    return { instant: source.toInstant(), source };
  } catch (error) {
    if (error instanceof RangeError) return { error: 'badLocal' };
    throw error;
  }
}
