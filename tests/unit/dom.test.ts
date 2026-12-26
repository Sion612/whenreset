// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { observe, type Controller } from '../../src/content/observe';
import * as zones from '../../src/core/zones';

const marker = '[data-whenreset]';
const absolute = 'Resets at 2026-07-01T23:30:00Z';
const card = (content: string) => `<section data-testid="codex-usage-card">${content}</section>`;
const line = (text: string) => `<p>${text}</p>`;
const labels = () => [...document.querySelectorAll(marker)].map(el => (el.querySelector('[data-wr-time]') ?? el).textContent);
const distances = () => [...document.querySelectorAll('[data-wr-distance]')].map(el => el.textContent);
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
let controller: Controller;
function start(html: string, target: string | undefined = 'UTC') {
  document.body.innerHTML = html;
  controller = observe(target);
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-07-01T23:20:00Z'));
});
afterEach(() => {
  controller?.stop();
  document.body.replaceChildren();
  vi.useRealTimers();
});

it('does not read chat or code text, even with a misleading card inside', async () => {
  const sample = card(line(absolute));
  document.body.innerHTML = `<main>${line(absolute)}<div role="alert">${absolute}</div>
    <article data-message-author-role="user">${sample}</article>
    <div data-testid="conversation-turn-12">${sample}</div>
    <div contenteditable>${sample}</div><div role="textbox">${sample}</div>
    <code>${sample}</code><pre>${sample}</pre>
    ${card(`<code>${absolute}</code><textarea>${absolute}</textarea><input value="${absolute}">
      <div class="markdown">${line(absolute)}</div><div data-message-id="synthetic">${line(absolute)}</div>`)}
    </main>`;
  const fail = () => { throw new Error('Blocked text was read'); };
  for (const el of document.querySelectorAll('article p, .markdown p, [data-message-id] p, code, textarea')) {
    Object.defineProperty(el, 'textContent', { get: fail });
    Object.defineProperty(el.firstChild!, 'nodeValue', { get: fail });
  }
  controller = observe();
  document.querySelector('article')!.insertAdjacentHTML('beforeend', sample);
  await flush();
  expect(labels()).toEqual([]);
});

it('keeps originals, uses only associated time elements, updates conflicts and removes stale labels', async () => {
  start(card(`<time datetime="2026-08-04T04:00Z"></time><p><span>Resets at </span><time datetime="2026-07-01T23:30Z">23:30</time></p>`));
  const row = document.querySelector('p')!;
  expect(row.textContent).toBe('Resets at 23:30');
  expect(row.nextElementSibling?.matches(marker)).toBe(true);
  expect(labels()).toEqual(['2026-07-01 23:30 · UTC (UTC+0)']);
  row.querySelector('time')!.setAttribute('datetime', '2026-07-01T23:45Z');
  await flush();
  expect(labels()).toEqual(['Conflicting times']);
  row.querySelector('time')!.firstChild!.nodeValue = '23:45';
  await flush();
  expect(labels()[0]).toContain('23:45');
  row.textContent = 'Unrelated';
  await flush();
  expect(labels()).toEqual([]);
});

it('deduplicates injection and responds only to changed cards', async () => {
  start(card(line(absolute)) + card(line('Resets at 9 PM')));
  expect(observe()).toBe(controller);
  expect(labels()).toEqual(['2026-07-01 23:30 · UTC (UTC+0)', 'Date or time zone missing']);
  const second = document.querySelectorAll('p')[1]!;
  const original = document.querySelector(marker);
  const read = vi.spyOn(second.firstChild!, 'nodeValue', 'get');
  const first = document.querySelector('p')!;
  for (let i = 0; i < 20; i++) first.textContent = absolute;
  await flush();
  expect(read).not.toHaveBeenCalled();
  expect(labels()).toHaveLength(2);
  expect(document.querySelector(marker)).toBe(original);
  original?.remove();
  await flush();
  expect(labels()).toHaveLength(2);
});

