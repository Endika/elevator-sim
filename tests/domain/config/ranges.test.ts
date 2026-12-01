import { isAtLeast, isNonNegative, isPositive, isShare, isWholeCount } from '@domain/config/ranges';
import { describe, expect, it } from 'vitest';

const INF = Number.POSITIVE_INFINITY;

describe('range predicates', () => {
  it.each([
    ['isPositive', isPositive, [0.001, 5], [0, -1, Number.NaN, INF]],
    ['isNonNegative', isNonNegative, [0, 5], [-0.001, Number.NaN, INF]],
    ['isShare', isShare, [0, 0.5, 1], [-0.001, 1.001, Number.NaN, INF]],
    ['isWholeCount', isWholeCount, [0, 3], [-1, 0.5, Number.NaN]],
  ] as const)('%s', (_name, predicate, accepted, rejected) => {
    for (const value of accepted) expect(predicate(value)).toBe(true);
    for (const value of rejected) expect(predicate(value)).toBe(false);
  });

  it('isAtLeast includes the minimum itself', () => {
    expect(isAtLeast(1, 1)).toBe(true);
    expect(isAtLeast(0.999, 1)).toBe(false);
    expect(isAtLeast(INF, 1)).toBe(false);
  });
});
