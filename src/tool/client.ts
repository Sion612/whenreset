import { readArchive, readFeed, retryTime, type Archive, type Feed } from './feed';
import { embedUrl, fxStatus, readEmbed, readFullPost, type LinkedPost, type TiboLink } from './x-post';

export const tiboHost = 'https://tibo.cc';
export const upstreamHost = 'https://codex-resets.com';
export const access = { origins: [tiboHost + '/*'] };
export type Failure = 'permission' | 'denied' | 'network' | 'timeout' | 'empty' | 'rate' | 'partial';
export type Download = { data: Feed | null; problem: Failure | null; retry: number };

class Unavailable extends Error {
  constructor(readonly problem: Failure, readonly retry = 0) { super(problem); }
}

// All addresses are built here from fixed public endpoints. No user-provided
// URL, clipboard text, search, or query string is passed through to fetch.
function query(extension: boolean, path: '/status' | '/resets?limit=20' | '/resets?limit=100') {
  return requestJson((extension ? tiboHost : upstreamHost) + '/api/v1' + path);
}

async function requestJson(url: string, cancel?: AbortSignal): Promise<unknown> {
  const stop = new AbortController();
  if (cancel?.aborted) throw new Unavailable('network');
  const abort = () => stop.abort();
  cancel?.addEventListener('abort',abort,{once:true});
  const timeout = setTimeout(() => stop.abort(), 8_000);
  try {
    const response = await fetch(url, {
      method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store',
      referrerPolicy: 'no-referrer', redirect: 'error', signal: stop.signal,
      headers: { Accept: 'application/json' },
    });
    if (response.status === 429) {
      throw new Unavailable('rate', retryTime(response.headers.get('Retry-After'), Date.now()));
    }
    if ([401,403,404,410].includes(response.status) && cancel) throw new Unavailable('empty');
    if (!response.ok) throw new Unavailable('network');
    if (!/^application\/json\b/i.test(response.headers.get('Content-Type') ?? '')) throw new Unavailable('empty');
    if (Number(response.headers.get('Content-Length')) > 2_000_000) throw new Unavailable('empty');
    const body = await response.text();
    if (body.length > 2_000_000) throw new Unavailable('empty');
    return JSON.parse(body) as unknown;
  } catch (error) {
    if (error instanceof Unavailable) throw error;
    throw new Unavailable(stop.signal.aborted ? 'timeout' : error instanceof SyntaxError ? 'empty' : 'network');
  } finally {
    clearTimeout(timeout);
    cancel?.removeEventListener('abort',abort);
  }
}

export type PostResult = {post: LinkedPost | null; problem: Failure | 'mismatch' | null; retry: number};

export async function downloadPost(link: TiboLink, signal: AbortSignal): Promise<PostResult> {
  let post: LinkedPost | null = null;
  try {
    post = readEmbed(await requestJson(embedUrl(link.id), signal), link);
    if (!post) return {post:null,problem:'mismatch',retry:0};
    if (post.partial && !signal.aborted) {
      const full = readFullPost(await requestJson(fxStatus + link.id,signal),link,post);
      if (!full) return {post,problem:'mismatch',retry:0};
      post = full;
    }
    return {post,problem:null,retry:0};
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    return {post,problem:error.problem,retry:error.retry};
  }
}

async function checkAccess(extension: boolean, prompt: boolean): Promise<Failure | null> {
  if (!extension) return null;
  try {
    if (prompt) {
      return await chrome.permissions.request(access) ? null : 'denied';
    }
    return await chrome.permissions.contains(access) ? null : 'permission';
  } catch {
    return 'denied';
  }
}

export async function downloadArchive(extension: boolean): Promise<Omit<Download,'data'> & { data: Archive | null }> {
  const blocked = await checkAccess(extension,true);
  if (blocked) return {data:null, problem:blocked, retry:0};
  try {
    const data = readArchive(await query(extension, '/resets?limit=100'));
    return { data, problem: data ? null : 'empty', retry: 0 };
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    return { data:null, problem:error.problem, retry:error.retry };
  }
}

export async function download(extension: boolean, intent: 'open' | 'refresh' = 'refresh'): Promise<Download> {
  const blocked = await checkAccess(extension, intent === 'refresh');
  if (blocked) return {data:null, problem:blocked, retry:0};
  let current: unknown;
  let data: Feed | null = null;
  try {
    current = await query(extension, '/status');
    data = readFeed(current);
    if (!data) return { data: null, problem: 'empty', retry: 0 };
    // The status response already includes the latest recorded event. History
    // is optional and must never slow down the first display.
    if (intent === 'open') return { data, problem: null, retry: 0 };
    const history = await query(extension, '/resets?limit=20');
    const full = readFeed(current, history);
    return { data: full, problem: full?.historyStale ? 'partial' : null, retry: 0 };
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    return { data, problem: data && error.problem !== 'rate' ? 'partial' : error.problem, retry: error.retry };
  }
}
