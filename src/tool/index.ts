import './tool.css';
import { Temporal } from '@js-temporal/polyfill';
import { utcOffset } from '../core/convert';
import { describeDistance } from '../core/distance';
import { isZone, preferenceKey, systemZone } from '../core/zones';
import { calculate, type Result, type Reset } from './input';
import { createBulletin, setOrigins } from './bulletin';
import { createCommunity } from './community';
import { timeLeft } from './schedule';
import { city, explain, field, get, hm, localDay, localize, select, t, text, zh, zoneLabel } from './locale';

declare const __COMMUNITY__: boolean;
const target = select('target');
const source = select('source');
const slot = select('window');
const apply = get<HTMLButtonElement>('apply');
const notice = get<HTMLTextAreaElement>('notice');
const form = get<HTMLFormElement>('input');
const modes = document.querySelectorAll<HTMLButtonElement>('[data-mode]');
const notices = new Map<string, Reset>();
const rows = new Map<string, { row: HTMLElement; name: HTMLElement; time: HTMLElement; distance: HTMLElement; remove: HTMLButtonElement }>();
const extension = location.protocol === 'chrome-extension:';
const units = ['days', 'hours', 'minutes'];
let savedZone: string | undefined;
let mode: 'paste' | 'duration' = 'paste';
let timer: number | undefined;
let secondsTimer: number | undefined;
let preferLatest = false;
let pasted: Result | null = null;
let wall = false;
let submitted = false;
let success: 'personal' | 'notice' | 'settings' | null = null;
const common = ['Asia/Shanghai', 'Europe/London', 'UTC', 'America/New_York', 'America/Los_Angeles',
  'Asia/Tokyo', 'Asia/Singapore', 'Asia/Hong_Kong', 'Asia/Taipei', 'Asia/Kolkata', 'Asia/Kathmandu'];
const regions = new Set([...common, systemZone(), ...Intl.supportedValuesOf('timeZone')]);
const news = __COMMUNITY__ ? createCommunity(extension, updated => {
  // The public display has its own state. A lookup may verify a pasted post
  // but must never fill, clear or restart the user's input.
  if (updated && mode === 'paste' && !bulletin.adjusting && notice.value.trim() &&
      (bulletin.editing || news?.match(notice.value))) {
    scan(true);
  }
  paint();
}) : undefined;
const bulletin = createBulletin(news, () => { resetFeedback(); paint(); }, () => {
  mode = 'paste';
  pasted = null;
  wall = false;
  resetFeedback();
});

for (let i = 0; i < 60; i++) {
  const tick = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  tick.setAttribute('transform', `rotate(${i * 6} 130 130)`);
  tick.setAttribute('d', i % 5 ? 'M130 19v3' : 'M130 19v9');
  tick.setAttribute('stroke', i % 5 ? '#72a696' : '#d3eddb');
  tick.setAttribute('stroke-width', i % 5 ? '1' : '1.5');
  get('ticks').append(tick);
}

function language(chinese: boolean) {
  localize(chinese);
  if (news) {
    notice.placeholder = t('粘贴 Tibo 的 X 链接、原文或剩余时间', 'Paste a Tibo X link, a notice or time left');
    text(get('notice-label'),t('X 链接或公告原文','X link or notice'));
  }
  const current = target.value;
  const original = source.value;
  target.replaceChildren(new Option('', ''), ...[...regions].map(zone => new Option(zoneLabel(zone), zone)));
  source.replaceChildren(new Option(t('请选择原时区', 'Choose a zone'), ''),
    ...[...regions].map(zone => new Option(zoneLabel(zone), zone)));
  target.value = current;
  source.value = original;
  setOrigins(regions);
  paint();
}

function resetFeedback() {
  submitted = false;
  success = null;
}

function scan(reload = false, newPaste = false) {
  resetFeedback();
  bulletin.scan(reload, newPaste);
  if (bulletin.editing || !notice.value.trim()) {
    pasted = null;
    wall = false;
    return;
  }
  // A pasted duration keeps its first observation across language or zone changes.
  if (reload && pasted) return;
  pasted = calculate({mode:'paste', text:notice.value}, Date.now());
  wall = 'error' in pasted && !!pasted.fields;
  if ('error' in pasted && pasted.fields) {
    field('date').value = pasted.fields.date;
    field('time').value = pasted.fields.time;
    source.value = '';
  }
}

