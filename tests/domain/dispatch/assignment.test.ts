import { Building } from '@domain/building/Building';
import { RESIDENTIAL_LOW } from '@domain/config/presets';
import { callsFor, claimedByOthers, stopsFor, travelTime } from '@domain/dispatch/assignment';
import { describe, expect, it } from 'vitest';
import { call, carAt, contextWith, hop } from '../../helpers/domainDispatch';

describe('claimedByOthers', () => {
  const asking = carAt(0, { index: 0, activity: 'moving', target: 7 });

  it.each([
    ['a moving car claims where it is heading', { activity: 'moving', target: 5 }, [5]],
    ['a moving car with nowhere to go claims nothing', { activity: 'moving', target: null }, []],
    ['a car with its doors open claims its own floor', { activity: 'doors', target: 6 }, [3]],
    ['an idle car claims nothing', { activity: 'idle', target: 6 }, []],
    ['a parking car claims nothing', { activity: 'parking', target: 6 }, []],
  ] as const)('%s', (_what, overrides, claimed) => {
    const other = carAt(3, { index: 1, ...overrides });
    expect([...claimedByOthers(asking, contextWith([asking, other], []))]).toEqual(claimed);
  });

  it('never counts the asking car’s own claim', () => {
    expect(claimedByOthers(asking, contextWith([asking], [])).size).toBe(0);
  });
});

describe('callsFor', () => {
  const owned = (
    car: ReturnType<typeof carAt>,
    cars: Parameters<typeof contextWith>[0],
    floor = 3,
  ) => callsFor(car, contextWith(cars, [call(floor, 'up')])).length === 1;

  it('gives a call to the nearer of two idle cars, whichever is listed first', () => {
    const low = carAt(0, { index: 0 });
    const high = carAt(5, { index: 1 });
    expect(owned(low, [low, high], 4)).toBe(false);
    expect(owned(high, [low, high], 4)).toBe(true);
    expect(owned(high, [high, low], 4)).toBe(true);
  });

  it('breaks a tie by car index, whichever is listed first', () => {
    const first = carAt(2, { index: 0 });
    const second = carAt(4, { index: 1 });
    expect(owned(first, [second, first])).toBe(true);
    expect(owned(second, [second, first])).toBe(false);
  });

  it('ignores a full car however near it is', () => {
    const full = carAt(3, { index: 0, spaceUsed: 6 });
    const free = carAt(0, { index: 1 });
    expect(owned(free, [full, free], 3)).toBe(true);
  });

  it('ignores a car that is busy with doors or travel', () => {
    const busy = carAt(3, { index: 0, activity: 'doors' });
    const free = carAt(0, { index: 1 });
    expect(owned(free, [busy, free], 4)).toBe(true);
  });

  it('lets a full car answer nothing, even a call that needs no room', () => {
    const full = carAt(3, { spaceUsed: 6 });
    const needsNothing = call(3, 'up', 0, { smallestSpace: 0 });
    expect(callsFor(full, contextWith([full], [needsNothing]))).toEqual([]);
  });

  it('answers a call that needs exactly the room left, and not one that needs more', () => {
    const car = carAt(3, { spaceUsed: 4 });
    expect(
      callsFor(car, contextWith([car], [call(3, 'up', 0, { smallestSpace: 2 })])),
    ).toHaveLength(1);
    expect(
      callsFor(car, contextWith([car], [call(3, 'up', 0, { smallestSpace: 3 })])),
    ).toHaveLength(0);
  });

  it('leaves a floor another car is serving', () => {
    const serving = carAt(1, { index: 1, activity: 'moving', target: 3 });
    const car = carAt(3, { index: 0 });
    const context = contextWith([car, serving], [call(3, 'up'), call(2, 'up')]);
    expect(callsFor(car, context).map((c) => c.floor)).toEqual([2]);
  });
});

describe('stopsFor', () => {
  it('lists passenger destinations first, then owned calls, without repeats', () => {
    const car = carAt(0, { carCalls: [3, 5] });
    const context = contextWith([car], [call(5, 'up'), call(2, 'up')]);
    expect(stopsFor(car, context)).toEqual([3, 5, 2]);
  });
});

describe('travelTime', () => {
  const context = contextWith([], []);

  it('is the performance time of the hop, in either direction', () => {
    expect(travelTime(1, 4, context)).toBe(hop(3));
    expect(travelTime(4, 1, context)).toBe(hop(3));
  });

  it('is nothing when the car is already there, even with doors that take time', () => {
    const slowDoors = contextWith([], [], Building.of(RESIDENTIAL_LOW));
    expect(travelTime(2, 2, slowDoors)).toBe(0);
  });

  it('is nothing for a building without cars', () => {
    const carless = contextWith([], [], Building.of({ ...RESIDENTIAL_LOW, cars: [] }));
    expect(travelTime(1, 4, carless)).toBe(0);
  });
});
