import { mean, percentile, standardDeviation } from '@domain/metrics/Percentiles';
import { describe, expect, it } from 'vitest';

describe('percentiles', () => {
  it('matches hand-computed nearest-rank values', () => {
    const values = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    expect(percentile(values, 0.5)).toBe(50);
    expect(percentile(values, 0.9)).toBe(90);
    expect(percentile(values, 0.95)).toBe(100);
  });

  it('does not care about input order', () => {
    expect(percentile([50, 10, 30], 0.5)).toBe(30);
  });

  it('returns the single value for a one-element sample', () => {
    expect(percentile([7], 0.95)).toBe(7);
  });

  it.each([-0.1, 1.1, 95])('rejects the fraction %s', (p) => {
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

  it('averages', () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5);
    expect(mean([])).toBeNaN();
  });
});
