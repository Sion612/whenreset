import { plainText } from './feed';
import { tiboLink } from './x-post';
import table from './post-dates.json';

// This is a local reverse index, not a search endpoint. Never send a body
// or its digest to the network. A match can identify a publication day only.
export type PostDates = Record<string, string | null>;
export function bodyKey(text: string) {
  if (text.length > 2000) return '';
  const key = plainText(text).toLowerCase();
  return key.length >= 24 && !/https?:\/\/|(?:^|\s)(?:www\.)?(?:x|twitter)\.com\//.test(key) ? key : '';
}

export async function fingerprint(key: string) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest),byte => byte.toString(16).padStart(2,'0')).join('');
}

export async function findBody(key: string, now: number, seen: string[], index: PostDates = table) {
  if (!key || !globalThis.crypto?.subtle) return null;
  const id = index[await fingerprint(key)];
  if (id === null) return null; // duplicate wording in the snapshot
  const unique = new Set(seen);
  if (id) unique.add(id);
  if (unique.size !== 1) return null;
  return tiboLink('https://x.com/thsottiaux/status/' + unique.values().next().value, now);
}
