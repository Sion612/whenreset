import {
  attributes, cardIdentity, excluded, findCards, findNearbyCard, isCard, own, readRows, roots, usagePage,
} from '../adapters/codex';
import { parseReset } from '../core/parse';
import { observeDuration } from '../core/countdown';
import { isZone, systemZone } from '../core/zones';
import { createLabel, paint, type Display } from './render';

interface Item extends Display {
  key: string;
  signature: string;
}
interface Card {
  parent: Element | null;
  identity: string;
  items: Map<ChildNode, Item>;
}
export interface Controller {
  setZone(value: unknown): void;
  stop(): void;
}

let active: Controller | undefined;

export function observe(preference?: unknown): Controller {
  if (active) return active;
  const cards = new Map<Element, Card>();
  const retired = new WeakSet<Node>();
  let override = isZone(preference) ? preference : undefined;
  let target = override ?? systemZone();
  let timeout: number | undefined;

  function forget(item: Item) {
    retired.add(item.label);
    item.label.remove();
  }

  function update(root: Element, prior: Card | undefined, now: number) {
    const rows = readRows(root);
    const items: Card['items'] = new Map();
    const counts = new Map<string, number>();
    const byWindow = new Map<string, Item | null>();
    const previousLabels = new Set<HTMLSpanElement>();
    for (const row of rows) counts.set(row.key, 1 + (counts.get(row.key) ?? 0));
    prior?.items.forEach(item => {
      byWindow.set(item.key, byWindow.has(item.key) ? null : item);
      previousLabels.add(item.label);
    });
    for (const { anchor, notice, key } of rows) {
      // Surviving nodes retain their own clocks even if siblings appear/disappear.
      // Transfer between different nodes only for a unique window and cycle.
      const sameNode = prior?.items.get(anchor);
      const previous = sameNode?.key === key ? sameNode :
        counts.get(key) === 1 ? byWindow.get(key) : undefined;
      const signature = JSON.stringify(notice);
      const parsed = previous?.signature === signature ? previous.parsed : parseReset(notice, now);
      if (!parsed) continue;
      const sibling = anchor.nextSibling;
      const cloned = sibling instanceof HTMLSpanElement &&
        sibling.matches('[data-whenreset=""][data-status][dir="ltr"]') && !previousLabels.has(sibling);
      const item: Item = {
        key, parsed, signature,
        countdown: parsed.kind === 'duration' ? observeDuration(previous?.countdown, parsed, now) : undefined,
        label: cloned ? sibling : previous?.label ?? createLabel(),
        chinese: /[\u4e00-\u9fff]/.test(notice.text),
      };
      items.set(anchor, item);
      previousLabels.delete(item.label);
      paint(item, target, now);
      if (anchor.nextSibling !== item.label) anchor.after(item.label);
    }
    prior?.items.forEach(item => { if (previousLabels.has(item.label)) forget(item); });
    cards.set(root, { parent: root.parentElement, identity: cardIdentity(root), items });
  }

  function schedule() {
    window.clearTimeout(timeout);
    if (document.hidden) return;
    const now = Date.now();
    let next = Infinity;
    for (const { items } of cards.values()) {
      for (const item of items.values()) {
        const status = item.label.dataset.status;
        if (status !== 'estimate' && status !== 'exact') continue;
        // Use one shared minute boundary. Frequent mutations cannot delay it.
        next = Math.min(next, now + 60_000 - now % 60_000);
        if (item.countdown) next = Math.min(next, item.countdown.target);
      }
    }
    if (Number.isFinite(next)) {
      timeout = window.setTimeout(repaint, Math.max(0, Math.min(2_147_483_647, next - now)));
    }
  }

  function repaint() {
    target = override ?? systemZone();
    const now = Date.now();
    for (const { items } of cards.values()) items.forEach(item => paint(item, target, now));
    schedule();
  }

  function reconcile(dirty: Set<Element>) {
    if (!dirty.size) return;
    const now = Date.now();
    const removed = new Set<Card>();
    for (const root of dirty) {
      if (isCard(root)) continue;
      const card = cards.get(root);
      if (card) removed.add(card);
      cards.delete(root);
      dirty.delete(root);
    }
    // Carry state across a synchronous one-for-one remount only. Detached
    // components have no global cache and no state survives the next batch.
    for (const root of dirty) {
      let prior = cards.get(root);
      if (!prior && removed.size) {
        const sameSlot = (card: Card) =>
          card.parent === root.parentElement && card.identity === cardIdentity(root);
        const matches = [...removed].filter(sameSlot);
        const peers = [...dirty].filter(other => other.parentElement === root.parentElement &&
          cardIdentity(other) === cardIdentity(root));
        if (matches.length === 1 && peers.length === 1) {
          prior = matches[0]!;
          removed.delete(prior);
        }
      }
      update(root, prior, now);
    }
    for (const card of removed) card.items.forEach(forget);
    schedule();
  }

  let inUsage = usagePage();
  function routeChanged() {
    if (inUsage === usagePage()) return;
    inUsage = !inUsage;
    const dirty = new Set([...cards.keys()].filter(root => !root.matches(roots)));
    if (inUsage) findCards(document, dirty);
    reconcile(dirty);
  }

  const observer = new MutationObserver(records => {
    routeChanged();
    const dirty = new Set<Element>();
    for (const record of records) {
      const el = record.target instanceof Element ? record.target : record.target.parentElement;
      if (!el || el.closest(own)) continue;
      if (record.type === 'childList') {
        const added = [...record.addedNodes].filter(n => !(n instanceof Element && n.matches(own)));
        const removed = [...record.removedNodes].filter(n => !retired.has(n));
        if (!added.length && !removed.length) continue;
        for (const part of removed) {
          if (!(part instanceof Element)) continue;
          for (const root of cards.keys()) if (part.contains(root)) dirty.add(root);
        }
        if (el.closest(excluded)) continue;
        for (const node of added) if (node instanceof Element) findCards(node, dirty);
      } else if (record.type === 'attributes') {
        if (record.attributeName === 'class' &&
            el.classList.contains('markdown') === (record.oldValue ?? '').split(/\s+/).includes('markdown')) {
          continue;
        }
        // A parent can become a chat region or a hidden region after injection.
        if (!['datetime', 'data-cycle', 'data-time-zone', 'data-window'].includes(record.attributeName!)) {
          for (const root of cards.keys()) if (el.contains(root)) dirty.add(root);
          findCards(el, dirty);
        }
      } else if (el.closest(excluded)) continue;
      const root = el.closest(roots) ?? [...cards.keys()].find(card => card.contains(el)) ?? findNearbyCard(el);
      if (root) dirty.add(root);
    }
    reconcile(dirty);
  });

  const initial = new Set<Element>();
  findCards(document, initial);
  reconcile(initial);
  observer.observe(document, {
    subtree: true, childList: true, characterData: true,
    attributes: true, attributeOldValue: true, attributeFilter: attributes,
  });
  function onVisible() {
    if (document.visibilityState === 'visible') {
      routeChanged();
      repaint();
    }
    else window.clearTimeout(timeout);
  }
  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  navigation?.addEventListener('currententrychange', routeChanged);
  window.addEventListener('popstate', routeChanged);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pageshow', repaint);
  active = {
    setZone(value) {
      override = isZone(value) ? value : undefined;
      repaint();
    },
    stop() {
      observer.disconnect();
      navigation?.removeEventListener('currententrychange', routeChanged);
      window.removeEventListener('popstate', routeChanged);
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', repaint);
      for (const { items } of cards.values()) items.forEach(forget);
      cards.clear();
      active = undefined;
    },
  };
  return active;
}
