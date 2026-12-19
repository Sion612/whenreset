export interface Duration {
  kind: 'duration';
  ms: number;
  precision: number;
}

export interface Countdown {
  target: number;
  observedMs: number;
}

// State belongs to a single window and cycle. The page can shorten an estimate,
// but a late redraw or a coarsely rounded counter must never postpone it.
export function observeDuration(
  previous: Countdown | undefined,
  input: Duration,
  now: number,
): Countdown {
  const proposed = now + input.ms;
  if (!previous) return { target: proposed, observedMs: input.ms };
  if (now >= previous.target || input.ms === previous.observedMs) return previous;
  return {
    observedMs: input.ms,
    target: proposed < previous.target - input.precision ? proposed : previous.target,
  };
}
