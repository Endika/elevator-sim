import { adviceFor } from '@application/Advice';
import { experimentSpecOf, runExperiment } from '@application/Experiment';
import { DEFAULT_SCENARIO, type Scenario } from '@application/Scenario';
import type { DispatcherName } from '@domain/dispatch/registry';
import { describe, expect, it } from 'vitest';

// Short and small: every lever costs a full set of runs.
const scenario: Scenario = {
  ...DEFAULT_SCENARIO,
  durationMinutes: 3,
  demandPercentPer5Min: 30,
  seeds: 2,
  car: { ...DEFAULT_SCENARIO.car, capacity: 6, doorOpenTime: 1.2, doorCloseTime: 3 },
};

/** What a change is worth, measured through the experiment rather than through the advisor. */
function meanWaitAfter(patch: Partial<Scenario>, dispatcher: DispatcherName): number {
  const changed = { ...scenario, ...patch };
  const other = dispatcher === 'fcfs' ? 'etd' : 'fcfs';
  const cost = runExperiment(experimentSpecOf(changed, [dispatcher, other])).blockedDoorsCost;
  if (!cost) throw new Error('expected somebody to be holding the doors');
  return cost.withBlocking;
}

const advice = adviceFor(scenario, 'collective');
const lever = (id: string) => advice.levers.find((candidate) => candidate.id === id);

describe('the levers a building can pull', () => {
  it('measures the current state on the same seeds as everything else', () => {
    expect(advice.waitNow).toBeCloseTo(meanWaitAfter({}, 'collective'), 9);
  });

  it.each([
    ['algorithm:fcfs', {}, 'fcfs', 'a phone call'],
    ['algorithm:nearest-car', {}, 'nearest-car', 'a phone call'],
    ['algorithm:etd', {}, 'etd', 'a phone call'],
    ['idle:return-to-entrance', { idlePolicy: 'return-to-entrance' }, 'collective', 'a phone call'],
    ['idle:park-at-busiest', { idlePolicy: 'park-at-busiest' }, 'collective', 'a phone call'],
    ['idle:park-at-middle', { idlePolicy: 'park-at-middle' }, 'collective', 'a phone call'],
    [
      'faster-doors',
      { car: { ...scenario.car, doorOpenTime: 0.5, doorCloseTime: 2 } },
      'collective',
      'a phone call',
    ],
    ['bigger-car', { car: { ...scenario.car, capacity: 8 } }, 'collective', 'building work'],
    ['another-lift', { cars: 2 }, 'collective', 'building work'],
  ] as const)('%s', (id, patch, dispatcher, effort) => {
    const found = lever(id);
    expect(found?.effort).toBe(effort);
    expect(found?.waitAfter).toBeCloseTo(meanWaitAfter(patch, dispatcher), 9);
    expect(found?.saved).toBeCloseTo(advice.waitNow - (found?.waitAfter ?? 0), 9);
  });

  it('removes the door-holders for free, measured against the same passengers', () => {
    const found = lever('no-blocking');
    const cost = runExperiment(experimentSpecOf(scenario, ['collective', 'fcfs'])).blockedDoorsCost;
    expect(found?.effort).toBe('free');
    expect(found?.waitAfter).toBeCloseTo(cost?.without ?? Number.NaN, 9);
  });

  it('says in numbers what the bigger car and the extra lift are', () => {
    expect(lever('bigger-car')?.label).toMatch(/\b8\b.*\b6\b/);
    expect(lever('another-lift')?.label).toMatch(/\b2\b.*\b1\b/);
  });

  it('explains every lever', () => {
    for (const { label, detail } of advice.levers) {
      expect(label).not.toBe('');
      expect(detail).not.toBe('');
    }
  });

  it('lists the best saving first', () => {
    const saved = advice.levers.map((candidate) => candidate.saved);
    expect(saved).toEqual([...saved].sort((a, b) => b - a));
    expect(saved[0]).toBeGreaterThan(saved.at(-1) ?? 0);
  });
});

describe('which levers are on offer', () => {
  const idsFor = (patch: Partial<Scenario>, baseline: DispatcherName = 'collective') =>
    adviceFor({ ...scenario, ...patch }, baseline)
      .levers.map((candidate) => candidate.id)
      .sort();
  const always = ['another-lift', 'bigger-car', 'faster-doors'];

  it.each([
    [
      'by default',
      {},
      'collective',
      [
        ...always,
        'algorithm:etd',
        'algorithm:fcfs',
        'algorithm:nearest-car',
        'idle:park-at-busiest',
        'idle:park-at-middle',
        'idle:return-to-entrance',
        'no-blocking',
      ],
    ],
    [
      'with another baseline and another idle policy',
      { idlePolicy: 'park-at-middle' },
      'etd',
      [
        ...always,
        'algorithm:collective',
        'algorithm:fcfs',
        'algorithm:nearest-car',
        'idle:park-at-busiest',
        'idle:return-to-entrance',
        'idle:stay-put',
        'no-blocking',
      ],
    ],
  ] as const)('%s', (_name, patch, baseline, ids) => {
    expect(idsFor(patch, baseline)).toEqual([...ids].sort());
  });

  it.each([
    [0.05, 60, true],
    [0, 60, false],
    [0.05, 0, false],
  ])('door-holding at %s of people for %s s: removing it is %s', (share, seconds, offered) => {
    const ids = idsFor({ doorBlockShare: share, doorBlockSeconds: seconds });
    expect(ids.includes('no-blocking')).toBe(offered);
  });
});

describe('reporting progress', () => {
  it('counts the baseline and every lever, one step each, in order', () => {
    const calls: [number, number][] = [];
    adviceFor(scenario, 'collective', (done, total) => calls.push([done, total]));
    const total = advice.levers.length + 1;
    expect(calls).toEqual(Array.from({ length: total }, (_, index) => [index + 1, total]));
  });
});
