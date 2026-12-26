// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://chatgpt.com/codex/settings/usage"}
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { observe, type Controller } from '../../src/content/observe';

const prompt = '<p>Resets in 2h 15m</p>';
const five = '<section><h3>5-hour usage limit</h3><div role="progressbar" aria-valuenow="72"></div>' + prompt + '</section>';
const week = '<section><div><strong>每周用量上限</strong></div><progress value="32" max="100"></progress>' +
  '<p>额度将于 2026-12-19T20:00Z 重置</p></section>';
const labels = () => [...document.querySelectorAll('[data-whenreset]')].map(el => el.textContent);
let controller: Controller;
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
function start(html: string) {
  document.body.innerHTML = '<main>' + html + '</main>';
  controller = observe('Asia/Shanghai');
}
beforeEach(() => {
  history.replaceState(null, '', '/codex/settings/usage');
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-19T12:00:00Z'));
});
afterEach(() => {
  controller.stop();
  document.body.replaceChildren();
  vi.useRealTimers();
});

it('associates semantic, unmarked cards separately, including before and after removal of evidence', async () => {
  start(five + week);
  expect(labels()).toHaveLength(2);
  expect(labels()[0]).toContain('22:15 · Asia/Shanghai (UTC+8)');
  expect(labels()[1]).toContain('2026-12-20 04:00');
  document.querySelector('h3')!.firstChild!.nodeValue = 'Server availability';
  await flush();
  expect(labels()).toHaveLength(1);
  document.querySelector('h3')!.textContent = '5 小时使用限额';
  await flush();
  expect(labels()).toHaveLength(2);
  document.querySelector('progress')!.remove();
  await flush();
  expect(labels()).toHaveLength(1);
  document.querySelector('section p')!.textContent = 'Resets in 9m';
  await flush();
  expect(labels()[0]).toContain('20:09');
});

it('detects a late meter and a window with only a labeled time as evidence', async () => {
  start('<div><h3>Weekly limit</h3>' + prompt + '</div>');
  expect(labels()).toEqual([]);
  document.querySelector('h3')!.insertAdjacentHTML('afterend','<div data-slot="progress"></div>');
  await flush();
  expect(labels()[0]).toContain('22:15');
  document.querySelector('main')!.insertAdjacentHTML('beforeend',
    '<section><h3>Code review</h3><p><svg></svg>Resets at <time datetime="2026-12-19T18:25Z">18:25</time></p></section>');
  await flush();
  expect(labels()[1]).toContain('2026-12-20 02:25');
});

it.each([
  { kind: 'inferred', attribute: '' },
  { kind: 'explicit', attribute: 'data-testid="codex-usage-card"' },
])('keeps wrapped quota titles distinct on a reused $kind card', async ({ attribute }) => {
  const card = `<section ${attribute}><div><strong>5-hour limit</strong></div>` +
    '<progress></progress><p>Resets in 10m</p></section>';
  start(card + '<article>' + card + '</article>');
  expect(labels()).toHaveLength(1);
  expect(labels()[0]).toContain('20:10');
  vi.advanceTimersByTime(60_000);
  const section = document.querySelector('section')!;
  section.querySelector('strong')!.textContent = 'Weekly limit';
  section.querySelector('p')!.textContent = 'Resets in 3h';
  await flush();
  expect(labels()).toHaveLength(1);
  expect(labels()[0]).toContain('23:01');
  vi.advanceTimersByTime(60_000);
  section.replaceWith(section.cloneNode(true));
  await flush();
  expect(labels()).toHaveLength(1);
  expect(labels()[0]).toContain('23:01');
});

it('never activates on a different route and removes inferred roots on navigation', async () => {
  history.replaceState(null, '', '/c/not-a-session');
  start(five);
  expect(labels()).toEqual([]);
  history.pushState(null, '', '/codex/settings/usage?tab=limits');
  window.dispatchEvent(new PopStateEvent('popstate'));
  await flush();
  expect(labels()).toHaveLength(1);
  history.pushState(null, '', '/codex');
  window.dispatchEvent(new PopStateEvent('popstate'));
  await flush();
  expect(labels()).toEqual([]);
});

it('requires independent evidence and does not read messages even on the usage route', async () => {
  start('<section><h3>Other service</h3><progress></progress>' + prompt +
    '</section><div role="alert">' + prompt + '</div><section><h3>Weekly limit</h3>' + prompt + '</section>');
  expect(labels()).toEqual([]);
  const blocked = document.createElement('article');
  blocked.dataset.messageAuthorRole = 'user';
  blocked.innerHTML = five;
  const read = vi.spyOn(blocked.querySelector('h3')!.firstChild!, 'nodeValue', 'get');
  document.querySelector('main')!.append(blocked);
  await flush();
  expect(read).not.toHaveBeenCalled();
  expect(labels()).toEqual([]);
});

it('never creates two labels when an explicit card contains a recognized heading and meter', async () => {
  start('<section data-testid="codex-usage-panel">' + five + '</section>');
  expect(labels()).toHaveLength(1);
  vi.advanceTimersByTime(61_000);
  document.querySelector('section section')!.outerHTML = five;
  await flush();
  expect(labels()).toHaveLength(1);
  expect(labels()[0]).toContain('22:15');
});
