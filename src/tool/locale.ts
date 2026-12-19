import type { Temporal } from '@js-temporal/polyfill';
import { utcOffset } from '../core/convert';
import type { NoteError } from './announcement';
import type { InputIssue } from './input';
import { staticLabels } from '../ui/language';

export let zh = navigator.language.toLowerCase().startsWith('zh');
export const t = (cn: string, en: string) => zh ? cn : en;
export const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const field = (id: string) => get<HTMLInputElement>(id);
export const select = (id: string) => get<HTMLSelectElement>(id);
export function text(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

const labels = staticLabels();

export function localize(chinese: boolean) {
  zh = chinese;
  labels(zh);
  document.title = t('WhenReset · 重置时间', 'WhenReset · Reset time');
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
    button.setAttribute('aria-pressed', String((button.dataset.lang === 'zh') === zh));
  }
  get<HTMLTextAreaElement>('notice').placeholder = t('粘贴重置提示、公告原文或完整时间', 'Paste a reset notice, announcement or timestamp');
}

export function explain(key: NoteError | InputIssue | 'conflict' | 'noMatch' | 'noClock') {
  const labels: Record<typeof key, [string,string]> = {
    positive: ['请输入大于零的剩余时间。', 'Enter a remaining time greater than zero.'],
    wall: ['请补充日期和钟点。', 'Enter a date and time.'],
    invalidEntry: ['请粘贴一条提示或输入剩余时间。', 'Paste a notice or enter a duration.'],
    duration: ['请输入整数天数、0–23 小时和 0–59 分钟。', 'Use whole days, 0–23 hours and 0–59 minutes.'],
    dateAndZone: ['只有钟点，需补充日期和原时区。', 'A clock time needs a date and source time zone.'],
    badTime: ['请检查日期、钟点和 UTC 偏移。', 'Check the date, clock and UTC offset.'],
    unresolved: ['无法确定时间。请保留一条带日期、钟点和时区的提示。', 'Use one date, time and time zone, or a duration.'],
    tooLong: ['请只保留一条公告，最多 2000 字符。', 'Keep one announcement of at most 2,000 characters.'],
    severalTimes: ['有多个日期或钟点，请只保留一个目标时间。', 'Multiple dates or times found. Keep one target time.'],
    severalZones: ['有多个时区，请只保留与钟点对应的时区。', 'Keep only the time zone for this clock time.'],
    badClock: ['请检查小时和分钟。', 'Check the hours and minutes.'],
    uncertainBound: ['原文只给出了大致范围或最早时间，无法确定截止时间。', 'A range or earliest time cannot establish a deadline.'],
    badPublication: ['原帖时间无效，请核对。', 'Check the original publication timestamp.'],
    needZone: ['请选择原文使用的时区。', 'Choose the source time zone.'],
    needDay: ['请补充原文中的目标日期。', 'Add the target date in the source zone.'],
    needPublication: ['请填写原文发布日，才能确定相对日期。', 'Enter the posting date to resolve the relative day.'],
    badLocal: ['日期无效或当地钟点因夏令时不存在或重复。请核对实际偏移。', 'Invalid date or a skipped or repeated local time. Check the UTC offset.'],
    conflict: ['原文换算与公开截止时间冲突，请核对原帖。', 'The result conflicts with the listed deadline. Check the original post.'],
    noMatch: ['可粘贴原帖链接或填写发布日。', 'Include the original X link or enter its posting date.'],
    noClock: ['这条原帖未给出可换算的钟点。', 'The post has no single clock time to convert.'],
  };
  return t(...labels[key]);
}

const cities: Record<string, [string, string]> = {
  'Asia/Shanghai': ['北京', 'Beijing'], 'Europe/London': ['伦敦', 'London'],
  'America/New_York': ['纽约', 'New York'], 'America/Los_Angeles': ['洛杉矶', 'Los Angeles'],
  'Asia/Tokyo': ['东京', 'Tokyo'], 'Asia/Taipei': ['台北', 'Taipei'],
  'Asia/Singapore': ['新加坡', 'Singapore'], 'Asia/Hong_Kong': ['香港', 'Hong Kong'],
  'Asia/Manila': ['马尼拉', 'Manila'], 'Asia/Seoul': ['首尔','Seoul'],
};
export function city(zone: string) {
  const known = cities[zone];
  return known ? t(...known) : zone.split('/').pop()!.replaceAll('_', ' ');
}
export function zoneLabel(zone: string) {
  return cities[zone] && zh ? city(zone) + ' · ' + zone : zone;
}

export function hm(z: Temporal.ZonedDateTime) {
  return z.toPlainTime().toString({ smallestUnit: 'minute' });
}
export function stamp(z: Temporal.ZonedDateTime) {
  return `${z.toPlainDate()} ${hm(z)} ${utcOffset(z.offset)}`;
}
export function localDay(z: Temporal.ZonedDateTime) {
  return zh ? `${z.year} 年 ${z.month} 月 ${z.day} 日` :
    z.toPlainDate().toLocaleString('en-GB', {day:'numeric', month:'short', year:'numeric'});
}
