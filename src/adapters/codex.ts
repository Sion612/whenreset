import { phrase, type Notice } from '../core/parse';

// Preview contracts only. Never use a generic dialog, alert, heading or phrase
// as the entry point. Keep new site selectors here and pair them with fixtures.
export const roots = [
  '[data-testid="codex-usage-panel"]',
  '[data-testid="codex-usage-card"]',
  '[role="alert"][data-testid="codex-limit-alert"]',
  '[role="region"][aria-label="Codex usage"]',
  '[role="region"][aria-label="Codex 用量"]',
].join(',');

export const own = '[data-whenreset]';
export const excluded = [
  own, 'article', '[role="article"]', '[data-message-author-role]', '[data-message-id]', '[data-turn]',
  '[data-testid^="conversation-turn"]', '[data-testid="conversation"]', '.markdown',
  '[role="log"]', '[role="textbox"]', '[contenteditable]', 'form', 'input', 'textarea',
  'select', 'button', 'pre', 'code', 'kbd', 'samp', 'script', 'style', 'template',
  'noscript', 'iframe', 'svg', '[hidden]', '[aria-hidden="true"]',
].join(',');

export const attributes = [
  'datetime', 'data-time-zone', 'data-window', 'data-cycle', 'data-testid',
  'role', 'aria-label', 'data-message-author-role', 'data-message-id', 'data-turn',
  'class', 'contenteditable', 'hidden', 'aria-hidden', 'data-slot',
];
const windows = '[data-window],[data-testid="usage-window"],[data-testid="usage-limit-card"]';
const headings = 'h2,h3,h4,h5,h6,[role="heading"]';
const inline = 'span,time,b,strong,i,em,small,bdi,abbr';
const surface = 'main,[role="main"]';
const meter = 'progress,meter,[role="progressbar"],[role="meter"],[data-slot="progress"],[data-testid="usage-progress"]';
const evidence = meter + ',time[datetime]';
const quotaTitle = /^(?:5[- ‑–]?hours?(?: (?:usage )?(?:window|limit))?|weekly(?: (?:usage )?(?:window|limit))?|code reviews?(?: (?:usage )?limit)?|(?:5\s*小时|每周|周|代码审查|代码审核)(?:使用|用量)?(?:窗口|限额|额度|限制|上限|用量|使用量)?)$/i;

export function usagePage() {
  return location.origin === 'https://chatgpt.com' &&
    /^\/codex\/(?:settings\/)?usage\/?$/.test(location.pathname);
}

// Only consider a heading beside an actual meter or time on the dedicated
// usage route. Reject multi-window ancestors and unrelated page sections.
function quotaHeading(container: Element): string {
  const first = container.firstElementChild;
  if (!first || first.closest(excluded)) return '';
  let heading: Element | null = first;
  for (let depth = 0; heading && depth < 3; depth++) {
    if (heading.matches(excluded) || heading.matches(roots) || heading.matches(evidence)) break;
    if (heading.matches(headings) || heading.children.length === 0) {
      const title = readLine(heading)?.text.replace(/\s+/g, ' ');
      return title && quotaTitle.test(title) ? title.toLowerCase() : '';
    }
    heading = heading.firstElementChild;
  }
  return '';
}

function cardForSignal(signal: Element): Element | null {
  if (signal.closest(excluded) || signal.closest(roots) || !signal.closest(surface)) return null;
  let region = signal.parentElement;
  for (let depth = 0; region && depth < 5; depth++, region = region.parentElement) {
    if (region.matches(surface) || region.matches('body,html,nav,aside')) break;
    if (!region.matches('section,li,div,[role="region"],[role="group"]')) continue;
    if (region.querySelectorAll(meter).length > 1 || region.querySelectorAll('time[datetime]').length > 1) break;
    if (quotaHeading(region)) return region;
  }
  return null;
}

// A label may arrive after the meter or change in place. Only look around the
// changed element, never read page-wide text to discover a new card.
export function findNearbyCard(start: Element): Element | null {
  if (!usagePage() || start.closest(excluded) || !start.closest(surface)) return null;
  let parent: Element | null = start;
  for (let depth = 0; parent && depth < 5 && !parent.matches(surface); depth++, parent = parent.parentElement) {
    const signal = parent.querySelector(evidence);
    if (!signal) continue;
    const card = cardForSignal(signal);
    if (card?.contains(start)) return card;
  }
  return null;
}

