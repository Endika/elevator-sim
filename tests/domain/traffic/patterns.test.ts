import { Building } from '@domain/building/Building';
import { OFFICE_MID, RESIDENTIAL_LOW, TOWER } from '@domain/config/presets';
import { TRAFFIC_PATTERNS } from '@domain/config/TrafficConfig';
import { createPrng } from '@domain/random/Prng';
import {
  drawDestination,
  drawOrigin,
  drawTrip,
  drawTripKind,
  patternIsPossible,
} from '@domain/traffic/patterns';
import { describe, expect, it } from 'vitest';
import { scriptedPrng } from '../../helpers/domainPrng';

const office = Building.of(OFFICE_MID);
const tower = Building.of(TOWER);

describe('every pattern produces valid journeys', () => {
  it.each(TRAFFIC_PATTERNS)('%s', (pattern) => {
    const prng = createPrng(21);
    const ids = new Set(office.floorIds);
    for (let i = 0; i < 500; i += 1) {
      const trip = drawTrip(office, pattern, prng);
      expect(trip.origin).not.toBe(trip.destination);
      expect(ids.has(trip.origin)).toBe(true);
      expect(ids.has(trip.destination)).toBe(true);
    }
  });
});

describe('trip kinds by pattern', () => {
  it('makes up-peak purely upward', () => {
    const prng = createPrng(1);
    const kinds = new Set(Array.from({ length: 200 }, () => drawTripKind('up-peak', prng)));
    expect([...kinds]).toEqual(['up']);
  });

  it('makes down-peak purely downward', () => {
    const prng = createPrng(1);
    const kinds = new Set(Array.from({ length: 200 }, () => drawTripKind('down-peak', prng)));
    expect([...kinds]).toEqual(['down']);
  });

  it('mixes all three kinds at lunch', () => {
    const prng = createPrng(1);
    const kinds = new Set(Array.from({ length: 500 }, () => drawTripKind('lunch', prng)));
    expect([...kinds].sort()).toEqual(['down', 'interfloor', 'up']);
  });

  it('never sends a neighbour from one floor to another in a block of flats', () => {
    // Residents ride to and from the entrance and nowhere else. The between-floor traffic a block
    // really has belongs to the concierge and the courier, and those are generated as rounds.
    const prng = createPrng(2);
    for (let i = 0; i < 20_000; i += 1) {
      expect(drawTripKind('residential-sparse', prng)).not.toBe('interfloor');
    }
  });

  it('gives office lunch more interfloor traffic than a block of flats', () => {
    const share = (pattern: 'lunch' | 'residential-sparse'): number => {
      const prng = createPrng(3);
      let interfloor = 0;
      for (let i = 0; i < 20_000; i += 1) {
        if (drawTripKind(pattern, prng) === 'interfloor') interfloor += 1;
      }
      return interfloor / 20_000;
    };
    expect(share('lunch')).toBeGreaterThan(0.15);
    expect(share('residential-sparse')).toBe(0);
  });

  it('makes every pattern produce a different morning', () => {
    // Two patterns with identical mixes are the same pattern wearing two names, and the report
    // silently prints the same numbers twice. This caught exactly that.
    const streams = TRAFFIC_PATTERNS.map((pattern) => {
      const prng = createPrng(7);
      return Array.from({ length: 200 }, () => drawTrip(office, pattern, prng))
        .map((trip) => `${trip.kind}${trip.origin}>${trip.destination}`)
        .join('|');
    });
    expect(new Set(streams).size).toBe(TRAFFIC_PATTERNS.length);
  });
});

describe('busier floors generate more traffic', () => {
  it('weights origins by population in down-peak', () => {
    const lopsided = Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) =>
        floor.id === 1 ? { ...floor, population: 100 } : floor,
      ),
    });
    const prng = createPrng(31);
    let fromFirstFloor = 0;
    const draws = 5_000;
    for (let i = 0; i < draws; i += 1) {
      if (drawTrip(lopsided, 'down-peak', prng).origin === 1) fromFirstFloor += 1;
    }
    // Floor 1 holds 100 of 136 people, so it should dominate.
    expect(fromFirstFloor / draws).toBeGreaterThan(0.65);
  });
});

describe('multiple entrances', () => {
  it('uses both the garage and the street door in the tower', () => {
    const prng = createPrng(41);
    const origins = new Set(
      Array.from({ length: 500 }, () => drawTrip(tower, 'up-peak', prng).origin),
    );
    expect([...origins].sort((a, b) => a - b)).toEqual([-2, 0]);
  });
});

