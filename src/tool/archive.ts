import { plainText, type Archive, type PublicNotice } from './feed';
import { field, get, stamp, t, text, zh } from './locale';

export function recordType(record: PublicNotice) {
  return record.type === 'banked' ? t('额外重置机会', 'Banked reset') :
    record.type === 'regular' ? t('常规重置', 'Regular reset') : t('重置记录', 'Reset entry');
}

type SearchRow = { element: HTMLButtonElement; value: string; date: string; link: string };

function postKey(input: string) {
  return /^https:\/\/(?:(?:www|mobile)\.)?(?:x|twitter)\.com\/([a-z0-9_]{1,20}\/status\/\d{1,24})\/?(?:[?#]\S*)?$/i
    .exec(input)?.[1]?.toLowerCase();
}

function matcher(query: string) {
  const key = postKey(query);
  if (key) return (row: SearchRow) => row.link === key;
  // Filter by the displayed local day. Month/day without a year is only
  // interpreted as a date if the Chinese month marker removes ambiguity.
  const normalized = query.replace(/\s+/g,'');
  const date = /^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日?$/.exec(normalized) ??
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(normalized);
  if (date) {
    const suffix = (date[1] ?? '') + '-' + date[2]!.padStart(2,'0') + '-' + date[3]!.padStart(2,'0');
    return (row: SearchRow) => row.date.endsWith(suffix);
  }
  return (row: SearchRow) => row.value.includes(query);
}

// Search the received public records only. The query never enters the client.
export function createArchive(load: () => void, choose: (record: PublicNotice) => void) {
  const dialog = get<HTMLDialogElement>('archive-dialog');
  const search = field('archive-search');
  const list = get('archive-list');
  const summary = get('archive-summary');
  const refresh = get<HTMLButtonElement>('archive-refresh');
  const open = get<HTMLButtonElement>('archive-open');
  const note = get('archive-notice');
  let archive: Archive | null = null;
  let displayZone = '';
  let lastKey = '';
  let rows: SearchRow[] = [];
  let busy = false;

  function filter() {
    const query = plainText(search.value).toLowerCase();
    const matches = matcher(query);
    let count = 0;
    for (const row of rows) {
      row.element.hidden = !matches(row);
      if (!row.element.hidden) count++;
    }
    list.scrollTop = 0;
    if (busy) text(summary,t('正在读取历史…','Loading history…'));
    else if (count) text(summary, t('找到 ','Showing ') + count + ' / ' + rows.length + ' · ' + displayZone);
    else text(summary, query ? t('没有匹配项，试试日期或原帖关键词。','No matches. Try a date or a keyword.') :
      t('暂无历史记录', 'No records available'));
  }

  function makeRow(record: PublicNotice) {
    const element = document.createElement('button');
    element.className = 'archive-row';
    element.type = 'button';
    const heading = document.createElement('strong');
    const body = document.createElement('span');
    const when = stamp(record.announced.toZonedDateTimeISO(displayZone));
    const kind = recordType(record);
    text(heading, when + ' · ' + kind);
    text(body, plainText(zh && record.translation ? record.translation : record.text));
    element.append(heading,body);
    element.onclick = () => {
      dialog.close();
      choose(record);
    };
    const value = plainText([when, record.announced.toString(), kind, record.id, record.link, record.text,
      record.translation].join(' ')).toLowerCase();
    return {element,value,date:when.slice(0,10),link:postKey(record.link) ?? ''};
  }

  function rebuild() {
    rows = (archive?.entries ?? []).map(makeRow);
    list.replaceChildren(...rows.map(row => row.element));
    filter();
  }

  open.hidden = false;
  open.onclick = () => {
    dialog.showModal();
    search.focus();
    if (!archive && !refresh.disabled) load();
    else filter();
  };
  refresh.onclick = load;
  search.oninput = filter;
  dialog.addEventListener('keydown', event => {
    // A focused search field otherwise consumes the first Escape keystroke.
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      dialog.close();
    }
  });
  get('archive-close').onclick = () => dialog.close();

  return function paint(value: Archive | null, zone: string, loading: boolean, blocked: boolean, error: string) {
    search.placeholder = t('搜索原文、日期或原帖链接', 'Search text, date or post link');
    refresh.disabled = loading || blocked;
    const key = [zone,zh].join('/');
    const changed = value !== archive || lastKey !== key;
    const busyChanged = loading !== busy;
    busy = loading;
    displayZone = zone;
    archive = value;
    lastKey = key;
    if (changed) rebuild();
    else if (busyChanged) filter();
    const asOf = value ? t('数据时间 ','Data as of ') + stamp(value.updated.toZonedDateTimeISO(zone)) : '';
    const disclosure = t('仅含来源收录的重置记录。搜索在本机完成。', 'Only indexed reset records are included. Search stays on this device.');
    const old = value?.stale ? t('旧缓存，仅供核对。', 'Cached records for reference.') : '';
    const skipped = value?.skipped ? t('已跳过 ' + value.skipped + ' 条无效或重复记录。',
      'Skipped ' + value.skipped + ' invalid or duplicate records.') : '';
    text(note, [error,old,asOf,skipped,disclosure].filter(Boolean).join(' '));
    note.classList.toggle('warning', !!error);
  };
}