export interface Row {
  anchor: ChildNode;
  notice: Notice;
  key: string;
}

export function isCard(element: Element): boolean {
  if (!element.isConnected || element.closest(excluded)) return false;
  if (element.matches(roots)) return true;
  return usagePage() && [...element.querySelectorAll(evidence)].some(signal => cardForSignal(signal) === element);
}

export function findCards(start: Document | Element, found: Set<Element>): void {
  if (start instanceof Element) {
    if (start.closest(excluded)) return;
    if (start.matches(roots)) found.add(start);
  }
  for (const card of start.querySelectorAll(roots)) {
    if (isCard(card)) found.add(card);
  }
  if (!usagePage()) return;
  const signals = [...start.querySelectorAll(evidence)];
  if (start instanceof Element && start.matches(evidence)) signals.unshift(start);
  for (const signal of signals) {
    const card = cardForSignal(signal);
    if (card) found.add(card);
  }
}

// Only read bounded inline runs inside confirmed cards. Don't read an ancestor's
// textContent: it could include a message, a second window or our own label.
function readLine(node: Element): Notice | null {
  let text = '';
  const dateTimes: string[] = [];
  const zones = new Set<string>();
  function append(element: Element): boolean {
    if (element.matches('time[datetime]')) dateTimes.push(element.getAttribute('datetime')!);
    const zone = element.getAttribute('data-time-zone');
    if (zone) zones.add(zone);
    for (const part of element.childNodes) {
      if (part.nodeType === Node.TEXT_NODE) {
        if ((part as Text).length + text.length > 240) return false;
        text += part.nodeValue;
      } else if (part instanceof Element) {
        if (part.matches(own) || part.matches('svg,[aria-hidden="true"]')) continue;
        // A compact window may have a heading followed by an unwrapped prompt.
        if (element === node && !text.trim() && part.matches(headings)) continue;
        // Flex layouts can separate the label and clock without a text space.
        if (part.matches('time') && /resets?(?: (?:at|on|in))?$/i.test(text)) text += ' ';
        if (part.matches(excluded) || part.matches(roots) || part.matches(windows) ||
            !part.matches(inline) || !append(part)) return false;
      }
    }
    return true;
  }
  if (!append(node) || zones.size > 1) return null;
  const [zone] = zones;
  return { text: text.trim(), dateTimes, ...(zone ? { zone } : {}) };
}

function titleKey(scope: Element): string {
  const explicit = scope.getAttribute('data-window');
  if (explicit) return explicit;
  for (const child of scope.children) {
    if (!child.matches(headings) || child.matches(excluded)) continue;
    const title = readLine(child)?.text;
    if (title && /^(?:5[- ]hours?|weekly|code review|5\s*小时|每周|周限额|代码审查)/i.test(title)) {
      return title.toLowerCase().slice(0, 64);
    }
  }
  return '';
}

export function readRows(root: Element): Row[] {
  const rows: Row[] = [];
  function visit(element: Element, scope: Element, source: string | null, cycle: string | null) {
    if (element !== root && element.matches(roots)) return;
    if (element.matches(excluded) || element.matches(headings)) return;
    if (element.matches(windows) || titleKey(element)) scope = element;
    source = element.getAttribute('data-time-zone') ?? source;
    cycle = element.getAttribute('data-cycle') ?? cycle;
    const notice = readLine(element);
    if (notice && phrase(notice.text) &&
        (notice.text.match(/\bresets?\b|重置/gi)?.length ?? 0) === 1) {
      if (!notice.zone && source) notice.zone = source;
      // Keep even a bare text-only alert's marker inside its confirmed container.
      const anchor = element === scope
        ? [...element.childNodes].reverse().find(n => !(n instanceof Element && n.matches(own)))
        : element;
      // A reused row can change quotas via a wrapped title. Keep this
      // fallback local to the row so a reordered panel keeps its identity.
      const windowKey = titleKey(scope) || quotaHeading(scope);
      if (anchor) rows.push({ anchor, notice, key: JSON.stringify([windowKey, cycle]) });
      return;
    }
    for (const child of element.children) visit(child, scope, source, cycle);
  }
  visit(root, root, null, null);
  return rows;
}

export function cardIdentity(root: Element): string {
  return JSON.stringify([root.getAttribute('data-testid') ?? root.getAttribute('aria-label'),
    titleKey(root) || (root.matches(roots) ? '' : quotaHeading(root))]);
}
