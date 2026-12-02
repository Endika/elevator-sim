import type { ExperimentResult } from '@application/Experiment';
import { runExperiment } from '@application/Experiment';
import {
  buildingOf,
  DEFAULT_SCENARIO,
  type Scenario,
  trafficConfigOf,
} from '@application/Scenario';
import { verdictOf } from '@application/Verdict';
import type { DispatcherName } from '@domain/dispatch/registry';
import { comparePaired } from '@domain/metrics/PairedComparison';
import { mean } from '@domain/metrics/Percentiles';
import { describe, expect, it } from 'vitest';

function verdictFor(scenario = DEFAULT_SCENARIO, seeds = 12) {
  const result = runExperiment({
    building: buildingOf(scenario),
    traffic: trafficConfigOf(scenario),
    dispatchers: scenario.dispatchers,
    idlePolicy: scenario.idlePolicy,
    seeds,
    baseline: 'collective',
  });
  return { verdict: verdictOf(scenario, result), result };
}

describe('the residential case', () => {
  const { verdict } = verdictFor();

  it('says so plainly when the algorithm is not the problem', () => {
    if (!verdict.algorithmMatters) {
      expect(verdict.headline).toContain('barely matters');
      expect(verdict.points.some((point) => point.includes('seed noise'))).toBe(true);
    } else {
      expect(verdict.headline).toContain('best fit');
    }
  });
});

describe('a lift with instant doors', () => {
  it('stops blaming the doors', () => {
    const scenario = {
      ...DEFAULT_SCENARIO,
      car: {
        ...DEFAULT_SCENARIO.car,
        doorOpenTime: 0,
        doorCloseTime: 0,
        doorDwellTime: 0,
        startDelay: 0,
        levellingDelay: 0,
        advanceDoorOpenTime: 0,
      },
    };
    const { verdict } = verdictFor(scenario, 6);
    expect(verdict.doorShare).toBe(0);
    expect(verdict.points.some((point) => point.includes('shortening the door dwell'))).toBe(false);
  });
});

