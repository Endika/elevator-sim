import { meanWaitOf } from '@application/MeanWait';
import { buildingOf, DEFAULT_SCENARIO, trafficConfigOf } from '@application/Scenario';
import type { IdlePolicy } from '@domain/config/BuildingConfig';
import { DISPATCHERS } from '@domain/dispatch/registry';
import { runSimulation } from '@domain/sim/Simulation';
import { generateStream } from '@domain/traffic/PassengerStream';
import { describe, expect, it } from 'vitest';

// Impatient people on a busy morning, so that some of them give up before boarding.
const scenario = {
  ...DEFAULT_SCENARIO,
  durationMinutes: 4,
  demandPercentPer5Min: 40,
  stairsPatiencePerFloor: 3,
  stairsAbleShare: 1,
  seeds: 3,
  cars: 2,
  pattern: 'up-peak' as const,
};
const building = buildingOf(scenario);
const traffic = trafficConfigOf(scenario);
const spec = { building, traffic, dispatcher: 'fcfs', seeds: 3 } as const;

/** The same figure worked out the long way: one run per seed, boarded passengers only. */
function waitsOver(seeds: readonly number[], idlePolicy?: IdlePolicy) {
  let gaveUp = 0;
  const perSeed = seeds.map((seed) => {
    const result = runSimulation({
      building,
      stream: generateStream(building, traffic, seed),
      dispatcher: DISPATCHERS.fcfs,
      ...(idlePolicy ? { idlePolicy } : {}),
    });
    const waits: number[] = [];
    for (const journey of result.journeys) {
      if (journey.boardedAt === null) gaveUp += 1;
      else waits.push(journey.boardedAt - journey.calledAt);
    }
    return waits.reduce((a, b) => a + b, 0) / waits.length;
  });
  return { gaveUp, mean: perSeed.reduce((a, b) => a + b, 0) / perSeed.length };
}

describe('the mean wait over seeds', () => {
  it('averages the wait of those who boarded, seed by seed', () => {
    const expected = waitsOver([1, 2, 3]);
    expect(expected.gaveUp).toBeGreaterThan(0);
    expect(meanWaitOf(spec)).toBeCloseTo(expected.mean, 9);
  });

  it('starts from the seed it is given', () => {
    expect(meanWaitOf({ ...spec, firstSeed: 7 })).toBeCloseTo(waitsOver([7, 8, 9]).mean, 9);
  });

  it('lets an idle policy override the building', () => {
    const policy = 'return-to-entrance';
    const overridden = meanWaitOf({ ...spec, idlePolicy: policy });
    expect(overridden).toBeCloseTo(waitsOver([1, 2, 3], policy).mean, 9);
    expect(overridden).not.toBeCloseTo(meanWaitOf(spec), 3);
  });
});
