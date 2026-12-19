import { formatReset, utcOffset } from '../core/convert';
import type { Temporal } from '@js-temporal/polyfill';
import { postTimeHint, utcClock } from './post-time';
import { dateShortcuts } from './date-choices';
import { describeDistance } from '../core/distance';
import {
  parseAnnouncement, resolveAnnouncement, sourceDate,
  type Announcement, type AnnouncementTime, type ParseNote,
} from './announcement';
import type { PublicNotice } from './feed';
import type { Community, Match } from './community';
import { createPostLookup, type LinkView } from './post-lookup';
import { canTryPostDay, linkedTime } from './linked-time';
import { explain, field, get, hm, select, stamp, t, text, zh, zoneLabel } from './locale';

interface Bulletin extends AnnouncementTime {
  note: Announcement;
  date: string;
  zone: string;
  post: PublicNotice | null;
  linked: boolean;
  trial: boolean;
}

const origin = select('origin');
const published = field('published');
const notice = get<HTMLTextAreaElement>('notice');
const apply = get<HTMLButtonElement>('apply');
const review = get('review');
const converted = get('converted');
const correction = get<HTMLButtonElement>('check-source');

function chooseZone(zone: string) {
  if (zone && ![...origin.options].some(option => option.value === zone)) {
    origin.add(new Option(/^[+-]/.test(zone) ? utcOffset(zone) : zone, zone));
  }
  origin.value = zone;
}

export function setOrigins(regions: Set<string>) {
  const value = origin.value;
  const choices = new Map([
    ['', t('请选择原时区', 'Choose source zone')],
    ['-08:00', t('北美 PST · 固定 UTC−8', 'PST · fixed UTC−8')],
    ['-07:00', t('北美 PDT · 固定 UTC−7', 'PDT · fixed UTC−7')],
    ['America/Los_Angeles', t('洛杉矶 PT · 自动夏令时', 'Pacific time · Los Angeles')],
    ['Asia/Shanghai', zoneLabel('Asia/Shanghai')], ['Asia/Manila', zoneLabel('Asia/Manila')],
    ['UTC', 'UTC'],
  ]);
  for (const zone of regions) if (!choices.has(zone)) choices.set(zone, zoneLabel(zone));
  origin.replaceChildren(...[...choices].map(([zone, name]) => new Option(name, zone)));
  chooseZone(value);
}

function title(item: Bulletin) {
  const trial = item.trial ? t(' · 试算', ' · Trial') : '';
  if (item.note.event === 'eligibility') return t('开通或升级截止','Eligibility deadline') + trial;
  if (item.note.event && !item.note.deadline) {
    const name = item.note.event === 'stream' ? t('直播时间', 'Livestream time') : t('活动时间', 'Event time');
    return name + trial;
  }
  return (item.note.deadline ? t('公告截止时间', 'Post deadline') : t('公告预计时间', 'Announced time')) + trial;
}

function distance(item: Bulletin, now: number, community?: Community) {
  if (item.post?.deadline && item.post.deadline.epochMilliseconds <= now) {
    return t('截止已过，待确认', 'Awaiting confirmation');
  }
  if (item.post && !community?.canCount(item.post, now)) return t('待刷新核对', 'Refresh to verify');
  const gap = item.instant.epochMilliseconds - now;
  if (gap === 0) return item.note.deadline ? t('已到截止时间', 'Deadline reached') : t('已到预计时间', 'Time reached');
  return describeDistance(gap, zh);
}