it('observes card addition, changes in eligibility and component cleanup', async () => {
  start('<div id="host"></div>');
  const host = document.getElementById('host')!;
  host.innerHTML = card(line('Resets in 10m'));
  await flush();
  expect(labels()).toHaveLength(1);
  host.className = 'markdown';
  await flush();
  expect(labels()).toHaveLength(0);
  host.className = '';
  await flush();
  expect(labels()).toHaveLength(1);
  host.innerHTML = '';
  await flush();
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(60_000);
  host.innerHTML = card(line('Resets in 10m'));
  await flush();
  expect(labels()[0]).toContain('23:31');
  host.firstElementChild!.removeAttribute('data-testid');
  await flush();
  expect(labels()).toHaveLength(0);
});

it('keeps estimates in two windows separate through redraw, reordering and remount', async () => {
  const window = (name: string, duration: string) =>
    `<div data-window="${name}" data-cycle="one"><h3>${name}</h3>${line('Resets in ' + duration)}</div>`;
  const weekly = window('weekly', '2h 15m');
  const short = window('5-hour', '10m');
  start(card(weekly + short));
  const before = labels();
  expect(before[0]).toContain('≈ 2026-07-02 01:35');
  expect(before[1]).toContain('≈ 2026-07-01 23:30');
  vi.advanceTimersByTime(90_000);
  document.querySelector('section')!.innerHTML = short + weekly;
  await flush();
  expect(labels()).toEqual([before[1], before[0]]);
  vi.advanceTimersByTime(30_000);
  document.body.innerHTML = card(weekly + window('5-hour', '8m'));
  await flush();
  expect(labels()).toEqual(before);
  vi.advanceTimersByTime(8 * 60000);
  expect(labels()).toEqual([before[0], 'Awaiting confirmation']);
  document.querySelectorAll('p')[1]!.textContent = 'Resets in 8m';
  await flush();
  expect(labels()[1]).toBe('Awaiting confirmation');
  document.querySelector('[data-window="5-hour"]')!.setAttribute('data-cycle', 'two');
  await flush();
  expect(labels()[1]).toContain('23:38');
});

it('supports separate windows identified by their headings and a bare alert', async () => {
  start(card(`<div data-testid="usage-window"><h3>5-hour limit</h3>${line('Resets in 4m')}</div>
    <div data-testid="usage-window"><h3>Weekly limit</h3>${line('Resets in 1h')}</div>`) +
    '<aside role="alert" data-testid="codex-limit-alert">额度将于 2026-12-19T20:00Z 重置</aside>');
  expect(labels()).toEqual(['≈ 2026-07-01 23:24 · UTC (UTC+0)', '≈ 2026-07-02 00:20 · UTC (UTC+0)',
    '2026-12-19 20:00 · UTC (UTC+0)']);
  controller.stop();
  expect(document.querySelector('aside')!.textContent).toBe('额度将于 2026-12-19T20:00Z 重置');
});

it('uses the new system zone on visibility change while respecting a manual zone', async () => {
  const detect = vi.spyOn(zones, 'systemZone').mockReturnValue('UTC');
  start(card(line(absolute)));
  controller.setZone(null);
  detect.mockReturnValue('Asia/Shanghai');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(labels()[0]).toContain('07-02 07:30 · Asia/Shanghai');
  controller.setZone('Europe/London');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(labels()[0]).toContain('07-02 00:30 · Europe/London');
  controller.setZone('CST');
  expect(labels()[0]).toContain('Asia/Shanghai');
});

it('ignores extension-authored subtrees and stops cleanly', async () => {
  start(card(line(absolute)));
  const label = document.querySelector(marker)!;
  label.innerHTML = card(line(absolute));
  await flush();
  expect(labels()).toHaveLength(1);
  controller.stop();
  document.body.innerHTML = card(line(absolute));
  await flush();
  expect(labels()).toHaveLength(0);
});

it('does not restart a surviving anonymous timer when a second row appears or leaves', async () => {
  start(card(line('Resets in 10m')));
  const before = labels()[0];
  vi.advanceTimersByTime(120_000);
  const section = document.querySelector('section')!;
  section.insertAdjacentHTML('afterbegin', line('Resets in 4h'));
  await flush();
  expect(labels()[1]).toBe(before);
  vi.advanceTimersByTime(60_000);
  section.firstElementChild!.remove();
  await flush();
  expect(labels()).toEqual([before]);
});

it('reuses a synchronous replacement even if a framework clones a prior label', async () => {
  start(card(line('Resets in 10m')));
  const before = labels();
  vi.advanceTimersByTime(120_000);
  const section = document.querySelector('section')!;
  section.replaceWith(section.cloneNode(true));
  await flush();
  expect(labels()).toEqual(before);
});

