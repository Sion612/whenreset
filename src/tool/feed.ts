import { Temporal } from '@js-temporal/polyfill';

export interface PublicNotice {
  id: string;
  text: string;
  announced: Temporal.Instant;
  deadline: Temporal.Instant | null;
  link: string;
  translation?: string;
  type: 'regular' | 'banked' | 'other';
}
export interface Archive {
  entries: PublicNotice[];
  updated: Temporal.Instant;
  stale: boolean;
  skipped: number;
}
export interface Feed {
  scheduled: PublicNotice | null;
  latest: PublicNotice | null;
  history: PublicNotice[];
  updated: Temporal.Instant;
  expires: number;
  validUntil: number;
  withdrawn: boolean;
  stale: boolean;
  historyStale: boolean;
  historyUpdated: Temporal.Instant | null;
}

type Json = Record<string, unknown>;
function object(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Json : null;
}

// Only explicit instants are valid in a feed. Never use generated_at,
// fetched_at, the system clock or a watch expiry as a publication time.
export function readInstant(value: unknown): Temporal.Instant | null {
  if (typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)$/i.test(value)) return null;
  try {
    return Temporal.Instant.from(value);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

function postLink(value: unknown, id: string): string {
  if (typeof value !== 'string') return '';
  const found = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/[a-z0-9_]{1,20}\/status\/(\d{1,24})\/?$/i.exec(value);
  return found?.[1] === id ? value : '';
}

function readPost(value: unknown, scheduled: boolean): PublicNotice | null {
  const data = object(value);
  const announced = readInstant(data?.announced_at);
  // Historical posts can be long reports. Keep those readable independently
  // of the shorter time parser's input limit. The entire response is bounded.
  const textLimit = scheduled ? 2000 : 32_000;
  if (!data || !announced || typeof data.id !== 'string' || !/^[\w-]{1,90}$/.test(data.id) ||
    typeof data.text !== 'string' || !data.text.trim() || data.text.length > textLimit) return null;
  if (scheduled && data.status && data.status !== 'scheduled') return null;
  const deadline = scheduled ? readInstant(data.scheduled_for) : null;
  if (scheduled && data.scheduled_for != null && !deadline) return null;
  const type = data.reset_type;
  const translation = object(data.translation);
  const cn = translation?.language === 'zh-CN' && translation.stale !== true &&
    typeof translation.text === 'string' && translation.text.length <= textLimit ? translation.text : '';
  return {
    id: data.id, announced, deadline, text: data.text.trim(), link: postLink(object(data.source)?.url, data.id),
    ...(cn ? {translation:cn} : {}),
    type: type === 'regular' || type === 'banked' ? type : 'other',
  };
}

function updateTime(payload: Json) {
  return readInstant(payload.fetched_at) ?? readInstant(payload.last_successful_update) ??
    readInstant(object(payload.meta)?.generated_at);
}

export function readArchive(payload: unknown, limit: 20 | 100 = 100): Archive | null {
  const root = object(payload);
  const updated = root && updateTime(root);
  if (!root || !updated || root.error || !Array.isArray(root.data)) return null;
  const entries: PublicNotice[] = [];
  for (const item of root.data.slice(0, limit)) {
    const record = readPost(item, false);
    if (record && !entries.some(row => row.id === record.id)) entries.push(record);
  }
  if (root.data.length && !entries.length) return null;
  return {entries, updated, stale:root.stale === true, skipped: Math.min(limit,root.data.length) - entries.length};
}

export function superseded(scheduled: PublicNotice | null, items: (PublicNotice | null)[]) {
  return !!(scheduled && items.some(item => item && (item.id === scheduled.id ||
    (item.type === scheduled.type && item.type !== 'other' &&
      Temporal.Instant.compare(item.announced, scheduled.announced) > 0))));
}

// A missing cutoff allows a timestamped snapshot. An explicit but invalid
// cutoff cannot authorize any countdown, even when another source is fresh.
function sourceExpiry(value: unknown): number {
  if (value == null) return Infinity;
  return readInstant(value)?.epochMilliseconds ?? -Infinity;
}

export function readFeed(payload: unknown, records?: unknown): Feed | null {
  const root = object(payload);
  const data = object(root?.data);
  if (!root || !data || !('scheduled_reset' in data) || root.error) return null;
  const updated = updateTime(root);
  if (!updated) return null;
  const scheduled = readPost(data.scheduled_reset, true);
  if (data.scheduled_reset != null && !scheduled) return null;
  const latest = readPost(data.latest_reset, false);
  const assessment = object(root.time_assessment);
  const timeline = object(assessment?.timeline_relation);
  const archive = readArchive(records, 20);
  const history = archive?.entries ?? [];
  const historyUpdated = archive?.updated ?? null;
  const withdrawn = timeline?.retires_current_schedule === true || assessment?.state === 'newer_record' ||
    superseded(scheduled, [latest,...history]);
  const validUntil = Math.min(sourceExpiry(root.fresh_until), sourceExpiry(assessment?.fresh_until));
  const expires = Math.min(updated.epochMilliseconds + 300_000, validUntil);
  const stale = root.stale === true || assessment?.stale === true ||
    ['stale', 'needs_review'].includes(String(assessment?.state)) ||
    !!(scheduled?.deadline && Temporal.Instant.compare(scheduled.deadline, scheduled.announced) < 0);
  return {
    scheduled, latest, history, updated, expires, validUntil, withdrawn, stale, historyUpdated,
    historyStale: !archive || archive.stale,
  };
}

export function isFresh(feed: Feed, now: number) {
  return !feed.stale && feed.updated.epochMilliseconds <= now + 60_000 && feed.expires > now;
}

// Compare locally. Only normalize whitespace, case and trailing t.co links.
// A time fragment or a similar sentence never identifies a specific post.
export function plainText(value: string) {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim()
    .replace(/(?:\s+https:\/\/t\.co\/[\w-]+)+$/i, '').trim();
}

export function identifyPublication(value: string, feed: Feed | null, archive?: Archive | null): PublicNotice | 'ambiguous' | null {
  if (value.length > 2200) return null;
  const text = plainText(value).toLowerCase();
  const link = /(?:^|\s)https:\/\/(?:www\.)?(?:x|twitter)\.com\/([a-z0-9_]{1,20})\/status\/(\d{1,24})\/?(?:\?[^\s]*)?$/i.exec(text);
  const body = link ? plainText(text.slice(0,link.index)) : text;
  const matches = new Map<string, PublicNotice>();
  const current = feed?.withdrawn ? null : feed?.scheduled;
  for (const record of [current, feed?.latest, ...feed?.history ?? [], ...archive?.entries ?? []]) {
    if (!record) continue;
    const linkMatches = link && record.id === link[2] && record.link.toLowerCase().includes('/' + link[1] + '/status/');
    const bodyMatches = body.length >= 12 && [record.text,record.translation].some(
      line => line && plainText(line).toLowerCase() === body);
    if (link ? linkMatches && (!body || bodyMatches) : bodyMatches) {
      const prior = matches.get(record.id);
      if (prior && !prior.announced.equals(record.announced)) return 'ambiguous';
      if (!prior) matches.set(record.id, record);
    }
  }
  return matches.size > 1 ? 'ambiguous' : matches.values().next().value ?? null;
}

export function matchPublished(value: string, feed: Feed | null, archive?: Archive | null): PublicNotice | null {
  const result = identifyPublication(value,feed,archive);
  return result === 'ambiguous' ? null : result;
}

export function retryTime(header: string | null, now: number): number {
  if (header && /^\d{1,8}$/.test(header.trim())) return now + Number(header) * 1000;
  const date = Date.parse(header ?? '');
  return Number.isFinite(date) && date > now ? date : now + 60_000;
}
