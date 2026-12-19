import { Temporal } from '@js-temporal/polyfill';
import { city, get, hm, t, text } from './locale';
import { utcOffset } from '../core/convert';
import { resolveAnnouncement, type Announcement } from './announcement';

const options = ['try-post','try-yesterday','try-today'].map(key => get<HTMLButtonElement>(key));
export function dateShortcuts(choose: (date: string) => void) {
  for (const button of options) {
    button.onclick = () => {
      if (button.value) choose(button.value);
    };
  }
  return (note: Announcement, zone: string, target: string, now: number, posted: Temporal.Instant | null, chosen: string) => {
    const today = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(zone).toPlainDate();
    const choices = [
      {name:t('发帖当天','Post day'), date:posted?.toZonedDateTimeISO(zone).toPlainDate()},
      {name:t('昨天','Yesterday'), date:posted ? null : today.subtract({days:1})},
      {name:t('今天','Today'), date:posted ? null : today},
    ];
    get('date-choices').hidden = false;
    const from = note.zone === zone && note.zoneHint ? note.zoneHint :
      /^[+-]/.test(zone) ? utcOffset(zone) : city(zone);
    text(get('trial-label'), t('试算 · ', 'Try · ') + from + ' → ' + city(target));
    for (const [index,button] of options.entries()) {
      const {date, name} = choices[index]!;
      button.hidden = !date;
      button.value = date?.toString() ?? '';
      if (!date) continue;
      button.setAttribute('aria-pressed',String(chosen === button.value));
      const dateLabel = posted ? date.toString() : t(date.month + '/' + date.day,
        date.toLocaleString('en-GB',{day:'numeric',month:'short'}));
      const resolved = resolveAnnouncement(note,date.toString(),zone);
      let sample = '';
      if (!('error' in resolved)) {
        const local = resolved.instant.toZonedDateTimeISO(target);
        const shift = date.until(local.toPlainDate()).days;
        const delta = shift ? ' (' + (shift > 0 ? '+' : '') + shift + t('天','d') + ')' : '';
        sample = ' → ' + hm(local) + delta;
      }
      text(button, name + ' ' + dateLabel + sample);
    }
  };
}
