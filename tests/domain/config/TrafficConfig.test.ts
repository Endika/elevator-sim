import {
  expectedArrivals,
  TEXTBOOK_BEHAVIOUR,
  TRAFFIC_PATTERNS,
  type TrafficConfig,
  validateTraffic,
} from '@domain/config/TrafficConfig';
import { describe, expect, it } from 'vitest';

const UP_PEAK: TrafficConfig = {
  pattern: 'up-peak',
  durationSeconds: 1800,
  demandPercentPer5Min: 12,
  burstiness: 1,
  ...TEXTBOOK_BEHAVIOUR,
};

describe('traffic config', () => {
  it('accepts a plain up-peak', () => {
    expect(validateTraffic(UP_PEAK)).toEqual([]);
  });

  it('rejects demand of zero, because then nobody calls the lift', () => {
    expect(validateTraffic({ ...UP_PEAK, demandPercentPer5Min: 0 })).toContain(
      'Demand is 0% of the population per 5 minutes; it must be greater than zero or nobody ' +
        'ever calls the lift.',
    );
  });

  it('flags demand above the whole building arriving at once', () => {
    expect(validateTraffic({ ...UP_PEAK, demandPercentPer5Min: 140 })).toContain(
      'Demand is 140% per 5 minutes, which means more than the whole building arrives in five ' +
        'minutes. Check the figure.',
    );
  });

  it('rejects burstiness below a plain Poisson process', () => {
    expect(validateTraffic({ ...UP_PEAK, burstiness: 0.5 }).length).toBe(1);
  });

  it('rejects a period of zero', () => {
    expect(validateTraffic({ ...UP_PEAK, durationSeconds: 0 })).toContain(
      'The simulated period is 0 s; it must be positive.',
    );
  });

  it('rejects an unknown pattern', () => {
    expect(validateTraffic({ ...UP_PEAK, pattern: 'rush' as never })).toEqual([
      '"rush" is not a traffic pattern. Pick one of: up-peak, down-peak, interfloor, lunch, ' +
        'residential-sparse.',
    ]);
  });

  it('knows its five patterns', () => {
    expect(TRAFFIC_PATTERNS).toEqual([
      'up-peak',
      'down-peak',
      'interfloor',
      'lunch',
      'residential-sparse',
    ]);
  });

  it('accepts demand of exactly 100 and burstiness of exactly 1', () => {
    expect(validateTraffic({ ...UP_PEAK, demandPercentPer5Min: 100, burstiness: 1 })).toEqual([]);
  });

  it('words the burstiness complaint', () => {
    expect(validateTraffic({ ...UP_PEAK, burstiness: 0.5 })).toEqual([
      'Burstiness is 0.5; 1 is a smooth Poisson process and higher values clump the arrivals, ' +
        'so it cannot be below 1.',
    ]);
  });
});

describe('behaviour fields', () => {
  const fieldCases: ReadonlyArray<
    [keyof typeof TEXTBOOK_BEHAVIOUR, ReadonlyArray<number>, ReadonlyArray<number>, string]
  > = [
    [
      'opportunistShare',
      [-0.1, 1.1, Number.NaN],
      [0, 1],
      '{v} is not a share of people; it runs from 0 (nobody boards a car going the wrong way) ' +
        'to 1 (everybody does).',
    ],
    [
      'stairsPatiencePerFloor',
      [-1, Number.POSITIVE_INFINITY],
      [0, 20],
      'Patience before taking the stairs cannot be negative.',
    ],
    [
      'stairsMaxFloors',
      [-1, 1.5],
      [0, 3],
      'The furthest anybody walks must be a whole number of floors, zero or more.',
    ],
    [
      'stairsAbleShare',
      [-0.1, 1.1, Number.NaN],
      [0, 1],
      '{v} is not a share of people; it runs from 0 (nobody can manage the stairs) to 1 ' +
        '(everybody can).',
    ],
    [
      'encumberedSpace',
      [0.9, Number.POSITIVE_INFINITY],
      [1, 2.5],
      'Somebody with a pram takes {v} places; it cannot be less than the one place anybody takes.',
    ],
    [
      'doorBlockShare',
      [-0.1, 1.1, Number.NaN],
      [0, 1],
      'The share of people who hold the doors runs from 0 to 1.',
    ],
    [
      'doorBlockSeconds',
      [-1, Number.POSITIVE_INFINITY],
      [0, 60],
      'Holding the doors cannot take negative time.',
    ],
    ['roundsPerHour', [-1, Number.NaN], [0, 2], 'Rounds per hour cannot be negative.'],
    ['roundStops', [-1, 0.5], [0, 3], 'A round visits a whole number of floors, zero or more.'],
  ];

  it.each(fieldCases)('checks %s', (field, bad, good, message) => {
    for (const value of bad) {
      expect(validateTraffic({ ...UP_PEAK, [field]: value })).toEqual([
        message.replace('{v}', String(value)),
      ]);
    }
    for (const value of good) {
      expect(validateTraffic({ ...UP_PEAK, [field]: value })).toEqual([]);
    }
  });
});

describe('expectedArrivals', () => {
  it('scales demand over the simulated period', () => {
    // 12% of 100 people per 5 min = 12 people per 5 min; 1800 s is six of those blocks.
    expect(expectedArrivals(UP_PEAK, 100)).toBe(72);
  });

  it('is proportional to population', () => {
    expect(expectedArrivals(UP_PEAK, 50)).toBe(36);
  });
});
