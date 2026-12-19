import { download, downloadArchive, downloadPost, type Failure, tiboHost, upstreamHost } from './client';
import { identifyPublication, isFresh, plainText, superseded, type Archive, type Feed, type PublicNotice } from './feed';
import { createArchive, recordType } from './archive';
import { renderArchived, renderLatest } from './latest';
import { resolveSchedule, type Schedule } from './schedule';
import { get, hm, stamp, t, text, zh } from './locale';

export type Match = { post: PublicNotice; current: boolean };
export interface Community {
  downloadPost: typeof downloadPost;
  match(input: string): Match | 'ambiguous' | null;
  canCount(post: PublicNotice, now: number): boolean;
  loaded(): boolean;
  readonly inspecting: boolean;
  start(): void;
  paint(zone: string, now: number, primary: boolean, show: boolean): {
    delay: number;
    view: ReturnType<typeof renderLatest> | null;
  };
}

function link(title: string, url: string) {
  const anchor = document.createElement('a');
  anchor.textContent = title;
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.referrerPolicy = 'no-referrer';
  return anchor;
}

function issue(key: Failure) {
  const copy: Record<Failure, [string, string]> = {
    permission: ['', ''],
    denied: ['未授权 TIBO 访问，仍可手动换算。', 'TIBO access was not granted. Manual conversion is available.'],
    network: ['暂时连不上公告源。', 'The source is unavailable.'],
    timeout: ['读取超时，已停止请求。', 'The request timed out.'],
    empty: ['未读到有效数据。', 'The source returned no usable data.'],
    partial: ['历史记录暂不可用或已过期。', 'History is unavailable or out of date.'],
    rate: ['请求过于频繁，请稍后刷新。', 'Rate limit reached. Try again later.'],
  };
  return t(...copy[key]);
}

function recordRow(record: PublicNotice, zone: string, scheduled: boolean) {
  const row = document.createElement('div');
  row.className = 'event';
  const heading = document.createElement('div');
  const title = document.createElement('strong');
  const kind = recordType(record);
  title.textContent = scheduled ? t('预告 · ', 'Notice · ') + kind : kind;
  heading.append(title);
  if (record.link) heading.append(link(t('查看原帖 ↗', 'Original post ↗'), record.link));
  const time = document.createElement('p');
  time.textContent = (scheduled ? t('发布 ', 'Posted ') : t('记录 ', 'Recorded ')) +
    stamp(record.announced.toZonedDateTimeISO(zone));
  row.append(heading, time);
  if (scheduled) {
    const when = document.createElement('p');
    when.textContent = record.deadline ? t('参考截止 ', 'Reference deadline ') +
      stamp(record.deadline.toZonedDateTimeISO(zone)) : t('来源未给出截止时间', 'No deadline in the feed');
    row.append(when);
  }
  const content = document.createElement('p');
  content.textContent = plainText(record.text);
  row.append(content);
  if (zh && record.translation) {
    const translation = document.createElement('p');
    translation.textContent = '社区译文 · ' + plainText(record.translation);
    row.append(translation);
  }
  return row;
}

