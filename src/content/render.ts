import { Temporal } from '@js-temporal/polyfill';
import { formatReset, resolveInstant } from '../core/convert';
import { describeDistance } from '../core/distance';
import type { Countdown } from '../core/countdown';
import type { Issue, Parsed } from '../core/parse';

const messages: Record<Issue | 'pending', [string, string]> = {
  date: ['Date missing', '缺少日期'],
  zone: ['Time zone missing or unclear', '时区缺失或不明确'],
  incomplete: ['Date or time zone missing', '日期或时区信息不足'],
  invalid: ['Invalid time', '时间无效'],
  conflict: ['Conflicting times', '时间信息冲突'],
  ambiguous: ['Invalid or ambiguous local time', '当地时间无效或有歧义'],
  pending: ['Awaiting confirmation', '待页面确认'],
};

export interface Display {
  parsed: Parsed;
  countdown: Countdown | undefined;
  label: HTMLSpanElement;
  chinese: boolean;
  repaintAt: number;
}

export function createLabel(): HTMLSpanElement {
  const label = document.createElement('span');
  label.dataset.whenreset = '';
  label.dir = 'ltr';
  return label;
}

export function paint(row: Display, target: string, now: number): void {
  const { label, parsed, countdown, chinese } = row;
  const language = chinese ? 1 : 0;
  let value: string;
  let at: number | undefined;
  let status: 'exact' | 'estimate' | 'pending' | 'issue';
  if (parsed.kind === 'problem') {
    value = messages[parsed.reason][language];
    status = 'issue';
  } else if (parsed.kind === 'duration') {
    if (!countdown || countdown.target <= now) {
      value = messages.pending[language];
      status = 'pending';
    } else {
      const instant = Temporal.Instant.fromEpochMilliseconds(countdown.target);
      at = countdown.target;
      value = (chinese ? '约 ' : '≈ ') + formatReset(instant, target);
      status = 'estimate';
    }
  } else {
    const instant = resolveInstant(parsed);
    at = instant?.epochMilliseconds;
    value = instant ? formatReset(instant, target) : messages.ambiguous[language];
    status = instant ? 'exact' : 'issue';
  }
  if (at === undefined) {
    if (label.childElementCount || label.textContent !== value) label.textContent = value;
  } else {
    // Keep the exact clock stable when just the relative part changes.
    let clock = label.querySelector<HTMLSpanElement>(':scope > [data-wr-time]');
    let delta = label.querySelector<HTMLSpanElement>(':scope > [data-wr-distance]');
    if (!clock || !delta) {
      clock = document.createElement('span');
      clock.dataset.wrTime = '';
      delta = document.createElement('span');
      delta.dataset.wrDistance = '';
      label.replaceChildren(clock, ' ', delta);
    }
    if (clock.textContent !== value) clock.textContent = value;
    const relative = describeDistance(at - now, chinese);
    if (delta.textContent !== relative) delta.textContent = relative;
  }
  if (status !== label.dataset.status) label.dataset.status = status;
  // Exact resets can fall between minute ticks just like estimated ones.
  row.repaintAt = at === undefined ? Infinity :
    Math.min(now + 60_000 - now % 60_000, at > now ? at : Infinity);
}