function personalInput(now: number): Result | null {
  if (mode === 'paste') {
    if (wall) {
      if (!field('date').value && !source.value) return {error:'dateAndZone'};
      return calculate({mode:'wall', date:field('date').value, time:field('time').value, source:source.value}, now);
    }
    return pasted;
  }
  if (units.some(id => !field(id).validity.valid)) return { error: 'duration' };
  if (!units.some(id => field(id).value)) return null;
  return calculate({ mode, days: field('days').value, hours: field('hours').value, minutes: field('minutes').value }, now);
}

function selectMode(value: typeof mode) {
  resetFeedback();
  mode = value;
  if (mode === 'paste') {
    bulletin.scan(true);
    if (notice.value.trim() && !pasted && !bulletin.editing) scan();
  } else bulletin.suspend();
  paint();
}

function addRow(key: string) {
  const row = document.createElement('div');
  row.className = 'record';
  const show = document.createElement('button');
  show.type = 'button';
  show.className = 'select';
  show.dataset.key = key;
  const name = document.createElement('strong');
  const time = document.createElement('span');
  const distance = document.createElement('span');
  distance.className = 'remaining';
  show.append(name, time, distance);
  show.onclick = () => {
    preferLatest = false;
    slot.value = key;
    notice.value = '';
    pasted = null;
    wall = false;
    for (const id of units) field(id).value = '';
    bulletin.leave();
    resetFeedback();
    paint();
  };
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'remove';
  remove.onclick = () => {
    row.remove();
    notices.delete(key);
    rows.delete(key);
    if (slot.value === key) slot.value = notices.keys().next().value ?? 'short';
    resetFeedback();
    paint();
  };
  row.append(show, remove);
  get('list').append(row);
  rows.set(key, { row, name, time, distance, remove });
}

function distanceOf(reset: Reset, now: number) {
  const ms = reset.instant.epochMilliseconds - now;
  return reset.approximate && ms <= 0 ? t('已到时间，待确认', 'Awaiting confirmation') : describeDistance(ms, zh);
}

function formState(result: Result | null) {
  for (const button of modes) {
    const selected = button.dataset.mode === mode;
    button.setAttribute('aria-pressed', String(selected));
    get(button.dataset.mode!).hidden = !selected;
  }
  get('personal').hidden = bulletin.editing;
  get('wall').hidden = bulletin.editing || !wall;
  get('clear').hidden = !notice.value;
  const invalid = result && 'error' in result;
  const error = invalid && (submitted || wall || mode === 'duration') ? explain(result.error) : '';
  const ok = success === 'notice' ? t('已单独记录，个人计时不变。', 'Saved separately. Personal timers are unchanged.') :
    success === 'settings' ? t('时区偏好不可用，已跟随系统。', 'Using the device zone because preferences are unavailable.') :
    success === 'personal' ? t('已记录到', 'Saved to ') + slot.selectedOptions[0]!.text : '';
  text(get('feedback'), error || ok);
  get('feedback').classList.toggle('error', !!error);
  if (bulletin.editing) return;
  apply.disabled = !result;
  const label = mode === 'duration' ? t('开始倒计时', 'Start countdown') :
    invalid ? t('换算时间', 'Convert time') : notices.has(slot.value) ? t('更新此窗口', 'Update window') : t('记录到此窗口', 'Save to window');
  text(apply, label);
}

// Update only the timer text each second. Rebuild the full view on deadline,
// zone, language and visibility changes, never on a background interval.
function tickPublic(targetMs: number) {
  const left = targetMs - Date.now();
  text(get('distance'), timeLeft(left, zh));
  if (!document.hidden && left > 0) {
    secondsTimer = window.setTimeout(() => tickPublic(targetMs), (left - 1) % 1000 + 1);
  }
}

