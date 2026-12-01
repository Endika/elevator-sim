import { fcfs } from '@domain/dispatch/Fcfs';
import { describe, expect, it } from 'vitest';
import { call, carAt, contextWith } from '../../helpers/domainDispatch';

describe('fcfs', () => {
  it('breaks a tie between calls pressed together by the lower floor', () => {
    const car = carAt(4);
    expect(fcfs.nextStop(car, contextWith([car], [call(5, 'up', 50), call(2, 'up', 50)]))).toBe(2);
  });

  it('answers the older of two calls before the nearer', () => {
    const car = carAt(4);
    expect(fcfs.nextStop(car, contextWith([car], [call(5, 'up', 60), call(0, 'up', 50)]))).toBe(0);
  });

  it('has nothing to do when nobody is waiting, and boards everybody', () => {
    const car = carAt(4);
    expect(fcfs.nextStop(car, contextWith([car], []))).toBeNull();
    expect(fcfs.boardingDirection(car, contextWith([car], []))).toBe('any');
  });
});
