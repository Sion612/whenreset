import { Temporal } from '@js-temporal/polyfill';
import { isZone } from './zones';

export type Absolute = { kind: 'absolute'; instant: Temporal.Instant };
export type Regional = { kind: 'regional'; wall: string; zone: string };
export type Moment = Absolute | Regional;

export function resolveInstant(input: Moment): Temporal.Instant | null {
  if (input.kind === 'absolute') return input.instant;
  if (!isZone(input.zone)) return null;
  try {
    return Temporal.PlainDateTime.from(input.wall, { overflow: 'reject' })
      .toZonedDateTime(input.zone, { disambiguation: 'reject' })
      .toInstant();
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

export function utcOffset(offset: string): string {
  return 'UTC' + offset.replace(/^([+-])0/, '$1').replace(/^[+-]\d+:00$/, v => v.slice(0, -3));
}

export function formatReset(instant: Temporal.Instant, target: string): string {
  const local = instant.toZonedDateTimeISO(target);
  const date = local.toPlainDate().toString();
  const time = local.toPlainTime().toString({ smallestUnit: 'minute' });
  return `${date} ${time} · ${target} (${utcOffset(local.offset)})`;
}
