import { checkInvariants, timeToDestinationOf, waitOf } from '@domain/sim/invariants';
import type { Journey, SimResult } from '@domain/sim/types';
import { describe, expect, it } from 'vitest';
import { journey, resultOf } from '../../helpers/domainResult';
import { passenger, streamOf } from '../../helpers/domainStream';

const stream = streamOf([passenger({ id: 1, origin: 0, destination: 3, arrivalTime: 0 })]);
const delivered = journey({ passengerId: 1 });
const walked = journey({ passengerId: 1, boardedAt: null, arrivedAt: null, abandonedAt: 30 });
const waiting = journey({ passengerId: 1, boardedAt: null, arrivedAt: null });

const check = (journeys: Journey[], overrides: Partial<SimResult> = {}, from = stream) =>
  checkInvariants(from, resultOf(journeys, overrides));

describe('a run that breaks nothing', () => {
  it.each([
    ['somebody delivered', [delivered], {}],
    ['somebody who took the stairs', [walked], {}],
    ['somebody still waiting with no car moved', [waiting], { carStarts: 0 }],
    ['boarding the instant they pressed', [{ ...delivered, boardedAt: 0 }], {}],
    ['arriving the instant they boarded', [{ ...delivered, arrivedAt: 10 }], {}],
    ['giving up the instant they pressed', [{ ...walked, abandonedAt: 0 }], {}],
  ] as const)('is clean for %s', (_what, journeys, overrides) => {
    expect(check([...journeys], overrides)).toEqual([]);
  });

  it('is clean for somebody who pressed late and is still waiting', () => {
    const late = streamOf([passenger({ id: 1, origin: 0, destination: 3, arrivalTime: 5 })]);
    expect(check([{ ...waiting, calledAt: 5 }], { carStarts: 0 }, late)).toEqual([]);
  });

  it('is clean for nobody at all', () => {
    expect(check([], { carStarts: 0 }, streamOf([]))).toEqual([]);
  });
});

describe('each invariant fires on a crafted violation', () => {
  it.each([
    [
      'a lost passenger',
      [],
      {},
      '1 people asked for a lift but 0 journeys came back. Nobody may be lost.',
    ],
    [
      'a journey nobody asked for',
      [journey({ passengerId: 9 })],
      {},
      'Journey 9 belongs to no passenger in the stream.',
    ],
    [
      'a different origin',
      [{ ...delivered, origin: 1 }],
      {},
      'Passenger 1 wanted 0 → 3 but the journey says 1 → 3.',
    ],
    [
      'a different destination',
      [{ ...delivered, destination: 2 }],
      {},
      'Passenger 1 wanted 0 → 3 but the journey says 0 → 2.',
    ],
    [
      'a different calling time',
      [{ ...delivered, calledAt: 5 }],
      {},
      'Passenger 1 called at a different time than they arrived.',
    ],
    [
      'boarding before pressing',
      [{ ...delivered, boardedAt: -1 }],
      {},
      'Passenger 1 boarded before pressing the button.',
    ],
    [
      'arriving without boarding',
      [{ ...delivered, boardedAt: null }],
      {},
      'Passenger 1 arrived without ever boarding.',
    ],
    [
      'arriving before boarding',
      [{ ...delivered, arrivedAt: 5 }],
      {},
      'Passenger 1 arrived before boarding.',
    ],
    [
      'a negative left-behind count',
      [{ ...delivered, leftBehind: -1 }],
      {},
      'Passenger 1 was left behind a negative number of times.',
    ],
    [
      'taking the stairs after boarding',
      [{ ...walked, boardedAt: 10 }],
      {},
      'Passenger 1 took the stairs after getting in the lift.',
    ],
    [
      'giving up before pressing',
      [{ ...walked, abandonedAt: -1 }],
      {},
      'Passenger 1 gave up before pressing the button.',
    ],
    [
      'taking stairs that were no option',
      [{ ...walked, couldUseStairs: false }],
      {},
      'Passenger 1 took the stairs, but the stairs were not an option for them. Somebody with ' +
        'a pram waits, however long it takes.',
    ],
    [
      'a wrong unfinished count',
      [delivered],
      { unfinished: 1 },
      'The result says 1 unfinished journeys but 0 are neither delivered nor gone up the stairs.',
    ],
    [
      'a wrong abandoned count',
      [delivered],
      { abandoned: 1 },
      'The result says 1 people took the stairs but 0 journeys say so.',
    ],
    [
      'a negative distance',
      [delivered],
      { carDistance: -1 },
      'Cars travelled a negative distance.',
    ],
    [
      'a negative number of starts',
      [delivered],
      { carStarts: -1 },
      'Cars set off a negative number of times.',
    ],
    [
      'carrying somebody without a car moving',
      [delivered],
      { carStarts: 0 },
      'Somebody was carried without any car ever setting off.',
    ],
  ] as const)('%s', (_what, journeys, overrides, message) => {
    expect(check([...journeys], overrides)).toEqual([message]);
  });

  it('reports every problem, not just the first', () => {
    const problems = check([{ ...delivered, boardedAt: null, leftBehind: -1 }]);
    expect(problems).toEqual([
      'Passenger 1 arrived without ever boarding.',
      'Passenger 1 was left behind a negative number of times.',
    ]);
  });
});

describe('journey timings', () => {
  it('measures the wait from pressing to boarding', () => {
    expect(waitOf({ ...delivered, calledAt: 4, boardedAt: 10 })).toBe(6);
    expect(waitOf({ ...delivered, boardedAt: null })).toBeNull();
  });

  it('measures the journey from pressing to stepping out', () => {
    expect(timeToDestinationOf({ ...delivered, calledAt: 4, arrivedAt: 40 })).toBe(36);
    expect(timeToDestinationOf({ ...delivered, arrivedAt: null })).toBeNull();
  });
});
