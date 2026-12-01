import { collective } from '@domain/dispatch/Collective';
import { describe, expect, it } from 'vitest';
import { carAt, contextWith } from '../../helpers/domainDispatch';

describe('collective heading for a car with no committed direction', () => {
  it('turns towards the lower of two equally close passenger destinations', () => {
    const car = carAt(4, { carCalls: [6, 2] });
    expect(collective.nextStop(car, contextWith([car], []))).toBe(2);
  });

  it('turns up when everything is above', () => {
    const car = carAt(4, { carCalls: [6, 7] });
    expect(collective.nextStop(car, contextWith([car], []))).toBe(6);
  });

  it('boards the other way when it is idle with nobody waiting', () => {
    const car = carAt(4);
    expect(collective.boardingDirection(car, contextWith([car], []))).toBe('down');
  });
});
