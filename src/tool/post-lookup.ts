import type { Community, Match } from './community';
import type { downloadPost, PostResult } from './client';
import { communityPost, tiboLink, type LinkedPost, type TiboLink } from './x-post';
import { bodyKey, findBody } from './post-index';
import { city, get, stamp, t, text } from './locale';

export type LinkView = {
  link: TiboLink;
  match: Match | null;
  result: PostResult | null;
};

export function createPostLookup(notify: () => void, download?: typeof downloadPost) {
  let view: LinkView | null = null;
  let lookup: {raw:string} | null = null;
  let task: AbortController | null = null;
  let timer: number | undefined;
  let retry = 0;
  const cache = new Map<string,{post:LinkedPost; expires:number}>();
  const body = get('linked-text');
  const expand = get<HTMLButtonElement>('linked-expand');
  function expansion() {
    const open = body.classList.contains('expanded');
    expand.hidden = !open && body.scrollHeight <= body.clientHeight + 1;
    expand.setAttribute('aria-expanded',String(open));
    text(expand,open ? t('收起原文','Show less') : t('展开全文','Read more'));
  }
  expand.onclick = () => {
    const open = body.classList.toggle('expanded');
    expansion();
    if (!open) get('linked').scrollIntoView({block:'nearest'});
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(expansion).observe(body);

  // The browser has already performed the paste. Only replace a previous
  // standalone link when the newly inserted text is itself a complete link.
  // No clipboard API or document-level listener is needed.
  function replaceLink(input: HTMLTextAreaElement, previous: string) {
    if (!download || !view || lookup || !previous || input.selectionStart !== input.selectionEnd) return;
    const end = input.selectionEnd;
    const start = end - (input.value.length - previous.length);
    if (start < 0 || start >= end || input.value.slice(0,start) + input.value.slice(end) !== previous) return;
    const inserted = input.value.slice(start,end).trim();
    if (tiboLink(inserted,Date.now())) input.value = inserted;
  }

  function clear() {
    window.clearTimeout(timer);
    task?.abort();
    task = null;
    body.classList.remove('expanded');
    view = null;
    lookup = null;
  }

  async function load(entry: LinkView, controller: AbortController) {
    if (!download) return;
    const result = await download(entry.link, controller.signal);
    if (controller.signal.aborted || view !== entry) return;
    entry.result = result;
    retry = result.retry;
    if (result.post && !result.post.partial) {
      if (cache.size >= 20) cache.delete(cache.keys().next().value!);
      cache.set(entry.link.id, {post:result.post,expires:Date.now()+300_000});
    }
    notify();
  }

  // A complete pasted body is compared on-device only. Match against both
  // the packaged dates and full posts already verified in this tab. The
  // object identity prevents late digest results rewriting a newer draft.
  function local(raw: string, now: number, find: Community['match']) {
    const key = bodyKey(raw);
    // Never let a snapshot resolve wording known to have competing dates.
    if (!key || find(raw) !== null) { clear(); return null; }
    if (lookup?.raw === raw) return view;
    clear();
    const pending = {raw};
    lookup = pending;
    const seen: string[] = [];
    for (const [id,entry] of cache) {
      if (entry.expires > now && bodyKey(entry.post.text) === key) seen.push(id);
    }
    void findBody(key,now,seen).then(link => {
      if (!link || pending !== lookup) return;
      const post: LinkedPost = {text:raw,source:'index',published:link.time,partial:false};
      view = {link,match:null,result:{post,problem:null,retry:0}};
      notify();
    });
    return null;
  }

  function read(raw: string, find: Community['match'], pasted: boolean) {
    const now = Date.now();
    const link = download && tiboLink(raw,now);
    if (!link) return local(raw,now,find);
    const record = find(link.url);
    const match = record === 'ambiguous' ? null : record;
    // The same ID can be reached by a body match and then by a permalink.
    // Only the latter has a fetched original that can be shown separately.
    if (!lookup && view?.link.id === link.id && match?.post === view.match?.post &&
        (!pasted || !view.result || match || (!view.result.problem && (cache.get(link.id)?.expires ?? 0) > now))) return view;
    clear();
    const entry: LinkView = {link,match,result:null};
    view = entry;
    if (match) {
      const post = communityPost(match.post,link);
      entry.result = {post, problem:post ? null : 'mismatch', retry:0};
    } else {
      const cached = cache.get(link.id);
      if (cached && cached.expires > now) {
        entry.result = {post:cached.post,problem:null,retry:0};
      } else if (retry > now) {
        entry.result = {post:null,problem:'rate',retry};
      } else {
        const controller = new AbortController();
        task = controller;
        // Coalesce typing and allow a pending startup snapshot to satisfy the
        // lookup before any request to X. Only one active link owns a result.
        timer = window.setTimeout(()=>void load(entry,controller),250);
      }
    }
    return entry;
  }

  function paint(zone:string) {
    const box = get('linked');
    box.hidden = !view;
    if (!view) {
      text(get('linked-text'),'');
      get('linked-original').removeAttribute('href');
      return;
    }
    const {link,result} = view;
    const post = result?.post;
    const matched = post?.source === 'index';
    const anchor = get<HTMLAnchorElement>('linked-original');
    anchor.href = link.url;
    const source = matched ? t('已匹配原帖','Text matched') :
      post?.source === 'community' ? t('已收录','Indexed') :
      post?.source === 'fx' ? 'X · FxEmbed' : 'X';
    const title = !result ? t('正在读取 X 原帖…','Reading the X post…') :
      post ? '@thsottiaux · ' + source : t('未能读取原帖','Post unavailable');
    text(get('linked-title'),title);
    const published = post?.published ?? link.time;
    const shown = get<HTMLTimeElement>('linked-posted');
    shown.hidden = !result || (!post && result.problem === 'mismatch');
    shown.dateTime = shown.hidden ? '' : published.toString();
    const local = published.toZonedDateTimeISO(zone);
    const label = post ? t('发帖时间','Posted') : t('编号推算','ID estimate');
    text(shown,shown.hidden ? '' : label + ' · ' + city(zone) + ' · ' + stamp(local));
    text(body,matched ? '' : post?.text ?? '');
    body.hidden = !post || matched;
    expansion();
    const message = get('linked-message');
    const reason = result?.problem;
    const issue = post?.partial ? t('只读到原帖节选，暂不换算文中时间。','Only an excerpt is available. Showing the posting time.') :
      reason === 'mismatch' ? t('作者、编号或日期无法核对，已停止换算。','Cannot verify the author, ID or date. Conversion stopped.') :
      reason === 'rate' ? t('X 请求受限，请稍后重新粘贴。','Rate limited. Paste again later.') :
      reason === 'timeout' ? t('读取超时，可手动粘贴原文和链接。','Timed out. Paste the original text with its link.') :
      reason ? t('公开原文不可用。可将正文和链接一起粘贴。','No public text available. Paste the original text with its link.') : '';
    message.hidden = !issue;
    message.classList.toggle('error',!!issue);
    text(message,issue);
  }

  return {read,paint,clear,replaceLink};
}
