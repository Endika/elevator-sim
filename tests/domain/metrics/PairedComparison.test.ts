import { comparePaired } from '@domain/metrics/PairedComparison';
import { describe, expect, it } from 'vitest';

describe('paired comparison', () => {
  const seeds = 30;
  const baseline = Array.from({ length: seeds }, (_, i) => 40 + (i % 5));

  it('calls a consistent improvement better', () => {
    const candidate = baseline.map((value) => value - 10);
    const result = comparePaired(
      'waitMean',
      { name: 'a', values: baseline },
      { name: 'b', values: candidate },
      true,
    );
    expect(result.verdict).toBe('better');
    expect(result.meanDifference).toBeCloseTo(-10, 6);
    expect(result.ci95[1]).toBeLessThan(0);
  });

  it('calls a consistent regression worse', () => {
    const candidate = baseline.map((value) => value + 10);
    const result = comparePaired(
      'waitMean',
      { name: 'a', values: baseline },
      { name: 'b', values: candidate },
      true,
    );
    expect(result.verdict).toBe('worse');
  });

  it('refuses to crown a winner when the difference straddles zero', () => {
    const candidate = baseline.map((value, i) => value + (i % 2 === 0 ? 6 : -6));
    const result = comparePaired(
      'waitMean',
      { name: 'a', values: baseline },
      { name: 'b', values: candidate },
      true,
    );
    expect(result.verdict).toBe('indistinguishable');
    expect(result.ci95[0]).toBeLessThanOrEqual(0);
    expect(result.ci95[1]).toBeGreaterThanOrEqual(0);
  });

  it('calls two identical algorithms indistinguishable', () => {
    const result = comparePaired(
      'waitMean',
      { name: 'a', values: baseline },
      { name: 'b', values: [...baseline] },
      true,
    );
    expect(result.verdict).toBe('indistinguishable');
    expect(result.meanDifference).toBe(0);
  });

  it('reverses the meaning of better for a metric where more is good', () => {
    const candidate = baseline.map((value) => value + 10);
    const result = comparePaired(
      'deliveredPercentPer5Min',
      { name: 'a', values: baseline },
      { name: 'b', values: candidate },
      false,
    );
    expect(result.verdict).toBe('better');
  });

  it('gives the same interval every time it is asked', () => {
    const candidate = baseline.map((value, i) => value - (i % 3));
    const once = comparePaired(
      'waitMean',
      { name: 'a', values: baseline },
      { name: 'b', values: candidate },
      true,
    );
    const twice = comparePaired(
      'waitMean',
      { name: 'a', values: baseline },
      { name: 'b', values: candidate },
      true,
    );
    expect(once.ci95).toEqual(twice.ci95);
  });

  it('will not compare series of different lengths', () => {
    expect(() =>
      comparePaired('waitMean', { name: 'a', values: [1, 2] }, { name: 'b', values: [1] }, true),
    ).toThrow('Paired comparison needs one value per seed on both sides; got 2 and 1.');
  });

  it('pins the whole result for a small series, bootstrap included', () => {
    const shifts = [1.5, -2.25, 3.1, 0.7, -1.2, 2.8, -0.4, 1.9, 4.3];
    const result = comparePaired(
      'waitMean',
      { name: 'a', values: shifts.map(() => 0) },
      { name: 'b', values: shifts },
      true,
    );
    expect(result).toEqual({
      metric: 'waitMean',
      baseline: 'a',
      candidate: 'b',
      seeds: 9,
      baselineMean: 0,
      candidateMean: 1.161111111111111,
      meanDifference: 1.161111111111111,
      differenceSd: 2.1453114252040684,
      ci95: [-0.15555555555555559, 2.4],
      verdict: 'indistinguishable',
    });
  });

  it('can be made from exactly two seeds', () => {
    const result = comparePaired(
      'm',
      { name: 'a', values: [5, 5] },
      { name: 'b', values: [1, 1] },
      true,
    );
    expect(result.seeds).toBe(2);
    expect(result.verdict).toBe('better');
  });

  it.each([
    [true, -10, 'better'],
    [true, 10, 'worse'],
    [false, 10, 'better'],
    [false, -10, 'worse'],
  ] as const)('with lowerIsBetter %s, a shift of %s is %s', (lowerIsBetter, shift, verdict) => {
    const candidate = baseline.map((value) => value + shift);
    const result = comparePaired(
      'm',
      { name: 'a', values: baseline },
      { name: 'b', values: candidate },
      lowerIsBetter,
    );
    expect(result.verdict).toBe(verdict);
  });

  it('will not draw a conclusion from a single seed', () => {
    expect(() =>
      comparePaired('waitMean', { name: 'a', values: [1] }, { name: 'b', values: [2] }, true),
    ).toThrow(/at least two seeds/);
  });
});