// Saved announcements and personal windows never share a map or a timer target.
export function createBulletin(community: Community | undefined, paint: () => void, edit: () => void) {
  let request: ParseNote = null;
  let match: Match | null = null;
  let preview: Bulletin | undefined;
  let saved: Bulletin | undefined;
  let selected = false;
  let manualDate = false;
  let editingSaved = false;
  let noClock = false;
  let linkTime: Temporal.Instant | null = null;
  let linked: LinkView | null = null;
  let checking = false;
  correction.onclick = () => {
    checking = !checking;
    paint();
  };
  let reference: Temporal.Instant | null = null;
  let trial = false;
  let prompt = '';
  let lastInput = '';
  let suspended = false;
  const posts = createPostLookup(() => {
    if (suspended || editingSaved) return;
    scan(true);
    paint();
  },community?.downloadPost);
  const choices = dateShortcuts(date => {
    published.value = date;
    manualDate = true;
    trial = true;
    paint();
  });

  function dateFromSource() {
    if (!request || 'error' in request) return '';
    const original = linked?.result?.post;
    if (original && canTryPostDay(original,request) && origin.value) {
      trial = true;
      return sourceDate(origin.value,original.published);
    }
    return request.day === 'calendar' ? request.date :
      sourceDate(origin.value, request.published ?? match?.post.announced ?? null);
  }

  function scan(reload = false, newPaste = false) {
    suspended = false;
    if (newPaste && linked) posts.replaceLink(notice,lastInput);
    const raw = notice.value;
    const changed = raw !== lastInput || newPaste;
    // An adjusted entry already has its original parsed fields. Its short
    // editable summary cannot reconstruct link metadata or a manual override.
    if (!changed && (!reload || editingSaved)) return;
    lastInput = raw;
    if (changed) {
      checking = false;
      manualDate = false;
      editingSaved = false;
      trial = false;
    }
    linked = posts.read(raw,community?.match ?? (()=>null),newPaste);
    const record = linked ? (linked.result?.post ? linked.match : null) : community?.match(raw) ?? null;
    match = record === 'ambiguous' ? null : record;
    const original = linked?.result?.post;
    request = linked ? (original ? linkedTime(original) : null) :
      parseAnnouncement(match?.post.text ?? raw);
    if (!linked && match && !match.current && request && 'error' in request) request = null;
    linkTime = linked || match ? null : postTimeHint(raw, Date.now());
    if (linkTime && request && !('error' in request)) {
      if (request.published) {
        if (Math.floor(request.published.epochMilliseconds / 60_000) !== Math.floor(linkTime.epochMilliseconds / 60_000)) {
          request = {error:'badPublication'};
        }
        linkTime = null;
      } else request = {...request, published:linkTime};
    }
    noClock = !!(match || linkTime || linked) && !request;
    if (!request || 'error' in request) {
      published.value = '';
      chooseZone('');
    } else {
      if (changed || !origin.value) chooseZone(request.zone);
      if (!manualDate) published.value = dateFromSource();
    }
    selected = false;
  }

  function drawEditor(zone: string, now: number) {
    posts.paint(zone);
    preview = undefined;
    reference = null;
    prompt = '';
    review.hidden = true;
    correction.hidden = true;
    published.readOnly = false;
    get('date-choices').hidden = true;
    get('post-fields').hidden = false;
    converted.classList.remove('question');
    if (suspended || (!request && !noClock)) return;
    apply.disabled = true;
    text(apply, saved ? t('更新公告时间', 'Update announcement') : t('记录公告时间', 'Save announcement'));
    // An older link can be used to test a past time. It never enters the
    // live schedule, which still requires the current community status.
    const post = linked && !match?.current ? null : match?.post ?? null;
    const link = get<HTMLAnchorElement>('post-link');
    link.hidden = !!linked || !post?.link;
    if (!linked && post?.link) link.href = post.link;
    else link.removeAttribute('href');
    if (linked && (!request || 'error' in request)) {
      const result = linked.result;
      apply.hidden = true;
      text(converted,'');
      text(get('recognized'),'');
      text(get('assumption'),'');
      if (!result) {
        prompt = t('正在读取原帖…','Reading post…');
      } else if (!result.post && result.problem === 'mismatch') {
        prompt = t('无法核对原帖','Unverified post');
      } else {
        reference = result.post?.published ?? linked.link.time;
        if (result.post && !result.post.partial) {
          const explanation = request && 'error' in request ? explain(request.error) :
            t('原帖没有唯一的目标钟点，表盘显示发帖时间。','No single event time. The dial shows when the post was published.');
          text(get('feedback'),explanation);
          get('feedback').classList.remove('error');
        }
      }
      return;
    }
    if (noClock && (!match?.current || !post?.deadline)) {
      reference = post?.announced ?? linkTime;
      if (reference) {
        review.hidden = false;
        apply.hidden = true;
        get('post-fields').hidden = true;
        text(get('recognized'), post ? t('历史记录时间', 'Recorded time') : t('链接中的时间', 'Time from post ID'));
        text(get('assumption'), post ?
          t('这是来源的公告或首次记录时间，无法据此确认个人额度。', 'This is a posting or observation time. It cannot confirm a personal reset.') :
          t('从链接编号推算，没有访问 X。可在链接上方粘贴正文换算活动时间。', 'Estimated from the ID without visiting X. Paste the original wording above the link to convert an event.'));
        converted.classList.remove('error');
        text(converted, formatReset(reference, zone));
        return;
      }
    }
    if (noClock || !request || 'error' in request) {
      const label = request && 'error' in request ? explain(request.error) : explain('noClock');
      text(get('feedback'), label);
      get('feedback').classList.add('error');
      return;
    }
    review.hidden = false;
    const { day, time, deadline, zoneHint } = request;
    const publication = request.published ?? post?.announced ?? null;
    const name = day === 'tomorrow' ? t('明天', 'Tomorrow') : day === 'today' ? t('今天', 'Today') :
      day === 'yesterday' ? t('昨天', 'Yesterday') : '';
    const missingDay = day === 'calendar' && !request.date;
    const streaming = request.event === 'stream';
    const utc = missingDay && !published.value ? utcClock(time, origin.value) : null;
    const extra = utc ? '  →  ' + utc.time + ' UTC' + (utc.day < 0 ? t('（前一天）',' (previous day)') :
      utc.day > 0 ? t('（次日）',' (next day)') : '') : '';
    text(get('recognized'), (name + ' ' + (deadline && !zh ? 'by ' : '') + time +
      (deadline && zh ? ' 前' : '') + (zoneHint && (!origin.value || origin.value === request.zone) ? ' · ' + zoneHint : '') + extra).trim());
    text(get('date-label'), day !== 'calendar' ? t('原文发布日', 'Posting date') :
      streaming ? t('直播日期', 'Livestream date') : request.event ? t('活动日期', 'Event date') : t('原文目标日期', 'Target date'));
    if (request.event) text(apply, saved ? t('更新活动时间', 'Update event') : t('记录活动时间', 'Save event'));
    if (missingDay && origin.value && (!published.value || trial) && !linked) choices(request,origin.value,zone,now,publication,published.value);
    published.readOnly = !!linked && !!publication && day !== 'calendar';

    const notes: string[] = [];
    if (linked && trial && publication && origin.value) {
      const posted = stamp(publication.toZonedDateTimeISO(origin.value));
      notes.push(t('原帖发布于 ' + posted + '。原文未写日期，按发帖当天试算。',
        'Posted ' + posted + '. No date given. Using the posting day as a trial.'));
    } else if (publication && origin.value) {
      const original = publication.toZonedDateTimeISO(origin.value);
      const when = linked || day === 'calendar' || published.value !== original.toPlainDate().toString() ?
        stamp(original) : hm(original) + ' ' + utcOffset(original.offset);
      notes.push((linked ? t('原时区发帖 ', 'Posted in source zone · ') :
        linkTime ? t('按链接推算发布于 ', 'Posting time from link · ') : t('原帖发布于 ', 'Posted at ')) + when);
    } else if (!post && !publication && community?.loaded() && !published.value && day !== 'calendar') {
      notes.push(explain('noMatch'));
    }
    if (post?.deadline && post.deadline.epochMilliseconds <= now) {
      notes.push(t('截止已过，等待新消息。', 'Deadline passed. Awaiting an update.'));
    } else if (post && !community?.canCount(post, now)) {
      notes.push(match?.current ? t('公告需刷新，倒计时已暂停。', 'Refresh to resume the countdown.') :
        t('历史记录，仅供核对。', 'Historical entry only.'));
    } else if (request.zone && request.zone !== origin.value && origin.value) {
      notes.push(t('已手动修改时区。', 'Source zone edited.'));
    } else if (deadline && !publication) {
      notes.push(t('这是最晚时间，实际重置可能更早。', 'The reset may happen before this deadline.'));
    }
    text(get('assumption'), notes.join(' '));
    const result = resolveAnnouncement(request, published.value, origin.value);
    converted.classList.add('error');
    if ('error' in result) {
      if (result.error === 'needDay') {
        prompt = streaming ? t('请选择直播日期', 'Choose a stream date') : t('请选择目标日期', 'Choose a date');
        text(converted, linked ? t('原文日期不明确，请核对目标日期。','Check the event date in the original post.') :
          community && !publication && streaming ? t('可改贴 Tibo 的 X 链接核对发帖日，也可以选择直播日期试算。',
            'Paste the Tibo X link to check the posting day, or choose a stream date to try.') : streaming ?
          t('原文只有钟点。请选择直播日期，或选一天试算。', 'The post gives only a time. Choose the stream date or try a date above.') :
          t('原文缺少完整的目标日期。请补充日期或选一天试算。', 'Choose the target date or try a date above.'));
        converted.classList.remove('error');
        converted.classList.add('question');
        apply.hidden = true;
      } else {
        prompt = result.error === 'needPublication' ? t('请补充原文发布日', 'Add a posting date') :
          result.error === 'needZone' ? t('请选择原文时区', 'Choose the source zone') : t('请核对时间', 'Check the time');
        text(converted, explain(result.error));
      }
      return;
    }
    if ((post?.deadline && !post.deadline.equals(result.instant)) ||
      (publication && day !== 'calendar' && dateFromSource() !== published.value)) {
      text(converted, explain('conflict'));
      return;
    }
    if (day !== 'calendar') {
      const originalDay = zh ? `${result.source.month} 月 ${result.source.day} 日` :
        result.source.toPlainDate().toLocaleString('en-GB', { day:'numeric',month:'short' });
      text(get('recognized'), zh ? `原帖的“${name}”指 ${originalDay}` : `“${name}” means ${originalDay}`);
      if (linked) {
        const z = origin.value === request.zone && request.zoneHint ? request.zoneHint : utcOffset(result.source.offset);
        text(get('recognized'), get('recognized').textContent + ' · ' + time + ' ' + z);
      }
    }
    converted.classList.remove('error');
    if (linked) {
      correction.hidden = false;
      correction.setAttribute('aria-expanded',String(checking));
      text(correction,checking ? t('收起','Hide details') :
        day === 'calendar' ? t('调整日期和时区','Edit date and zone') : t('核对原时区','Check source zone'));
      get('post-fields').hidden = !checking;
    }
    if (post?.deadline && community?.canCount(post, now)) {
      text(get('assumption'), notes[0] + t(' · 截止时间已与来源核对', ' · Deadline matches the feed'));
    }
    const prefix = (trial ? t('试算 · ', 'Trial · ') : '') +
      (request.event === 'eligibility' ? t('开通或升级截止 ', 'Eligibility deadline ') :
        deadline ? t('最晚 ', 'By ') : request.event ? t('当地时间 ', 'Local time ') : t('预计 ', 'Expected '));
    text(converted, prefix + formatReset(result.instant, zone));
    preview = { ...result, note: request, date: published.value, zone: origin.value, post, linked:!!linkTime, trial };
    apply.disabled = !!post && !community?.canCount(post, now);
  }

  origin.onchange = () => {
    if (trial) { trial = false; manualDate = false; }
    if (!manualDate) published.value = dateFromSource();
    paint();
  };
  published.oninput = () => {
    manualDate = true;
    trial = false;
    paint();
  };
  get('dismiss').onclick = () => {
    saved = undefined;
    selected = false;
    editingSaved = false;
    paint();
  };
  get('adjust').onclick = () => {
    if (!saved) return;
    edit();
    posts.clear();
    linked = null;
    suspended = false;
    const { note, zone, date, post } = saved;
    const target = note.day === 'calendar' ? (note.date ? date : '') : note.day;
    const kind = note.event === 'stream' ? 'Livestream' : note.event ? 'Event' : 'Reset expected';
    const source = zone === note.zone && note.zoneHint ? note.zoneHint : /^[+-]/.test(zone) ? 'UTC' + zone : zone;
    // Only the parsed fields or a public record survive explicit confirmation.
    notice.value = post?.text ?? [kind, target, note.deadline ? 'by' : 'at', note.time, source].filter(Boolean).join(' ');
    lastInput = notice.value;
    request = note;
    linkTime = saved.linked ? note.published : null;
    trial = saved.trial;
    noClock = false;
    match = post ? {post, current: true} : null;
    selected = false;
    manualDate = !post && !note.published;
    editingSaved = true;
    published.value = date;
    chooseZone(zone);
    paint();
    published.focus();
  };

  function leave() {
    posts.clear();
    linked = null;
    checking = false;
    suspended = false;
    selected = false;
    request = null;
    noClock = false;
    preview = undefined;
    match = null;
    linkTime = null;
    trial = false;
    lastInput = '';
    manualDate = false;
    editingSaved = false;
  }

  return {
    scan, leave,
    suspend() { selected = false; suspended = true; },
    get editing() { return !suspended && (!!request || noClock); },
    get needsPublication() {
      return !!request && !('error' in request) && request.day !== 'calendar' && !published.value &&
        !match && !request.published;
    },
    get adjusting() { return editingSaved; },
    get liveLink() {
      return !!linked && !suspended && !!preview && !preview.trial && preview.instant.epochMilliseconds > Date.now() &&
        (!preview.post || community?.canCount(preview.post, Date.now()));
    },
    get prompt() { return prompt; },
    get incomplete() {
      if (suspended || !request || 'error' in request || request.day !== 'calendar' || request.date ||
        published.value || !origin.value || reference) return null;
      const zone = origin.value;
      const offset = zone === 'UTC' ? 'UTC+0' : /^[+-]/.test(zone) ? utcOffset(zone) : '';
      const name = zone === request.zone && request.zoneHint ? request.zoneHint : offset || zone;
      const [hour,minute] = request.time.split(':').map(Number);
      return { time:request.time, name, offset, angle: (hour! % 12) * 30 + minute! / 2 };
    },
    save() {
      if (!preview || apply.disabled || (preview.post && !community?.canCount(preview.post, Date.now()))) return false;
      saved = preview;
      notice.value = '';
      leave();
      selected = true;
      return true;
    },
    paint(zone: string, now: number) {
      drawEditor(zone, now);
      get('bulletin').hidden = !saved;
      if (saved) {
        text(get('bulletin-title'), title(saved));
        text(get('bulletin-time'), formatReset(saved.instant, zone));
        text(get('bulletin-distance'), distance(saved, now, community));
        const date = saved.note.day === 'calendar' ? '' : t('发布日 ', 'Posted ') + saved.date + ' · ';
        text(get('bulletin-source'), date + t('原文 ', 'Source ') + stamp(saved.source) +
          (saved.note.deadline ? t(' · 实际可能更早', ' · May happen earlier') : ''));
      }
      const item = preview ?? (selected ? saved : undefined);
      return {
        active: reference ? {
          instant: reference, approximate: false, deadline: false,
          title: linked?.result?.post ? t('原帖发布时间','Posted at') :
            match ? t('历史记录时间','Recorded time') : t('链接时间 · 推算','Post ID time'),
          source: stamp(reference.toZonedDateTimeISO('UTC')),
          distance: reference.epochMilliseconds < now ? describeDistance(reference.epochMilliseconds - now,zh) : t('仅供参考','For reference'),
        } : item && {
          instant: item.instant, approximate: false, title: title(item), source: stamp(item.source),
          distance: distance(item, now, community), deadline: item.note.deadline,
        },
        remaining: [saved, preview].map(row => row ? row.instant.epochMilliseconds - now : 0),
      };
    },
  };
}
