import { costOf, etd } from '@domain/dispatch/Etd';
import { describe, expect, it } from 'vitest';
import { call, carAt, contextWith, hop } from '../../helpers/domainDispatch';

describe('the cost of going to a stop', () => {
  it('adds every waiting call and every passenger aboard', () => {
    const car = carAt(2, { carCalls: [5] });
    const calls = [call(1, 'up', 90, { waiting: 2 })];
    const landing = 2 * (10 + hop(2) + hop(3));
    const ride = hop(2) + hop(1);
    expect(costOf(4, car, contextWith([car], calls), calls)).toBeCloseTo(landing + ride, 9);
  });
});

describe('etd chooses its next stop', () => {
  it('keeps the first of two stops that cost the same', () => {
    const forward = carAt(3, { carCalls: [2, 4] });
    const backward = carAt(3, { carCalls: [4, 2] });
    expect(etd.nextStop(forward, contextWith([forward], []))).toBe(2);
    expect(etd.nextStop(backward, contextWith([backward], []))).toBe(4);
  });

  it('prefers the stop that leaves the larger crowd waiting least', () => {
    const car = carAt(3);
    const crowd = [call(2, 'up', 90, { waiting: 1 }), call(6, 'down', 90, { waiting: 5 })];
    expect(etd.nextStop(car, contextWith([car], crowd))).toBe(6);
  });

  it('has nothing to do when nobody is waiting or aboard', () => {
    const car = carAt(3);
    expect(etd.name).toBe('etd');
    expect(etd.nextStop(car, contextWith([car], []))).toBeNull();
  });
});

describe('etd decides whom to board', () => {
  const at3 = (up: number, down: number, waiting = [1, 1]) => {
    const car = carAt(3);
    const calls = [
      call(3, 'up', up, { waiting: waiting[0] }),
      call(3, 'down', down, { waiting: waiting[1] }),
    ];
    return etd.boardingDirection(car, contextWith([car], calls));
  };

  it.each([
    ['a tie goes up', 95, 95, [1, 1], 'up'],
    ['a call pressed this very second still costs something', 100, 99, [1, 1], 'down'],
  ] as const)('%s', (_what, up, down, waiting, expected) => {
    expect(at3(up, down, [...waiting])).toBe(expected);
  });

  it('boards everybody when only one direction is waiting here', () => {
    const car = carAt(3);
    expect(etd.boardingDirection(car, contextWith([car], [call(3, 'up', 90)]))).toBe('any');
    expect(etd.boardingDirection(car, contextWith([car], [call(3, 'down', 90)]))).toBe('any');
  });

  it('boards everybody when the only calls are at other floors', () => {
    const car = carAt(3);
    const calls = [call(5, 'up', 90), call(5, 'down', 50, { waiting: 4 })];
    expect(etd.boardingDirection(car, contextWith([car], calls))).toBe('any');
  });
});
