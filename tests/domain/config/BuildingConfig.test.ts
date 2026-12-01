import {
  type BuildingConfig,
  type CarSpec,
  parseBuilding,
  validateBuilding,
} from '@domain/config/BuildingConfig';
import { RESIDENTIAL_CAR } from '@domain/config/PhysicsDefaults';
import { floorStack, RESIDENTIAL_LOW } from '@domain/config/presets';
import { describe, expect, it } from 'vitest';

function building(overrides: Partial<BuildingConfig> = {}): BuildingConfig {
  return { ...RESIDENTIAL_LOW, ...overrides };
}

describe('a usable building', () => {
  it('accepts the residential preset', () => {
    expect(validateBuilding(RESIDENTIAL_LOW)).toEqual([]);
  });
});

describe('rejecting a building nobody could use', () => {
  it('needs at least two floors', () => {
    const problems = validateBuilding(building({ floors: RESIDENTIAL_LOW.floors.slice(0, 1) }));
    expect(problems).toContain('A building needs at least 2 floors to have a lift; got 1.');
  });

  it('needs at least one car', () => {
    expect(validateBuilding(building({ cars: [] }))).toContain('The building has no lift cars.');
  });

  it('needs somebody to carry', () => {
    const empty = floorStack({
      from: 0,
      to: 4,
      floorHeight: 2.8,
      populationPerFloor: 0,
      entrances: [0],
    });
    expect(validateBuilding(building({ floors: empty }))).toContain(
      'Total population is zero, so there would be nobody to carry.',
    );
  });

  it('needs a way in', () => {
    const noEntrance = RESIDENTIAL_LOW.floors.map((floor) => ({ ...floor, isEntrance: false }));
    expect(validateBuilding(building({ floors: noEntrance }))).toContain(
      'No floor is marked as an entrance, so nobody can get into the building.',
    );
  });

  it('rejects a car that holds nobody', () => {
    const problems = validateBuilding(building({ cars: [{ ...RESIDENTIAL_CAR, capacity: 0 }] }));
    expect(problems).toContain('Car 1 has a capacity of 0; it must hold at least 1 person.');
  });

  it('rejects a fractional number of people on a floor', () => {
    const floors = RESIDENTIAL_LOW.floors.map((floor) =>
      floor.id === 3 ? { ...floor, population: 6.5 } : floor,
    );
    expect(validateBuilding(building({ floors }))).toContain(
      'Floor "3" has a population of 6.5; it must be a whole number of people, zero or more.',
    );
  });

  it('rejects a negative population', () => {
    const floors = RESIDENTIAL_LOW.floors.map((floor) =>
      floor.id === 2 ? { ...floor, population: -1 } : floor,
    );
    expect(validateBuilding(building({ floors }))).toContain(
      'Floor "2" has a population of -1; it must be a whole number of people, zero or more.',
    );
  });

  it('rejects a stationary lift', () => {
    const problems = validateBuilding(building({ cars: [{ ...RESIDENTIAL_CAR, ratedSpeed: 0 }] }));
    expect(problems).toContain('Car 1 has a rated speed of 0; it must be greater than zero.');
  });

  it('rejects doors that open early for longer than they take to open', () => {
    const problems = validateBuilding(
      building({ cars: [{ ...RESIDENTIAL_CAR, doorOpenTime: 2, advanceDoorOpenTime: 3 }] }),
    );
    expect(problems).toContain(
      'Car 1 opens its doors early by 3 s but only takes 2 s to open them; the head start ' +
        'cannot exceed the opening.',
    );
  });

  it('rejects floors listed out of order', () => {
    const [ground, first, ...rest] = RESIDENTIAL_LOW.floors;
    if (!ground || !first) throw new Error('preset changed shape');
    const problems = validateBuilding(building({ floors: [first, ground, ...rest] }));
    expect(problems.some((p) => p.includes('must be listed bottom to top'))).toBe(true);
  });

  it('rejects an unknown idle policy', () => {
    // Cast because the point is to reject what a hand-edited URL could deliver.
    const problems = validateBuilding(building({ idlePolicy: 'teleport' as never }));
    expect(problems).toContain(
      '"teleport" is not an idle policy. Pick one of: stay-put, return-to-entrance, ' +
        'park-at-busiest, park-at-middle.',
    );
  });

  it('names every problem at once instead of stopping at the first', () => {
    const problems = validateBuilding(
      building({ cars: [{ ...RESIDENTIAL_CAR, capacity: 0, ratedSpeed: -1 }] }),
    );
    expect(problems.length).toBeGreaterThan(1);
  });
});

describe('parseBuilding', () => {
  it('returns the building when it is usable', () => {
    expect(parseBuilding(RESIDENTIAL_LOW)).toBe(RESIDENTIAL_LOW);
  });

  it('throws listing what is wrong', () => {
    expect(() => parseBuilding(building({ cars: [] }))).toThrow(/has no lift cars/);
  });
});