function paint() {
  window.clearTimeout(timer);
  window.clearTimeout(secondsTimer);
  const now = Date.now();
  const defaultZone = savedZone || systemZone();
  const auto = savedZone ? t('跟随扩展', 'Extension') : t('自动检测', 'Automatic');
  text(target.options[0]!, auto + ' · ' + defaultZone);
  const zone = target.value || defaultZone;
  const result = bulletin.editing ? null : personalInput(now);
  formState(result);
  const primary = !!news && mode === 'paste' && (!notice.value.trim() || bulletin.needsPublication ||
    /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/\w+\/status\/\d+/i.test(notice.value.trim()) && !bulletin.editing);
  if (primary) get('personal').hidden = true;
  apply.hidden = primary;
  const { active: draft, remaining } = bulletin.paint(zone, now);
  const showLatest = mode === 'paste' && !notice.value.trim() && !draft && (preferLatest || !notices.has(slot.value));
  const feed = news?.paint(zone, now, primary, showLatest);
  const nextUpdate = feed?.delay ?? Infinity;
  const view = feed?.view;
  const inspecting = !!news?.inspecting;
  form.hidden = inspecting;
  get('modes').hidden = inspecting;
  const manual = inspecting ? undefined : draft;
  get('hints').hidden = !!notice.value || !!view;
  const announcement = manual ?? view?.clock;
  const candidate = !inspecting && result && !('error' in result) ? result : null;
  const pending = !inspecting && ((bulletin.editing && !announcement) || !!(result && 'error' in result));
  // The public view still owns the dial when its schedule expires.
  const showPersonal = !view && !pending && !inspecting && !announcement && !candidate;
  const active = announcement ?? candidate ?? (showPersonal ? notices.get(slot.value) : undefined);
  const instant = active?.instant ?? Temporal.Instant.fromEpochMilliseconds(now);
  const local = instant.toZonedDateTimeISO(zone);
  const utc = instant.toZonedDateTimeISO('UTC');
  const expired = active?.approximate && instant.epochMilliseconds <= now;
  const showTime = !pending && !expired;
  const rawClock = pending ? bulletin.incomplete : null;
  const title = pending ? t('待补充信息', 'More details needed') : !active ? t('当前时间', 'Current time') :
    expired ? t('等待页面确认', 'Awaiting confirmation') : active.approximate ? t('预计重置时间', 'Estimated reset') : t('重置时间', 'Reset time');
  text(get('face-title'), rawClock ? t('原文时间','Source time') : announcement?.title ?? title);
  text(get('offset'), pending ? rawClock?.offset || '—' : utcOffset(local.offset));
  text(get('day'), rawClock ? t('未注明日期', 'Date missing') :
    pending ? t('时间待核对', 'Time unconfirmed') : localDay(local));
  text(get('clock'), rawClock?.time ?? (showTime ? hm(local) : '—'));
  get<HTMLTimeElement>('clock').dateTime = showTime ? instant.toString() : '';
  text(get('day-hint'), rawClock?.name ?? city(zone));
  const historical = view?.clock?.historical;
  const liveLink = !inspecting && !!manual && bulletin.liveLink;
  document.querySelector('.feature')!.classList.toggle('live', !!view?.clock && !historical || !!liveLink);
  text(get('distance-label'), rawClock ? t('换算到','Convert to ') + city(zone) : historical ? t('距今','Elapsed') :
    view ? view.clock ? (view.clock.deadline ? t('距截止还剩', 'Time to deadline') :
    t('倒计时', 'Time left')) : t('公告状态', 'Tibo status') :
    liveLink ? (announcement?.deadline ? t('距截止还剩','Time to deadline') : t('倒计时','Time left')) :
    announcement?.deadline ? t('距截止', 'Deadline') :
    t('距今', active && instant.epochMilliseconds < now ? 'Elapsed' : 'Time left'));
  if (historical) text(get('distance'), instant.epochMilliseconds < now ? describeDistance(instant.epochMilliseconds - now,zh) : t('仅供参考','For reference'));
  else if (view?.clock) tickPublic(view.clock.instant.epochMilliseconds);
  else if (liveLink) tickPublic(instant.epochMilliseconds);
  else text(get('distance'), view?.status ?? manual?.distance ?? (active ? distanceOf(active, now) : bulletin.prompt || t('等待输入', 'Waiting for input')));
  text(get('ref-label'), historical ? t('对应 UTC', 'UTC') : view?.clock?.reference ? t('排期时间', 'Schedule') :
    announcement?.deadline ? t('原时区截止', 'Source time') :
    announcement ? t('原时区时间', 'Source time') : active && !expired ? t('对应 UTC', 'UTC') : t('显示时区', 'Time zone'));
  text(get('zone-name'), announcement?.source ?? (active && !expired ? `${utc.toPlainDate()} ${hm(utc)}` : zone));
  const angle = rawClock?.angle ?? (local.hour % 12) * 30 + local.minute / 2;
  get('hand').setAttribute('transform', `rotate(${angle} 130 130)`);
  get('hand').setAttribute('visibility', showTime || rawClock ? 'visible' : 'hidden');
  document.querySelector<HTMLElement>('.tracked')!.hidden = inspecting || !notices.size;
  if (inspecting) get('bulletin').hidden = true;
  text(get('count'), `${notices.size} / 3`);
  let delay = Math.min(nextUpdate, 60_000 - now % 60_000);
  for (const ms of [...remaining, instant.epochMilliseconds - now]) if (ms > 0) delay = Math.min(delay, ms);
  for (const [key, entry] of notices) {
    const { row, name, time, distance, remove } = rows.get(key)!;
    const z = entry.instant.toZonedDateTimeISO(zone);
    const ms = entry.instant.epochMilliseconds - now;
    text(name, [...slot.options].find(option => option.value === key)!.text);
    text(remove, t('移除', 'Remove'));
    remove.setAttribute('aria-label', t('移除', 'Remove ') + name.textContent);
    row.querySelector('button')!.setAttribute('aria-pressed', String(showPersonal && key === slot.value));
    text(time, entry.approximate && ms <= 0 ? '' : (entry.approximate ? t('约 ', '≈ ') : '') +
      `${z.toPlainDate()} ${hm(z)} · ${utcOffset(z.offset)}`);
    text(distance, distanceOf(entry, now));
    if (ms > 0) delay = Math.min(delay, ms);
  }
  if (!document.hidden) timer = window.setTimeout(paint, delay);
}

