import { isZone, preferenceKey, systemZone } from '../core/zones';

let zh = navigator.language.startsWith('zh');
const tr = (en: string, cn: string) => zh ? cn : en;
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const form = get<HTMLFormElement>('settings');
const automatic = get<HTMLInputElement>('auto');
const zone = get<HTMLInputElement>('zone');
const save = get<HTMLButtonElement>('save');
const status = get('status');
const device = systemZone();

function language() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  get('language').textContent = tr('中文', 'English');
  get('device').textContent = tr('Follow device time zone', '跟随系统时区');
  get('caption').textContent = tr('IANA time zone', 'IANA 时区');
  get('privacy').textContent = tr('Only your time zone is saved on this device.', '只在本机保存时区偏好。');
  get('preview').textContent = tr('Current time', '当前时间');
  save.textContent = tr('Save preference', '保存设置');
  get('tool').textContent = tr('Open reset calculator ↗', '打开重置时间换算器 ↗');
}
language();
get('language').onclick = () => {
  zh = !zh;
  language();
  get<HTMLAnchorElement>('tool').href = tr('tool.html#en', 'tool.html#zh');
  message('');
  preview();
};

for (const region of new Set(['UTC', device, ...Intl.supportedValuesOf('timeZone')])) {
  const option = document.createElement('option');
  option.value = region;
  get('regions').append(option);
}

function preview() {
  const value = automatic.checked ? device : zone.value.trim();
  if (!isZone(value)) {
    get('clock').textContent = '--:--';
    get('place').textContent = tr('Select a region', '请选择地区');
    return;
  }
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: value, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset',
  });
  const parts = formatter.formatToParts(new Date());
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  get('clock').textContent = part('hour') + ':' + part('minute');
  const offset = part('timeZoneName').replace('GMT', 'UTC');
  get('place').textContent = `${value} · ${offset === 'UTC' ? 'UTC+0' : offset}`;
}

function message(text: string, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
}

function setForm(value: unknown) {
  automatic.checked = !isZone(value);
  zone.disabled = automatic.checked;
  zone.value = isZone(value) ? value : device;
  preview();
}

let manual = '';
automatic.addEventListener('change', () => {
  message('');
  if (automatic.checked) {
    manual = zone.value;
    setForm(null);
  } else {
    zone.disabled = false;
    zone.value = manual;
    zone.focus();
    preview();
  }
});
zone.addEventListener('input', () => {
  message('');
  preview();
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  const value = zone.value.trim();
  if (!automatic.checked && !isZone(value)) {
    message(tr('Enter an IANA name such as Europe/London.', '请输入有效地区名，如 Europe/London。'), true);
    zone.focus();
    return;
  }
  save.disabled = true;
  try {
    if (automatic.checked) await chrome.storage.local.remove(preferenceKey);
    else await chrome.storage.local.set({ [preferenceKey]: value });
    message(tr('Saved on this device.', '已在本机保存。'));
  } catch {
    message(tr('Could not save. Try opening settings again.', '保存失败，请重新打开设置。'), true);
  } finally {
    save.disabled = false;
  }
});

chrome.storage.local.get(preferenceKey).then(data => {
  setForm(data[preferenceKey]);
  save.disabled = false;
  window.setInterval(preview, 10_000);
}, () => message(tr('Could not read settings.', '读取设置失败。'), true));
