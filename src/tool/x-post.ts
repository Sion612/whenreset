import { Temporal } from '@js-temporal/polyfill';
import { postTimeHint } from './post-time';
import type { PublicNotice } from './feed';

// Only a standalone public permalink for this author qualifies for a request.
// Treat the paste as untrusted. Build every outgoing URL from constants and
// validated decimal digits. Never forward a query, a fragment, or free text.
export interface TiboLink {
  id: string;
  url: string;
  time: Temporal.Instant;
}
export interface LinkedPost {
  text: string;
  published: Temporal.Instant;
  source: 'community' | 'x' | 'fx' | 'index';
  partial: boolean;
}

const site = 'https://x.com/thsottiaux/status/';
export const xEmbed = 'https://publish.x.com/oembed';
export const fxStatus = 'https://api.fxtwitter.com/2/status/';
export function tiboLink(raw: string, now: number): TiboLink | null {
  if (raw.length > 2048) return null;
  const id = /^(?:https:\/\/)?(?:(?:mobile|www)\.)?(?:x|twitter)\.com\/thsottiaux\/status\/([1-9]\d{16,18})(?:\/(?:photo|video)\/[1-4])?\/?(?:[?#][^\s<>]*)?$/i
    .exec(raw.trim())?.[1];
  if (!id) return null;
  const url = site + id;
  const time = postTimeHint(url, now);
  if (!time) return null;
  // Public community records and the fallback API expose whole seconds.
  return {id, url, time: time.round({smallestUnit:'second',roundingMode:'floor'})};
}

export function embedUrl(id: string) {
  if (!/^[1-9]\d{16,18}$/.test(id)) throw RangeError('Invalid post ID');
  return xEmbed + '?url=' + encodeURIComponent(site + id) + '&omit_script=1&dnt=true&hide_thread=true';
}

function record(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : null;
}

function matches(url: unknown, link: TiboLink) {
  if (typeof url !== 'string') return false;
  return /^https:\/\/(?:www\.)?(?:twitter|x)\.com\/thsottiaux\/status\/(\d+)\/?(?:\?[^"\s]*)?$/i.exec(url)?.[1] === link.id;
}

function agrees(time: Temporal.Instant, link: TiboLink) {
  return Math.floor(time.epochMilliseconds / 1000) === link.time.epochMilliseconds / 1000;
}

export function communityPost(item: PublicNotice, link: TiboLink): LinkedPost | null {
  if (!matches(item.link,link) || !agrees(item.announced,link)) return null;
  return {text:item.text, published:item.announced, source:'community',partial:false};
}

const entities: Record<string,string> = {
  amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',hellip:'…',mdash:'—',ndash:'–',rsquo:'’',
  lsquo:'‘',ldquo:'“',rdquo:'”',bull:'•',copy:'©',
};

function decode(text: string) {
  return text.replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, (token, name:string) => {
    if (!name.startsWith('#')) return Object.hasOwn(entities,name) ? entities[name]! : token;
    const code = name[1]?.toLowerCase() === 'x' ? parseInt(name.slice(2),16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '�';
  });
}

// X oEmbed returns HTML, even when omit_script=1. Treat it strictly as
// text. Do not parse it into a live document, render anchors, or load media.
export function readEmbed(raw: unknown, link: TiboLink): LinkedPost | null {
  const data = record(raw);
  if (!data || !matches(data.url,link) || typeof data.author_url !== 'string' ||
      !/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/thsottiaux\/?$/i.test(data.author_url) ||
      typeof data.html !== 'string' || data.html.length > 64_000) return null;
  const html = data.html.trim();
  const paragraph = /^<blockquote\b[^>]*>\s*<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/i.exec(html);
  if (!paragraph) return null;
  const footer = html.slice(paragraph[0].length);
  const stamp = /^[^<>]*<a\s+href=["']([^"']+)["'][^>]*>([^<>]+)<\/a>\s*<\/blockquote>$/i.exec(footer);
  if (!stamp || !matches(stamp[1],link)) return null;
  const utcDay = new Intl.DateTimeFormat('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'})
    .format(link.time.epochMilliseconds);
  if (decode(stamp[2]!).replace(/\s+/g,' ').trim() !== utcDay) return null;
  const plain = paragraph[1]!.replace(/<br\s*\/?>/gi,'\n').replace(/<a\s[^>]*>|<\/a>/gi,'');
  if (/[<>]/.test(plain)) return null;
  const text = decode(plain).trim();
  if (!text || text.length > 32_000) return null;
  // oEmbed clips long posts. Never convert a time extracted from an
  // incomplete sentence. A full-text fallback may complete it later.
  const partial = /(?:…|\.\.\.)\s*(?:https:\/\/t\.co\/[\w-]+)?$/i.test(text) && text.length >= 120;
  return {text, published:link.time, source:'x',partial};
}

// FxEmbed API v2 documents created_timestamp as Unix seconds. Require the
// same author, ID, instant and visible beginning as X's public excerpt.
export function readFullPost(raw: unknown, link: TiboLink, excerpt: LinkedPost): LinkedPost | null {
  const data = record(record(raw)?.status);
  const author = record(data?.author);
  if (!data || !excerpt.partial || data.type !== 'status' || data.id !== link.id ||
      !matches(data.url,link) || typeof author?.screen_name !== 'string' ||
      author.screen_name.toLowerCase() !== 'thsottiaux' ||
      typeof data.created_timestamp !== 'number' || data.created_timestamp * 1000 !== link.time.epochMilliseconds ||
      typeof data.text !== 'string' || data.text.length > 32_000) return null;
  const normalize = (s:string) => s.normalize('NFKC').replace(/\s+/g,' ').trim();
  const text = data.text.trim();
  const prefix = normalize(excerpt.text).split(/https?:\/\/|pic\.twitter\.com\//)[0]!.trim().slice(0,100);
  if (prefix.length < 15 || !normalize(text).startsWith(prefix) || text.length <= excerpt.text.length) return null;
  return {text,published:link.time,source:'fx',partial:false};
}