for (const button of modes) button.onclick = () => selectMode(button.dataset.mode === 'duration' ? 'duration' : 'paste');
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
  button.onclick = () => language(button.dataset.lang === 'zh');
}
target.onchange = paint;
slot.onchange = () => {
  preferLatest = false;
  resetFeedback();
  if (mode === 'paste' && !bulletin.editing) bulletin.leave();
  paint();
};
notice.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!apply.disabled && !apply.hidden) form.requestSubmit();
  }
};
get('clear').onclick = () => {
  notice.value = '';
  scan();
  paint();
  notice.focus();
};
get('return-latest').onclick = () => {
  if (notice.value.trim()) return;
  preferLatest = true;
  bulletin.leave();
  selectMode('paste');
  get('face-title').scrollIntoView({ block: 'nearest' });
};
form.oninput = event => {
  if (event.target === field('published') || event.target === select('origin')) return;
  resetFeedback();
  if (event.target === notice) scan(false, event instanceof InputEvent && event.inputType === 'insertFromPaste');
  paint();
};
form.onsubmit = event => {
  event.preventDefault();
  if (mode === 'paste' && bulletin.editing) {
    if (bulletin.save()) success = 'notice';
    paint();
    return;
  }
  const result = personalInput(Date.now());
  if (!result || 'error' in result) {
    submitted = true;
    paint();
    if (wall) (field('date').value ? source : field('date')).focus();
    return;
  }
  if (!notices.has(slot.value)) addRow(slot.value);
  preferLatest = false;
  notices.set(slot.value, result);
  if (mode === 'paste') {
    notice.value = '';
    pasted = null;
    wall = false;
  } else for (const id of units) field(id).value = '';
  if (mode === 'paste') bulletin.leave();
  success = 'personal';
  paint();
};

language(location.hash === '#zh' || (location.hash !== '#en' && zh));
if (extension) {
  const applyPreference = (value: unknown) => {
    savedZone = isZone(value) ? value : undefined;
    paint();
  };
  let changed = false;
  chrome.storage.onChanged.addListener((updates, area) => {
    if (area === 'local' && updates[preferenceKey]) {
      changed = true;
      applyPreference(updates[preferenceKey].newValue);
    }
  });
  chrome.storage.local.get(preferenceKey).then(data => {
    if (!changed) applyPreference(data[preferenceKey]);
  }, () => { success = 'settings'; paint(); });
}
document.addEventListener('visibilitychange', paint);
window.addEventListener('pageshow', paint);
news?.start();
