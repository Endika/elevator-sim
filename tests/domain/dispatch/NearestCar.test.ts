import { nearestCar } from '@domain/dispatch/NearestCar';
import { describe, expect, it } from 'vitest';
import { call, carAt, contextWith } from '../../helpers/domainDispatch';

describe('nearest-car', () => {
  it.each([
    ['takes the closer of two passenger destinations', 3, [0, 5], 5],
    ['takes the lower of two equally close destinations', 4, [6, 2], 2],
    ['takes the lower of two equally close destinations, in the other order', 4, [2, 6], 2],
  ])('%s', (_what, floor, carCalls, expected) => {
    const car = carAt(floor, { carCalls });
    expect(nearestCar.nextStop(car, contextWith([car], []))).toBe(expected);
  });

  it('weighs passenger destinations and owned calls together', () => {
    const car = carAt(3, { carCalls: [7] });
    expect(nearestCar.nextStop(car, contextWith([car], [call(2, 'up')]))).toBe(2);
  });

  it('boards everybody and has nothing to do when idle', () => {
    const car = carAt(3);
    const context = contextWith([car], []);
    expect(nearestCar.name).toBe('nearest-car');
    expect(nearestCar.nextStop(car, context)).toBeNull();
    expect(nearestCar.boardingDirection(car, context)).toBe('any');
  });
});
