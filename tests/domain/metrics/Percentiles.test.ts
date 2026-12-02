import { percentile, standardDeviation } from '@domain/metrics/Percentiles';
import { describe, expect, it } from 'vitest';

describe('percentiles', () => {
  it.each([-0.1, 1.1])('rejects the fraction %s', (p) => {
    expect(() => percentile([1, 2], p)).toThrow(`Percentile must be between 0 and 1; got ${p}.`);
  });

  it('accepts the two ends of the range', () => {
    expect(percentile([5, 1, 3], 0)).toBe(1);
    expect(percentile([5, 1, 3], 1)).toBe(5);
  });

  it('is undefined for no values, whatever the fraction', () => {
    expect(percentile([], 0.5)).toBeNaN();
    expect(percentile([], 95)).toBeNaN();
  });
});

describe('spread', () => {
  it('computes the sample standard deviation', () => {
    // Hand-computed: mean 4, deviations -2,-1,0,1,2, sum of squares 10, /4 = 2.5, sqrt = 1.5811
    expect(standardDeviation([2, 3, 4, 5, 6])).toBeCloseTo(1.5811388, 6);
  });

  it('is undefined for a single seed, rather than zero', () => {
    expect(standardDeviation([5])).toBeNaN();
    expect(standardDeviation([])).toBeNaN();
  });

  it('can be taken from two seeds', () => {
    expect(standardDeviation([2, 4])).toBeCloseTo(Math.SQRT2, 12);
  });
});