describe('trip kinds, exactly', () => {
  it.each([
    ['up-peak', 0.9, 'up'],
    ['down-peak', 0.1, 'down'],
    ['interfloor', 0.1, 'interfloor'],
    ['lunch', 0.39, 'up'],
    ['lunch', 0.4, 'down'],
    ['lunch', 0.79, 'down'],
    ['lunch', 0.8, 'interfloor'],
    ['residential-sparse', 0.49, 'up'],
    ['residential-sparse', 0.5, 'down'],
    ['residential-sparse', 0.99, 'down'],
  ] as const)('%s with a draw of %s is %s', (pattern, draw, kind) => {
    expect(drawTripKind(pattern, scriptedPrng({ nextFloat: () => draw }))).toBe(kind);
  });
});

describe('where trips start and end, exactly', () => {
  const last = (_min: number, max: number) => max - 1;

  it('starts an upward trip at an entrance, not at a busy floor', () => {
    const prng = scriptedPrng({ nextInt: last, nextWeightedIndex: () => 5 });
    expect(drawOrigin(tower, 'up', prng)).toBe(0);
  });

  it('starts any other trip at an occupied floor', () => {
    expect(drawOrigin(tower, 'down', scriptedPrng({ nextWeightedIndex: () => 2 }))).toBe(3);
  });

  it('ends a downward trip at an entrance other than the one it started at', () => {
    expect(drawDestination(tower, 'down', 0, scriptedPrng({ nextInt: last }))).toBe(-2);
  });

  it('ends other trips at an occupied floor other than the origin', () => {
    expect(drawDestination(tower, 'up', 1, scriptedPrng({ nextWeightedIndex: () => 0 }))).toBe(2);
  });

  it('says so when there is nowhere to pick from', () => {
    const hollow = Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) => ({
        ...floor,
        isEntrance: false,
        population: 0,
      })),
    });
    const prng = scriptedPrng();
    expect(() => drawOrigin(hollow, 'up', prng)).toThrow('No entrance available to pick.');
    expect(() => drawOrigin(hollow, 'down', prng)).toThrow('No occupied floor available to pick.');
  });

  it('says so when the only entrance is the origin of a downward trip', () => {
    expect(() => drawDestination(Building.of(RESIDENTIAL_LOW), 'down', 0, scriptedPrng())).toThrow(
      'No entrance other than the origin available to pick.',
    );
  });
});

describe('patternIsPossible', () => {
  it('accepts every pattern in a normal building', () => {
    for (const pattern of TRAFFIC_PATTERNS) {
      expect(patternIsPossible(office, pattern)).toEqual([]);
    }
  });

  it('rejects interfloor traffic when only one floor is occupied', () => {
    const single = Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) =>
        floor.id === 1 ? floor : { ...floor, population: 0 },
      ),
    });
    expect(patternIsPossible(single, 'interfloor')).toContain(
      '"interfloor" traffic moves people between occupied floors, but only 1 floor has anybody ' +
        'on it.',
    );
  });

  it('still allows up-peak with a single occupied floor', () => {
    const single = Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) =>
        floor.id === 1 ? floor : { ...floor, population: 0 },
      ),
    });
    expect(patternIsPossible(single, 'up-peak')).toEqual([]);
  });

  const only = (...populated: number[]) =>
    Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) =>
        populated.includes(floor.id) ? { ...floor, population: 5 } : { ...floor, population: 0 },
      ),
    });

  it('names a building with no way in', () => {
    const doorless = Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) => ({ ...floor, isEntrance: false })),
    });
    expect(patternIsPossible(doorless, 'up-peak')).toEqual([
      'The building has no entrance floor, so nobody can arrive.',
    ]);
  });

  it('names a building with nobody in it, and stops there', () => {
    expect(patternIsPossible(only(), 'interfloor')).toEqual([
      'No floor has any population, so there are no journeys to make.',
    ]);
  });

  it.each([
    ['up-peak', 1, 0],
    ['down-peak', 1, 0],
    ['interfloor', 1, 1],
    ['lunch', 1, 1],
    ['residential-sparse', 1, 1],
    ['interfloor', 2, 0],
  ] as const)(
    'with %s and %s occupied floors there are %s problems',
    (pattern, floors, problems) => {
      const building = floors === 1 ? only(1) : only(1, 2);
      expect(patternIsPossible(building, pattern)).toHaveLength(problems);
    },
  );

  it('refuses a building whose only populated floor is its only entrance', () => {
    expect(patternIsPossible(only(0), 'up-peak')).toEqual([
      'The only populated floor is the only entrance, so there is no journey to simulate.',
    ]);
  });

  it('allows several entrances to be the only populated floors', () => {
    const twoDoors = Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) =>
        floor.id <= 1 ? { ...floor, isEntrance: true, population: 5 } : { ...floor, population: 0 },
      ),
    });
    expect(patternIsPossible(twoDoors, 'interfloor')).toEqual([]);
  });

  it('allows an entrance with people on it as long as there is somewhere to go', () => {
    expect(patternIsPossible(only(0, 1), 'up-peak')).toEqual([]);
  });
});
