import { observe } from './observe';
import { preferenceKey } from '../core/zones';

// An isolated content-script world can survive multiple SPA navigations.
const world = globalThis as typeof globalThis & { __whenResetStarted?: boolean };
if (!world.__whenResetStarted) {
  world.__whenResetStarted = true;
  const view = observe();
  let changed = false;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[preferenceKey]) {
      changed = true;
      view.setZone(changes[preferenceKey].newValue);
    }
  });
  chrome.storage.local.get(preferenceKey).then(data => {
    if (!changed) view.setZone(data[preferenceKey]);
  }, () => console.warn('WhenReset: using the system time zone. Preference unavailable.'));
}