describe('which verdict is reached', () => {
  const BASE = [10, 12, 9, 11, 10, 12];
  const shifted = (offset: number) => BASE.map((wait) => wait + offset);
  const tied = BASE.map((wait, index) => wait + (index % 2 === 0 ? 0.5 : -0.5));

  interface Fixture {
    readonly waits: Readonly<Record<string, readonly number[]>>;
    readonly baseline?: DispatcherName;
    readonly means?: Readonly<Record<string, number>>;
    readonly omitBaseline?: boolean;
  }

  function resultOf({ waits, baseline = 'collective', means = {}, omitBaseline }: Fixture) {
    const names = Object.keys(waits) as DispatcherName[];
    const series = (name: string) => ({ name, values: waits[name] ?? [] });
    const aggregates = names
      .filter((name) => !(omitBaseline && name === baseline))
      .map((name) => ({
        dispatcher: name,
        perSeed: (waits[name] ?? []).map((waitMean) => ({ waitMean })),
        means: { waitMean: mean(waits[name] ?? []), ...(name === baseline ? means : {}) },
        sds: {},
      }));
    const comparisons = names
      .filter((name) => name !== baseline)
      .flatMap((name) => [
        comparePaired('waitMean', series(baseline), series(name), true),
        comparePaired('waitP95', series(baseline), series(name), true),
      ]);
    return {
      seeds: BASE.length,
      baseline,
      aggregates,
      comparisons,
    } as unknown as ExperimentResult;
  }

  const verdictWith = (fixture: Fixture, scenario: Scenario = DEFAULT_SCENARIO) =>
    verdictOf(scenario, resultOf(fixture));

  // The headline wording is copy; what matters is which branch of it was taken.
  it.each([
    [
      'a winner who is the only other algorithm',
      { collective: BASE, etd: shifted(-5) },
      true,
      'etd',
      /^etd /,
    ],
    [
      'a single algorithm',
      { collective: BASE },
      false,
      null,
      /^For this building the algorithm barely matters/,
    ],
  ] as const)('%s', (_name, waits, matters, best, headline) => {
    const verdict = verdictWith({ waits });
    expect(verdict.algorithmMatters).toBe(matters);
    expect(verdict.best).toBe(best);
    expect(verdict.headline).toMatch(headline);
  });

  it('names who is worse only when they stand apart from everybody', () => {
    const waits = { collective: BASE, etd: shifted(-5), fcfs: shifted(10) };
    expect(verdictWith({ waits }).headline).toContain('fcfs the worst');
    expect(verdictWith({ waits: { ...waits, fcfs: tied } }).headline).not.toContain('worst');
  });

  it('reports each decisive comparison in seconds with its interval, and each tie apart', () => {
    const { points } = verdictWith({
      waits: { collective: BASE, etd: shifted(-5), fcfs: shifted(10), 'nearest-car': tied },
    });
    expect(points).toContainEqual(
      expect.stringMatching(
        /^etd is better than collective by 5\.0 s .*\(95% interval -5\.0 s to -5\.0 s\)/,
      ),
    );
    expect(points).toContainEqual(
      expect.stringMatching(
        /^fcfs is worse than collective by 10\.0 s .*\(95% interval 10\.0 s to 10\.0 s\)/,
      ),
    );
    expect(points.filter((point) => point.includes('indistinguishable'))).toEqual([
      expect.stringMatching(
        /^nearest-car versus collective: indistinguishable, interval -?\d\.\d s to -?\d\.\d s\.$/,
      ),
    ]);
    expect(points).toHaveLength(6);
  });

  it('copes with a baseline that has no aggregate', () => {
    const { points } = verdictWith({
      waits: { etd: BASE, fcfs: BASE, collective: BASE },
      omitBaseline: true,
    });
    expect(points[0]).toMatch(/averages 0\.0 s of waiting/);
  });

  describe('people who give up and the people who cannot', () => {
    const waits = { collective: shifted(0), etd: shifted(0) };
    const extras = (means: Record<string, number>) => verdictWith({ waits, means }).points.length;
    const plain = extras({});

    it.each([
      [{ abandoned: 0.4 }, 0],
      [{ abandoned: 0.5 }, 1],
      [{ abandoned: 3 }, 1],
      [{ abandoned: 3, waitWhenStairsImpossible: mean(BASE) }, 1],
      [{ abandoned: 3, waitWhenStairsImpossible: 30 }, 2],
      [{ abandoned: 0.4, waitWhenStairsImpossible: 30 }, 0],
    ])('%j adds %i points', (means, added) => {
      expect(extras(means)).toBe(plain + added);
    });

    it("reads the baseline's own figures wherever it sits", () => {
      const reordered = { etd: shifted(0), collective: shifted(0) };
      const { points } = verdictWith({ waits: reordered, means: { abandoned: 3 } });
      expect(points.length).toBe(verdictWith({ waits: reordered }).points.length + 1);
    });

    it('quotes how many give up and how long the captive wait', () => {
      const { points } = verdictWith({
        waits,
        means: { abandoned: 2.4, waitWhenStairsImpossible: 30 },
      });
      expect(points).toContainEqual(expect.stringMatching(/^2\.4 people a run/));
      expect(points).toContainEqual(expect.stringMatching(/wait 30\.0 s, not 10\.7 s\./));
    });
  });

  describe('how much of a trip is doors', () => {
    const waits = { collective: BASE, etd: BASE };
    const pointsFor = (patch: Partial<Scenario>) =>
      verdictWith({ waits }, { ...DEFAULT_SCENARIO, ...patch }).points;
    const plain = pointsFor({ cars: 2 }).length;

    it('quotes the share and the time actually moving', () => {
      const verdict = verdictWith({ waits });
      expect(verdict.doorShare).toBeCloseTo(0.504, 3);
      expect(verdict.points).toContainEqual(
        expect.stringMatching(/spends 50% of its time.*only \d\.\d s actually moving/),
      );
    });

    it('tells a single car with dominant doors to look at the doors', () => {
      expect(pointsFor({}).length).toBe(plain + 1);
    });
  });
});
