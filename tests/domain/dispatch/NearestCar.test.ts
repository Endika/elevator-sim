import { nearestCar } from '@domain/dispatch/NearestCar';
import { describe, expect, it } from 'vitest';
import { carAt, contextWith } from '../../helpers/domainDispatch';

describe('nearest-car', () => {
  it.each([
    ['takes the lower of two equally close destinations', 4, [6, 2], 2],
    ['takes the lower of two equally close destinations, in the other order', 4, [2, 6], 2],
  ])('%s', (_what, floor, carCalls, expected) => {
    const car = carAt(floor, { carCalls });
    expect(nearestCar.nextStop(car, contextWith([car], []))).toBe(expected);
  });

  it('boards everybody and has nothing to do when idle', () => {
    const car = carAt(3);
    const context = contextWith([car], []);
    expect(nearestCar.name).toBe('nearest-car');
    expect(nearestCar.nextStop(car, context)).toBeNull();
    expect(nearestCar.boardingDirection(car, context)).toBe('any');
  });
});
