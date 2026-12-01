import { clairvoyantOf, cost } from '@domain/dispatch/Clairvoyant';
import { describe, expect, it } from 'vitest';
import { call, carAt, contextWith, hop, NOW } from '../../helpers/domainDispatch';
import { passenger, streamOf } from '../../helpers/domainStream';

// Car at the ground floor, idle. A passenger at floor 3 is reachable in time when
// arrival + 2 <= 100 + hop(3), i.e. no later than 112.
const nextStopFor = (
  passengers: ReturnType<typeof passenger>[],
  options: {
    horizon?: number;
    car?: ReturnType<typeof carAt>;
    others?: ReturnType<typeof carAt>[];
  } = {},
) => {
  const car = options.car ?? carAt(0);
  const context = contextWith([car, ...(options.others ?? [])], []);
  return clairvoyantOf(streamOf(passengers), options.horizon).nextStop(car, context);
};
const at3 = (arrivalTime: number, overrides = {}) =>
  passenger({ id: 1, origin: 3, arrivalTime, ...overrides });

describe('which arrivals it will pre-position for', () => {
  it.each([
    ['somebody who arrives just in time for the car', 112, 3],
    ['not somebody the car would reach before they get there', 113, null],
    ['not somebody who is already there', 100, null],
    ['somebody a second from now', 101, 3],
  ])('%s', (_what, arrival, expected) => {
    expect(nextStopFor([at3(arrival)])).toBe(expected);
  });

  it('looks ahead exactly as far as its horizon', () => {
    expect(nextStopFor([at3(112)], { horizon: 12 })).toBe(3);
    expect(nextStopFor([at3(112)], { horizon: 11 })).toBeNull();
  });

  it('ignores people who have already arrived, however long ago', () => {
    expect(nextStopFor([at3(40)])).toBeNull();
  });

  it('skips somebody who needs more room than the car has left', () => {
    const car = carAt(0, { spaceUsed: 3 });
    expect(nextStopFor([at3(110, { spaceUnits: 3 })], { car })).toBe(3);
    expect(nextStopFor([at3(110, { spaceUnits: 4 })], { car })).toBeNull();
  });

  it('skips a floor another car has taken', () => {
    const other = carAt(5, { index: 1, activity: 'moving', target: 3 });
    expect(nextStopFor([at3(110)], { others: [other] })).toBeNull();
  });

  it('goes by arrival time, not by the order the stream lists people', () => {
    const car = carAt(4);
    const late = passenger({ id: 1, origin: 5, arrivalTime: 104 });
    const early = passenger({ id: 2, origin: 3, arrivalTime: 102 });
    expect(nextStopFor([late, early], { car })).toBe(3);
  });
});

describe('what it will wait for', () => {
  it('collects the call with the larger crowd first', () => {
    const car = carAt(3);
    const context = contextWith(
      [car],
      [call(2, 'up', 90, { waiting: 1 }), call(6, 'down', 90, { waiting: 5 })],
    );
    expect(clairvoyantOf(streamOf([])).nextStop(car, context)).toBe(6);
  });

  it('keeps the first of two stops that cost the same', () => {
    const forward = carAt(3, { carCalls: [2, 4] });
    const backward = carAt(3, { carCalls: [4, 2] });
    const dispatcher = clairvoyantOf(streamOf([]));
    expect(dispatcher.nextStop(forward, contextWith([forward], []))).toBe(2);
    expect(dispatcher.nextStop(backward, contextWith([backward], []))).toBe(4);
  });

  it('has nothing to do when nothing is coming', () => {
    const dispatcher = clairvoyantOf(streamOf([]));
    const car = carAt(3);
    expect(dispatcher.name).toBe('clairvoyant');
    expect(dispatcher.nextStop(car, contextWith([car], []))).toBeNull();
    expect(dispatcher.boardingDirection(car, contextWith([car], []))).toBe('any');
  });
});

describe('the cost of going to a stop', () => {
  const car = carAt(2, { carCalls: [5] });
  const calls = [call(1, 'up', 90, { waiting: 2 })];
  const costTo = (candidate: number, future: ReturnType<typeof passenger>[], c = car, k = calls) =>
    cost(candidate, c, contextWith([c], k), k, future);

  it('adds the people waiting, the people about to arrive and the people aboard', () => {
    const coming = [passenger({ origin: 4, arrivalTime: 105 })];
    const waitingNow = 2 * (10 + hop(1) + hop(2));
    const waitingSoon = NOW + hop(1) + hop(1) - 105;
    const riding = hop(1) + hop(2);
    expect(costTo(3, coming)).toBe(waitingNow + waitingSoon + riding);
  });

  it('counts nobody arriving later than the car gets there', () => {
    expect(costTo(3, [passenger({ origin: 4, arrivalTime: 150 })])).toBe(
      2 * (10 + hop(1) + hop(2)) + (hop(1) + hop(2)),
    );
  });

  it('charges no hop for a stop that is already the candidate', () => {
    const here = carAt(2, { carCalls: [2] });
    const there = [call(2, 'down', 95, { waiting: 3 })];
    expect(costTo(2, [passenger({ origin: 2, arrivalTime: 90 })], here, there)).toBe(
      3 * 5 + (NOW - 90) + 0,
    );
  });

  it('does not credit a call pressed in the future', () => {
    const c = carAt(0);
    const k = [call(1, 'up', NOW + 5)];
    expect(costTo(1, [], c, k)).toBe(hop(1));
  });
});
