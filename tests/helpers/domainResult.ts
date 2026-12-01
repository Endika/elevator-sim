import type { Journey, SimResult } from '@domain/sim/types';

export function journey(overrides: Partial<Journey> & Pick<Journey, 'passengerId'>): Journey {
  return {
    origin: 0,
    destination: 3,
    direction: 'up',
    calledAt: 0,
    boardedAt: 10,
    arrivedAt: 40,
    leftBehind: 0,
    abandonedAt: null,
    couldUseStairs: true,
    spaceUnits: 1,
    ...overrides,
  };
}

export function resultOf(
  journeys: readonly Journey[],
  overrides: Partial<SimResult> = {},
): SimResult {
  return {
    dispatcher: 'test',
    idlePolicy: 'stay-put',
    seed: 1,
    journeys,
    carStarts: 3,
    carDistance: 25,
    endTime: 500,
    unfinished: journeys.filter((j) => j.arrivedAt === null && j.abandonedAt === null).length,
    abandoned: journeys.filter((j) => j.abandonedAt !== null).length,
    ...overrides,
  };
}
