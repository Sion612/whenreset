// Use elapsed time between instants, independent of the displayed zone or DST.
export function describeDistance(remainingMs: number, chinese = true): string {
  if (remainingMs === 0) return chinese ? '已到重置时刻' : 'Reset time reached';
  const direction = remainingMs > 0 ? '还剩' : '已过去';
  const elapsed = Math.abs(remainingMs);
  if (elapsed < 60_000) {
    if (chinese) return direction + '不到 1 分钟';
    return remainingMs > 0 ? '< 1 min left' : '< 1 min ago';
  }

  const minutes = Math.round(elapsed / 60_000);
  const long = minutes >= 24 * 60;
  const units = long ? Math.round(elapsed / 3_600_000) : minutes;
  const base = long ? 24 : 60;
  const major = Math.floor(units / base);
  const minor = units % base;
  const parts = [];
  if (major) parts.push(major + (chinese ? (long ? ' 天' : ' 小时') : (long ? 'd' : 'h')));
  if (minor) parts.push(minor + (chinese ? (long ? ' 小时' : ' 分钟') : (long ? 'h' : 'm')));
  if (!chinese) return `≈ ${parts.join(' ')} ${remainingMs > 0 ? 'left' : 'ago'}`;
  return `${direction}约 ${parts.join(' ')}`;
}
