import { Building } from '@domain/building/Building';
import { RESIDENTIAL_LOW } from '@domain/config/presets';
import { LOWER_IS_BETTER, metricsOf } from '@domain/metrics/Metrics';
import { describe, expect, it } from 'vitest';
import { journey, resultOf } from '../../helpers/domainResult';

const residential = Building.of(RESIDENTIAL_LOW);

describe('a mixed run, journey by journey', () => {
  const mixed = resultOf(
    [
      journey({ passengerId: 1, origin: 0, calledAt: 0, boardedAt: 10, arrivedAt: 40 }),
      journey({
        passengerId: 2,
        origin: 7,
        calledAt: 0,
        boardedAt: 100,
        arrivedAt: 140,
        couldUseStairs: false,
      }),
      journey({
        passengerId: 3,
        origin: 3,
        boardedAt: null,
        arrivedAt: null,
        abandonedAt: 50,
      }),
      journey({
        passengerId: 4,
        origin: 7,
        calledAt: 0,
        boardedAt: 60,
        arrivedAt: null,
        leftBehind: 2,
        couldUseStairs: false,
      }),
      journey({
        passengerId: 5,
        origin: 7,
        boardedAt: null,
        arrivedAt: null,
        couldUseStairs: false,
      }),
    ],
    { carStarts: 3, carDistance: 25 },
  );

  it('reports every figure', () => {
    expect(metricsOf(residential, mixed, 600)).toEqual({
      dispatcher: 'test',
      idlePolicy: 'stay-put',
      seed: 1,
      passengers: 5,
      delivered: 3,
      unfinished: 2,
      waitMean: 170 / 3,
      waitP50: 60,
      waitP90: 100,
      waitP95: 100,
      waitWorst: 100,
      overThresholdShare: 1 / 3,
      journeyMean: 90,
      journeyP95: 140,
      leftBehind: 2,
      abandoned: 1,
      abandonedShare: 0.2,
      waitWhenStairsImpossible: 80,
      carStarts: 3,
      carDistance: 25,
      deliveredPercentPer5Min: (3 / 2 / 42) * 100,
      waitByFloor: [
        { floor: 0, label: 'G', mean: 10, worst: 10, passengers: 1 },
        { floor: 7, label: '7', mean: 80, worst: 100, passengers: 2 },
      ],
      worstFloorMeanWait: 80,
    });
  });

  it('has nothing to average when nobody boarded', () => {
    const nobody = metricsOf(residential, resultOf([]), 600);
    expect(nobody.overThresholdShare).toBe(0);
    expect(nobody.abandonedShare).toBe(0);
    expect(nobody.waitMean).toBeNaN();
  });

  it('reports no throughput for no period or no population', () => {
    expect(metricsOf(residential, mixed, 0).deliveredPercentPer5Min).toBe(0);
    const empty = Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) => ({ ...floor, population: 0 })),
    });
    expect(metricsOf(empty, mixed, 600).deliveredPercentPer5Min).toBe(0);
  });

  it('knows which metrics are better when lower', () => {
    expect([...LOWER_IS_BETTER].sort()).toEqual(
      [
        'abandoned',
        'abandonedShare',
        'waitWhenStairsImpossible',
        'waitMean',
        'waitP50',
        'waitP90',
        'waitP95',
        'waitWorst',
        'overThresholdShare',
        'journeyMean',
        'journeyP95',
        'leftBehind',
        'carStarts',
        'carDistance',
        'unfinished',
        'worstFloorMeanWait',
      ].sort(),
    );
  });
});
