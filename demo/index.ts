import '../src/content/labels.css';
import './style.css';
import { Temporal } from '@js-temporal/polyfill';
import { observe, type Controller } from '../src/content/observe';
import { describeDistance } from '../src/core/distance';
import { staticLabels } from '../src/ui/language';

// Anchor the future example once, even when switching zones or examples.
const opened = Temporal.Instant.fromEpochMilliseconds(Date.now());
const cases = {
  july: ['2026-07-01T23:30:00Z', '2026-07-06T09:00:00Z'],
  spring: ['2026-03-29T00:30:00Z', '2026-03-29T01:30:00Z'],
  autumn: ['2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z'],
  upcoming: [
    opened.add({ minutes: 135 }).toString({ smallestUnit: 'second' }),
    opened.add({ hours: 72 }).toString({ smallestUnit: 'second' }),
  ],
} as const;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const zone = el<HTMLSelectElement>('zone');
const enabled = el<HTMLInputElement>('enabled');
const buttons = document.querySelectorAll<HTMLButtonElement>('[data-case]');
let chosen: keyof typeof cases = 'july';
let controller: Controller | undefined;
let distanceTimer: number | undefined;
let zh = navigator.language.startsWith('zh');
const labels = staticLabels();

function updateDistance() {
  window.clearTimeout(distanceTimer);
  if (document.hidden) return;
  const remaining = Temporal.Instant.from(cases[chosen][0]).epochMilliseconds - Date.now();
  if (chosen === 'upcoming' && remaining <= 0) {
    el('distance').textContent = zh ? '已到时间，待确认' : 'Awaiting confirmation';
    return;
  }
  const value = describeDistance(remaining, zh);
  if (el('distance').textContent !== value) el('distance').textContent = value;
  const delay = remaining > 0 ? Math.min(remaining, 60_000) : 60_000;
  distanceTimer = window.setTimeout(updateDistance, delay);
}
document.addEventListener('visibilitychange', updateDistance);
window.addEventListener('pageshow', updateDistance);

for (let i = 0; i < 60; ++i) {
  const tick = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  tick.setAttribute('transform', `rotate(${i * 6} 130 130)`);
  tick.setAttribute('d', i % 5 ? 'M130 19v3' : 'M130 19v9');
  tick.setAttribute('stroke', i % 5 ? '#72a696' : '#d3eddb');
  tick.setAttribute('stroke-width', i % 5 ? '1' : '1.5');
  el('ticks').append(tick);
}

function show() {
  const [first, second] = cases[chosen];
  const source = el('first').querySelector('time')!;
  source.dateTime = first;
  source.textContent = first;
  el('second').textContent = zh ? `额度将于 ${second} 重置` : `Resets at ${second}`;
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.case === chosen));

  const instant = Temporal.Instant.from(first);
  const displayed = instant.toZonedDateTimeISO(zone.value);
  const utc = instant.toZonedDateTimeISO('UTC');
  const dayDiff = utc.toPlainDate().until(displayed.toPlainDate()).days;
  const offset = displayed.offset.replace(/^([+-])0/, '$1').replace(/:00$/, '');
  el('city').textContent = zone.selectedOptions[0]!.text.split(' · ')[0]!;
  el('offset').textContent = 'UTC' + offset;
  el('day').textContent = zh ? `${displayed.year} 年 ${displayed.month} 月 ${displayed.day} 日` :
    displayed.toPlainDate().toLocaleString('en-GB', { day:'numeric',month:'short',year:'numeric' });
  el<HTMLTimeElement>('time').dateTime = first;
  el('time').textContent = displayed.toPlainTime().toString({ smallestUnit: 'minute' });
  updateDistance();
  el('delta').textContent = zh ? (dayDiff === 0 ? '与 UTC 同日' : dayDiff === 1 ? 'UTC 的次日' : 'UTC 的前一天') :
    dayDiff === 0 ? 'Same day as UTC' : dayDiff === 1 ? 'Next day' : 'Previous day';
  el('reference').textContent = `${utc.month}/${utc.day}  ${first.slice(11, 16)} UTC`;
  const rotation = `rotate(${(displayed.hour % 12) * 30 + displayed.minute / 2} 130 130)`;
  el('pin').setAttribute('transform', rotation);
  el('hand').setAttribute('transform', rotation);
  controller?.setZone(zone.value);
}
buttons.forEach(button => button.addEventListener('click', () => {
  chosen = button.dataset.case as keyof typeof cases;
  show();
}));
zone.addEventListener('change', show);
enabled.addEventListener('change', () => {
  if (enabled.checked) controller = observe(zone.value);
  else {
    controller?.stop();
    controller = undefined;
  }
});
function setLanguage() {
  labels(zh);
  el('lang').textContent = zh ? 'English' : '中文';
  document.title = zh ? 'WhenReset · 本地演示' : 'WhenReset · Local demo';
  show();
}
el('lang').onclick = () => { zh = !zh; setLanguage(); };
setLanguage();
controller = observe(zone.value);
