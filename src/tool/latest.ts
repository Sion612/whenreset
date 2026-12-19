import { utcOffset } from '../core/convert';
import { parseAnnouncement } from './announcement';
import type { Feed, PublicNotice } from './feed';
import { recordType } from './archive';
import type { Schedule } from './schedule';
import { city, explain, get, hm, stamp, t, text, zh } from './locale';
import { plainText } from './feed';

type Latest = {
  data: Feed | null;
  schedule: Schedule | null;
  loading: boolean;
  permission: boolean;
  snapshot: boolean;
  stale: boolean;
  alert: string;
};

// The public clock is read-only. No public text is ever written to a draft,
// and the original posting day is derived before the display zone is applied.
export function renderLatest(view: Latest, zone: string, now: number) {
  const { data, schedule, loading, permission, snapshot, alert } = view;
  const pending = !data && loading;
  const record = data && !data.withdrawn ? data.scheduled : null;
  const item = record ?? data?.latest;
  const expired = !!(record?.deadline && record.deadline.epochMilliseconds <= now);
  const verified = record && schedule && !('error' in schedule) ? schedule : null;
  const active = expired ? null : verified;
  const isDeadline = active?.kind === 'deadline';
  const reference = active?.kind === 'reference';
  const status = pending ? t('正在获取公告…', 'Checking for updates…') :
    permission ? t('等待授权', 'Access required') :
    !data ? t('暂时无法获取', 'Unavailable') :
    !record ? t('暂无待执行公告', 'No upcoming reset') :
    expired ? t('时间已到，待确认', 'Awaiting confirmation') :
    !schedule ? t('待刷新核对', 'Refresh to verify') :
    !active ? t('时间待核对', 'Time unconfirmed') : '';
  const title = !record && data ? t('Tibo 最近记录', 'Latest Tibo record') :
    view.stale ? t('Tibo 上次公告', 'Last Tibo snapshot') :
    record?.type === 'banked' ? t('Tibo 额外重置机会', 'Tibo banked reset') :
    t('Tibo 最新公告', 'Latest Tibo post');
  text(get('latest-title'), title);
  const fallback = pending ? t('正在读取公开公告…', 'Fetching the public announcement…') :
    permission ? t('允许访问 tibo.cc 后，每次打开换算器都会自动读取公告。', 'Allow access to tibo.cc once to check automatically when the calculator opens.') :
    !data ? t('可以刷新重试，或在下方手动换算。', 'Refresh to try again or enter a time below.') :
    t('目前没有可显示的公开记录。', 'No public records are available.');
  text(get('latest-text'), item ? plainText(item.text) : fallback);
  const original = get<HTMLAnchorElement>('latest-link');
  original.hidden = !item?.link;
  if (item?.link) original.href = item.link;
  else original.removeAttribute('href');
  get('latest-meta').hidden = !item;
  if (item) {
    // A source can still establish its posting day even when its clock has
    // expired, or when the text and the schedule disagree.
    const raw = record && !verified ? parseAnnouncement(item.text, 'post') : null;
    const origin = raw && !('error' in raw) && raw.zone ? raw : null;
    const sourceZone = verified?.source.timeZoneId ?? origin?.zone ?? (record ? 'UTC' : zone);
    const posted = item.announced.toZonedDateTimeISO(sourceZone);
    const label = record ? t('发布于 ', 'Posted ') :
      item.type === 'banked' ? t('额外重置机会 · 记录于 ', 'Banked reset · Recorded ') : t('记录于 ', 'Recorded ');
    const zoneName = verified?.zoneHint ?? origin?.zoneHint;
    const hint = zoneName && zoneName !== 'UTC' ? zoneName + ' · ' : '';
    text(get('latest-posted'), label + posted.toPlainDate().toString() + ' ' + hm(posted) + ' ' + hint + utcOffset(posted.offset));
  }
  get('latest-result').hidden = !active;
  if (active) {
    const local = active.instant.toZonedDateTimeISO(zone);
    const place = city(zone);
    text(get('local-label'), place + (isDeadline ? t('截止时间', ' deadline') :
      reference ? t('参考时间', ' reference') : t('预计时间', ' expected time')));
    text(get('local-time'), local.toPlainDate().toString() + ' ' + hm(local));
    text(get('local-note'), reference ? t('按公开排期换算，原帖未注明可核对的当地钟点。', 'Based on the public schedule. No separate local time was verified.') :
      isDeadline ? t('实际重置可能更早，个人额度以用量页为准。', 'It may reset earlier. Check your usage page for personal limits.') :
      t('公告时间仅供参考，个人额度以用量页为准。', 'Check your usage page for personal limits.'));
  }
  const reason = schedule && 'error' in schedule ? schedule.error === 'unconfirmed' ?
    t('公告没有明确排期，暂不倒计时。', 'No scheduled time is available for a countdown.') : explain(schedule.error) : '';
  const last = snapshot && data && active ? t('上次核对 ', 'Last checked ') +
    stamp(data.updated.toZonedDateTimeISO(zone)) + t('，正按该次公告在本地倒计时。', '. Counting down locally to the saved time.') : '';
  const message = [alert, last, expired ? t('公告时间已过，等待新消息。', 'The scheduled time has passed. Awaiting an update.') :
    reason || (!record && data ? t('暂无待执行公告。历史记录不参与倒计时。', 'No upcoming reset. Past events are shown for reference.') : '')]
    .filter(Boolean).join(' ');
  text(get('latest-note'), message);
  get('latest-note').hidden = !message;
  get('latest-note').classList.toggle('warning', !!(alert || reason));
  return {
    status,
    clock: active && {
      historical: false,
      instant: active.instant, approximate: false, deadline: isDeadline, reference,
      source: stamp(active.source),
      title: snapshot ? (isDeadline ? t('上次公告截止', 'Last deadline') : t('上次排期时间', 'Last schedule')) :
        isDeadline ? t('公告截止时间', 'Post deadline') :
        reference ? t('公告参考时间', 'Scheduled time') : t('公告预计时间', 'Announced time'),
    },
  };
}

export function renderArchived(item: PublicNotice, zone: string) {
  const utc = item.announced.toZonedDateTimeISO('UTC');
  const local = item.announced.toZonedDateTimeISO(zone);
  text(get('latest-title'), t('历史 · ', 'History · ') + recordType(item));
  text(get('latest-text'), item.text);
  get('latest-meta').hidden = false;
  text(get('latest-posted'), t('来源时间 ', 'Source time ') + stamp(utc));
  const link = get<HTMLAnchorElement>('latest-link');
  link.hidden = !item.link;
  if (item.link) link.href = item.link;
  else link.removeAttribute('href');
  get('latest-result').hidden = false;
  text(get('local-label'), city(zone) + t('记录时间', ' record time'));
  text(get('local-time'), local.toPlainDate().toString() + ' ' + hm(local));
  text(get('local-note'), t('这是公告发布或首次记录的时间，个人额度以用量页为准。',
    'This is a posting or observation time. Check your account for personal availability.'));
  get('latest-note').hidden = !zh || !item.translation;
  get('latest-note').classList.remove('warning');
  text(get('latest-note'), zh && item.translation ? '社区译文 · ' + item.translation : '');
  return {
    status: '',
    clock: {
      instant:item.announced, historical:true, approximate:false, deadline:false,
      reference:true, source:stamp(utc), title:t('历史记录时间','Recorded time'),
    },
  };
}
