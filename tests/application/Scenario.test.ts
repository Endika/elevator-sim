import {
  buildingConfigOf,
  DEFAULT_SCENARIO,
  type Scenario,
  scenarioFromPreset,
  validateScenario,
} from '@application/Scenario';
import { PRESETS } from '@domain/config/presets';
import { describe, expect, it } from 'vitest';

describe('a preset becomes a scenario', () => {
  it.each([
    ['residential-low', { floorsAbove: 7, basements: 0, floorHeight: 2.8, peoplePerFloor: 6 }],
    ['office-mid', { floorsAbove: 12, basements: 0, floorHeight: 3.5, peoplePerFloor: 40 }],
    ['tower', { floorsAbove: 25, basements: 2, floorHeight: 3.5, peoplePerFloor: 50 }],
  ] as const)('%s keeps its shape', (name, shape) => {
    const preset = PRESETS[name];
    expect(scenarioFromPreset(name)).toMatchObject({
      ...shape,
      cars: preset.cars.length,
      car: preset.cars[0],
      destinationEntry: preset.destinationEntry,
      landingButtons: preset.landingButtons,
      idlePolicy: preset.idlePolicy,
      idleDelaySeconds: preset.idleDelaySeconds,
    });
  });

  it.each([
    ['residential-low', 'residential-sparse'],
    ['office-mid', 'up-peak'],
    ['tower', 'up-peak'],
  ] as const)('%s is paired with the traffic it was made for', (name, pattern) => {
    expect(scenarioFromPreset(name).pattern).toBe(pattern);
  });
});

describe('a scenario becomes a building', () => {
  it.each([
    [{}, '7 floors, 1 car'],
    [{ floorsAbove: 12, basements: 2, cars: 3 }, '12 floors + 2 basement, 3 cars'],
  ])('names it plainly: %j', (patch, name) => {
    expect(buildingConfigOf({ ...DEFAULT_SCENARIO, ...patch }).name).toBe(name);
  });

  it.each([
    [0, [0], [0, 1, 2, 3, 4, 5, 6, 7]],
    [2, [-2, 0], [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7]],
  ])('with %i basements, entrances are %j', (basements, entrances, ids) => {
    const { floors } = buildingConfigOf({ ...DEFAULT_SCENARIO, basements });
    // Adding zero turns the -0 that a missing basement leaves in the floor id into 0.
    expect(floors.map((floor) => floor.id + 0)).toEqual(ids);
    expect(floors.filter((floor) => floor.isEntrance).map((floor) => floor.id + 0)).toEqual(
      entrances,
    );
  });
});

describe('what is wrong with a scenario', () => {
  const problemsOf = (patch: Partial<Scenario>) =>
    validateScenario({ ...DEFAULT_SCENARIO, ...patch });

  it('has nothing to say about the defaults', () => {
    expect(problemsOf({})).toEqual([]);
  });

  it('draws every limit exactly where it is', () => {
    // [field, last invalid value, first valid value, fragment of the message]
    const limits = [
      ['floorsAbove', 0, 1, 'one floor above'],
      ['basements', -1, 0, 'basements cannot be negative'],
      ['cars', 0, 1, 'at least one lift'],
      ['peoplePerFloor', 0, 1, 'nobody living'],
      ['floorHeight', 0, 0.1, 'Floor height'],
      ['seeds', 1, 2, 'at least 2 seeds'],
      ['seeds', 201, 200, '200 seeds is the ceiling'],
      ['durationMinutes', 0, 1, 'period must be positive'],
    ] as const;
    for (const [field, invalid, valid, fragment] of limits) {
      expect(problemsOf({ [field]: invalid }), `${field} ${invalid}`).toContainEqual(
        expect.stringContaining(fragment),
      );
      expect(problemsOf({ [field]: valid }), `${field} ${valid}`).toEqual([]);
    }
  });

  it('wants two algorithms to compare', () => {
    expect(problemsOf({ dispatchers: ['fcfs'] })).toEqual([
      expect.stringContaining('at least two algorithms'),
    ]);
    expect(problemsOf({ dispatchers: ['fcfs', 'etd'] })).toEqual([]);
  });

  it('reports the building and traffic problems too', () => {
    expect(problemsOf({ cars: 0 })).toHaveLength(2);
    expect(problemsOf({ durationMinutes: 0 })).toHaveLength(2);
  });
});