describe('floor ordering and labels', () => {
  const floor = (id: number, label: string, heightAboveGround: number) => ({
    id,
    label,
    heightAboveGround,
    population: 5,
    isEntrance: id === 0,
  });

  it('accepts exactly two floors', () => {
    const floors = [floor(0, 'G', 0), floor(1, '1', 3)];
    expect(validateBuilding(building({ floors }))).toEqual([]);
  });

  it('rejects a repeated id on its own', () => {
    const floors = [floor(0, 'G', 0), floor(0, 'A', 3)];
    expect(validateBuilding(building({ floors }))).toEqual([
      'Floors must be listed bottom to top: "A" (id 0) comes after "G" (id 0).',
    ]);
  });

  it('rejects a floor level with the one below on its own', () => {
    const floors = [floor(0, 'G', 0), floor(1, '1', 0)];
    expect(validateBuilding(building({ floors }))).toEqual([
      'Floor "1" is at 0 m, not above "G" at 0 m.',
    ]);
  });

  it('rejects a floor lower than the one below', () => {
    const floors = [floor(0, 'G', 0), floor(1, '1', -1)];
    expect(validateBuilding(building({ floors }))).toEqual([
      'Floor "1" is at -1 m, not above "G" at 0 m.',
    ]);
  });

  it('rejects two floors with the same label', () => {
    const floors = [floor(0, 'G', 0), floor(1, 'X', 3), floor(2, 'X', 6)];
    expect(validateBuilding(building({ floors }))).toEqual(['Two floors are both labelled "X".']);
  });

  it('accepts a floor with no population', () => {
    const floors = [floor(0, 'G', 0), floor(1, '1', 3), { ...floor(2, '2', 6), population: 0 }];
    expect(validateBuilding(building({ floors }))).toEqual([]);
  });
});

describe('car limits', () => {
  const car = (overrides: Partial<CarSpec>) =>
    building({ cars: [{ ...RESIDENTIAL_CAR, ...overrides }] });

  it('accepts a car of one place', () => {
    expect(validateBuilding(car({ capacity: 1 }))).toEqual([]);
  });

  it('rejects a car of a fraction of a person', () => {
    expect(validateBuilding(car({ capacity: 1.5 }))).toEqual([
      'Car 1 has a capacity of 1.5; it must hold at least 1 person.',
    ]);
  });

  it.each([
    ['rated speed', 'ratedSpeed'],
    ['acceleration', 'acceleration'],
    ['jerk', 'jerk'],
    ['passenger transfer time', 'passengerTransferTime'],
  ] as const)('needs a %s above zero', (name, key) => {
    for (const value of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(validateBuilding(car({ [key]: value }))).toEqual([
        `Car 1 has a ${name} of ${value}; it must be greater than zero.`,
      ]);
    }
  });

  it.each([
    ['door opening time', 'doorOpenTime'],
    ['door closing time', 'doorCloseTime'],
    ['door dwell time', 'doorDwellTime'],
    ['start delay', 'startDelay'],
    ['levelling delay', 'levellingDelay'],
    ['advance door opening time', 'advanceDoorOpenTime'],
  ] as const)('allows a %s of zero but not below', (name, key) => {
    expect(validateBuilding(car({ advanceDoorOpenTime: 0, [key]: 0 }))).toEqual([]);
    for (const value of [-1, Number.POSITIVE_INFINITY]) {
      expect(validateBuilding(car({ [key]: value }))).toContain(
        `Car 1 has a ${name} of ${value}; it cannot be negative.`,
      );
    }
  });

  it('lets the head start equal the opening', () => {
    expect(validateBuilding(car({ doorOpenTime: 2, advanceDoorOpenTime: 2 }))).toEqual([]);
  });

  it('numbers each car in its messages', () => {
    const cars = [RESIDENTIAL_CAR, { ...RESIDENTIAL_CAR, capacity: 0 }];
    expect(validateBuilding(building({ cars }))).toEqual([
      'Car 2 has a capacity of 0; it must hold at least 1 person.',
    ]);
  });
});

describe('idle and landing settings', () => {
  it('allows no idle delay but not a negative or infinite one', () => {
    expect(validateBuilding(building({ idleDelaySeconds: 0 }))).toEqual([]);
    for (const idleDelaySeconds of [-1, Number.POSITIVE_INFINITY]) {
      expect(validateBuilding(building({ idleDelaySeconds }))).toEqual([
        `The idle delay is ${idleDelaySeconds} s; it cannot be negative.`,
      ]);
    }
  });

  it('rejects an unknown landing arrangement', () => {
    expect(validateBuilding(building({ landingButtons: 'lasers' as never }))).toEqual([
      '"lasers" is not a landing arrangement. Pick one of: up-and-down, down-only, ' +
        'single-any-direction.',
    ]);
  });
});