export function createCommunity(extension: boolean, notify: (updated: boolean) => void): Community {
  const refresh = get<HTMLButtonElement>('fetch');
  const section = get<HTMLDetailsElement>('community');
  const status = get('feed-message');
  const action = get('fetch-label');
  const main = get('current-news');
  const history = get('history-list');
  const note = get('fetch-info');
  const notice = get<HTMLTextAreaElement>('notice');
  let data: Feed | null = null;
  let problem: Failure | null = null;
  let lastFailed = false;
  let loading = false;
  let retry = 0;
  let lastKeys = '';
  let started = false;
  let schedule: Schedule | null = null;
  let inspecting: PublicNotice | 'latest' | null = null;
  let archive: Archive | null = null;
  let archiveError: Failure | null = null;
  let loadingArchive = false;
  const archiveOpen = get<HTMLButtonElement>('archive-open');
  const peek = get<HTMLButtonElement>('peek-latest');
  const resume = get<HTMLButtonElement>('resume');
  function inspect(record: typeof inspecting) {
    inspecting = record;
    notify(false);
    if (record) {
      resume.focus({preventScroll:true});
      get('face-title').scrollIntoView({block:'nearest'});
    } else if (notice.value) notice.focus({preventScroll:true});
    else archiveOpen.focus({preventScroll:true});
  }
  peek.onclick = () => inspect('latest');
  resume.onclick = () => inspect(null);
  const paintArchive = createArchive(() => { void fetchHistory(); }, inspect);
  refresh.hidden = false;
  note.hidden = false;

  function checkArchive() {
    if (!data || !archive || archive.stale || archive.updated.epochMilliseconds < data.updated.epochMilliseconds) return;
    if (superseded(data.scheduled, archive.entries)) {
      data.withdrawn = true;
      schedule = null;
    }
  }

  async function fetchHistory() {
    if (loading || loadingArchive || retry > Date.now()) return;
    loadingArchive = true;
    archiveError = null;
    const request = downloadArchive(extension);
    notify(false);
    const result = await request;
    loadingArchive = false;
    archiveError = result.problem;
    retry = result.retry;
    if (result.data) {
      archive = result.data;
      checkArchive();
    }
    notify(!!result.data);
    // History can be the first action that grants the optional host. Finish
    // the one deferred startup lookup without issuing another permission prompt.
    if (extension && result.data && (problem === 'permission' || problem === 'denied')) {
      await load('open');
    }
  }

  function active(now: number) {
    if (!data || !isFresh(data, now) || data.withdrawn || lastFailed) return null;
    if (data.scheduled?.deadline && data.scheduled.deadline.epochMilliseconds <= now) return null;
    return data.scheduled;
  }
  async function load(intent: 'open' | 'refresh') {
    if (loading || loadingArchive || retry > Date.now()) return;
    loading = true;
    problem = null;
    const request = download(extension, intent);
    notify(false);
    const result = await request;
    loading = false;
    problem = result.problem;
    retry = result.retry;
    lastFailed = !result.data;
    // Keep a failed download visibly stale. A successful empty schedule must clear the old one.
    if (result.data) {
      if (result.data.historyStale && !result.data.history.length && data?.history.length) {
        result.data.history = data.history;
        result.data.historyUpdated = data.historyUpdated;
      }
      data = result.data;
      checkArchive();
    }
    lastKeys = '';
    // Only a fresh response may establish a local countdown. Neither a
    // withdrawal nor a failed refresh can leave a previous clock running.
    const current = active(Date.now());
    schedule = current ? resolveSchedule(current) : null;
    if (intent === 'refresh' && data && (!current || problem)) section.open = true;
    notify(true);
  }
  refresh.onclick = () => { void load('refresh'); };

  return {
    downloadPost,
    get inspecting() { return !!inspecting; },
    start() {
      if (started) return;
      started = true;
      void load('open');
    },
    loaded: () => !!data || !!archive,
    match(value) {
      const post = identifyPublication(value, data, archive);
      if (post === 'ambiguous') return post;
      return post && { post, current: data?.scheduled === post && !data.withdrawn };
    },
    canCount(post, now) {
      const current = active(now);
      return !!current && current.id === post.id && current.text === post.text &&
        current.announced.equals(post.announced) &&
        (current.deadline?.toString() ?? '') === (post.deadline?.toString() ?? '');
    },
    paint(zone, now, primary, show) {
      const originalView = show;
      const historical = inspecting && inspecting !== 'latest' ? inspecting : null;
      show = show || !!inspecting;
      get('latest').classList.toggle('archived',!!historical);
      get('manual-news').hidden = show;
      peek.hidden = !data && !loading;
      const current = schedule && !('error' in schedule) && schedule.instant.epochMilliseconds > now &&
        data && data.validUntil > now ? schedule.instant.toZonedDateTimeISO(zone) : null;
      const labelTime = current ? ' · ' + current.toPlainDate().toString().slice(5) + ' ' + hm(current) : '';
      text(peek, t('← 最新公告', '← Latest post') + labelTime);
      resume.hidden = !inspecting;
      text(resume, originalView ? t('← 返回最新公告','← Back to latest post') : t('← 返回试算','← Return to calculator'));
      const place = get(show ? 'latest-action' : 'manual-news');
      if (archiveOpen.parentElement !== place) {
        if (show) place.prepend(archiveOpen);
        else place.append(archiveOpen);
      }
      refresh.hidden = !!historical;
      const stale = data && (!isFresh(data, now) || lastFailed);
      const cool = retry > now;
      const dock = get(show ? 'latest-action' : primary ? 'quick' : 'refresh-slot');
      get('latest').hidden = !show;
      get('quick').hidden = show || !primary;
      if (refresh.parentElement !== dock) dock.append(refresh);
      const permission = problem === 'permission' || problem === 'denied';
      const label = loading ? t('正在读取…', 'Loading…') :
        permission ? t('允许访问 TIBO', 'Allow TIBO') :
        show ? t('刷新公告', 'Refresh') :
        primary && notice.value.trim() && !data ? t('用 Tibo 核对发布日', 'Check posting date with Tibo') :
        data ? t('刷新 Tibo 公告', 'Refresh Tibo') : t('获取 Tibo 公告', 'Get Tibo post');
      text(action, label);
      refresh.disabled = loading || loadingArchive || cool;
      const connection = extension ?
        t('授权后，打开换算器会自动读取 TIBO。', 'After approval, the calculator checks TIBO on open.') :
        t('打开时自动读取 Codex Resets。', 'Checks Codex Resets on open.');
      refresh.title = connection;
      text(note, connection + t(' 单贴 Tibo 链接时向 X 查原文，截断长帖只用编号向 FxEmbed 补全。',
        ' A Tibo link alone checks X. Clipped posts use the public ID to retrieve full text from FxEmbed.'));
      const alert = problem ? issue(problem) : '';
      const next = cool ? t(' 还需等待 ', ' Wait ') + Math.ceil((retry - now) / 1000) + t(' 秒。',' s.') : '';
      paintArchive(archive, zone, loadingArchive, cool || loading,
        ((archiveError ? issue(archiveError) : '') + next).trim());
      archiveOpen.disabled = !archive && (loading || loadingArchive || cool);
      const old = stale ? t(' 历史缓存，待刷新。', ' Cached data. Refresh to check.') : '';
      const message = (alert + next + old).trim();
      text(status, message);
      status.hidden = show || !message || !get('linked').hidden;
      section.hidden = !data;
      get('return-latest').hidden = show || !!notice.value.trim() || !data?.scheduled;
      get('history-hint').hidden = !!data?.historyUpdated;
      const verified = data && now < data.validUntil ? schedule : null;
      const snapshot = !!(stale && verified && !('error' in verified));
      const view = historical ? renderArchived(historical,zone) : show ? renderLatest({
        data, schedule: verified, loading, permission, snapshot, stale: !!stale, alert: snapshot ? '' : message,
      }, zone, now) : null;
      let delay = cool ? Math.min(1000, retry - now) : Infinity;
      if (!data) return {delay, view};
      if (now < data.validUntil) delay = Math.min(delay, data.validUntil - now);
      if (!stale) delay = Math.min(delay, data.expires - now);
      const passed = !!(data.scheduled?.deadline && now >= data.scheduled.deadline.epochMilliseconds);
      if (!passed && data.scheduled?.deadline) delay = Math.min(delay, data.scheduled.deadline.epochMilliseconds - now);
      const key = [zone, zh, stale, data.withdrawn, passed].join('/');
      if (lastKeys === key) return {delay, view};
      lastKeys = key;
      const title = data.withdrawn ? t('原预告已归档', 'Previous notice archived') :
        !data.scheduled ? t('暂无待执行公告', 'No current notice') :
        stale ? t('上次记录', 'Last snapshot') : passed ? t('截止时间已过，待确认', 'Deadline passed, awaiting confirmation') :
        t('已收录预告', 'Notice available');
      text(get('feed-title'), 'Tibo · ' + title);
      text(get('updated'), t('数据时间 ', 'Data as of ') + stamp(data.updated.toZonedDateTimeISO(zone)));
      main.replaceChildren();
      if (data.scheduled && !data.withdrawn) main.append(recordRow(data.scheduled, zone, true));
      if (data.latest) main.append(recordRow(data.latest, zone, false));
      const entries = data.history.filter(row => row.id !== data!.latest?.id);
      get('history').hidden = !entries.length;
      text(get('history-title'), t('更早的公开记录', 'Earlier public records') + ' (' + entries.length + ')');
      history.replaceChildren(...entries.map(row => recordRow(row, zone, false)));
      text(get('history-date'), data.historyUpdated ?
        t('历史数据时间 ', 'History as of ') + stamp(data.historyUpdated.toZonedDateTimeISO(zone)) : '');
      get('credits').replaceChildren(link('TIBO', tiboHost + '/'), ' · ', link('Codex Resets', upstreamHost + '/'),
        ' · ' + t('公开记录可能延迟或有误，不能确认个人额度或官方承诺。',
          'Community records may be delayed or inaccurate and imply no official commitment or personal quota change.'));
      return {delay, view};
    },
  };
}