it('keeps two unmarked rows separate by window headings when the page redraws them', async () => {
  const short = '<div><h3>5-hour limit</h3><p>Resets in 10m</p></div>';
  const week = '<div><h3>Weekly limit</h3><p>Resets in 3h</p></div>';
  start(card(short + week));
  const before = labels();
  vi.advanceTimersByTime(120_000);
  document.querySelector('section')!.innerHTML = week + short;
  await flush();
  expect(labels()).toEqual(before.reverse());
});

it('refuses opposing source zones on one reset line', async () => {
  start(card('<p data-time-zone="Europe/London">Resets at <time data-time-zone="Asia/Shanghai">2026-07-01 23:30</time></p>'));
  expect(labels().some(value => value?.includes('UTC'))).toBe(false);
});

it('updates one row when a source zone is supplied, then removed', async () => {
  start(card(line('Resets at 2026-07-01 23:30')));
  const row = document.querySelector('p')!;
  expect(labels()[0]).toContain('missing');
  row.dataset.timeZone = 'Europe/London';
  await flush();
  expect(labels()[0]).toContain('22:30 · UTC');
  delete row.dataset.timeZone;
  await flush();
  expect(labels()[0]).toContain('missing');
});

it('recognizes an inline reset directly after a heading with a separate clock element', () => {
  start(card('<h3>Weekly limit</h3>Resets at <time datetime="2026-07-01T23:30Z">23:30</time>'));
  expect(labels()).toEqual(['2026-07-01 23:30 · UTC (UTC+0)']);
  expect(document.querySelector('time')!.nextElementSibling?.matches(marker)).toBe(true);
});

it('associates an adjacent label and time in a row without a whitespace text node', () => {
  start(card('<p><span>Resets at</span><time datetime="2026-07-01T23:30Z">23:30</time></p>'));
  expect(labels()).toEqual(['2026-07-01 23:30 · UTC (UTC+0)']);
  expect(document.querySelector('p')!.nextElementSibling?.matches(marker)).toBe(true);
});

it('shows the date and the time remaining in separate fields and keeps both live', async () => {
  start(card(line(absolute)) + card(line('额度将在 2小时 15分钟后重置')));
  const original = labels();
  expect(distances()).toEqual(['≈ 10m left', '还剩约 2 小时 15 分钟']);
  vi.advanceTimersByTime(60_000);
  expect(labels()).toEqual(original);
  expect(distances()).toEqual(['≈ 9m left', '还剩约 2 小时 14 分钟']);
  controller.setZone('Asia/Shanghai');
  expect(labels()[0]).toContain('07:30 · Asia/Shanghai (UTC+8)');
  expect(distances()[0]).toBe('≈ 9m left');
  document.querySelector('p')!.textContent = 'Resets at 9 PM';
  await flush();
  expect(distances()).toEqual(['还剩约 2 小时 14 分钟']);
  vi.advanceTimersByTime(134 * 60_000);
  expect(labels()[1]).toBe('待页面确认');
  expect(distances()).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});

it('handles a dated source with a bare resets prefix and updates elapsed time', () => {
  start(card(line('Resets 2026-07-01T21:20:00Z')));
  expect(labels()).toEqual(['2026-07-01 21:20 · UTC (UTC+0)']);
  expect(distances()).toEqual(['≈ 2h ago']);
});

it('stops showing time left at exact instants between minute ticks', () => {
  start(card(line('Resets at 2026-07-01T23:20:05Z')) +
    card(line('额度将于 2026-07-02 07:20:10 Asia/Shanghai 重置')));
  const original = labels();
  expect(distances()).toEqual(['< 1 min left', '还剩不到 1 分钟']);
  vi.advanceTimersByTime(5_000);
  expect(distances()).toEqual(['Reset time reached', '还剩不到 1 分钟']);
  vi.advanceTimersByTime(5_000);
  expect(distances()).toEqual(['< 1 min ago', '已到重置时刻']);
  vi.advanceTimersByTime(50_000);
  expect(distances()).toEqual(['< 1 min ago', '已过去不到 1 分钟']);
  expect(labels()).toEqual(original);
  expect(vi.getTimerCount()).toBe(1);
});
