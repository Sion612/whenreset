import { expect, it } from 'vitest';
import { describeDistance } from '../../src/core/distance';

it.each([
  [135 * 60_000, '还剩约 2 小时 15 分钟'],
  [59_999, '还剩不到 1 分钟'],
  [0, '已到重置时刻'],
  [-1, '已过去不到 1 分钟'],
  [-33 * 60_000, '已过去约 33 分钟'],
  [-3_600_000, '已过去约 1 小时'],
  [86_399_999, '还剩约 1 天'],
  [47.8 * 3_600_000, '还剩约 2 天'],
  [-(170 * 24 + 12) * 3_600_000, '已过去约 170 天 12 小时'],
])('describes a signed interval of %i ms', (ms, result) => {
  expect(describeDistance(ms)).toBe(result);
});
