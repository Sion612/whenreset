// Reject abbreviations and bare offsets even if an ICU implementation accepts them.
export function isZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 96 ||
      !/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}

export function systemZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export const preferenceKey = 'timeZone';
