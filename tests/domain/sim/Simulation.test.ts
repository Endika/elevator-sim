import { Building } from '@domain/building/Building';
import type { BuildingConfig, FloorId, IdlePolicy } from '@domain/config/BuildingConfig';
import { RESIDENTIAL_CAR } from '@domain/config/PhysicsDefaults';
import { RESIDENTIAL_LOW } from '@domain/config/presets';
import { TEXTBOOK_BEHAVIOUR, type TrafficConfig } from '@domain/config/TrafficConfig';
import type { CarView, Dispatcher, HallCall } from '@domain/ports/Dispatcher';
import { checkInvariants, timeToDestinationOf, waitOf } from '@domain/sim/invariants';
import { flightTime } from '@domain/sim/Kinematics';
import { directionOf, runSimulation } from '@domain/sim/Simulation';
import { generateStream, type PassengerStream } from '@domain/traffic/PassengerStream';
import { describe, expect, it } from 'vitest';
import { passenger, streamOf } from '../../helpers/domainStream';

/** An in-memory fake, not a mock: it really decides, it is just the simplest thing that can. */
const nearestFirst: Dispatcher = {
  name: 'test-nearest',
  nextStop(car, context) {
    const nearest = (floors: readonly FloorId[]): FloorId | null =>
      floors.length === 0
        ? null
        : ([...floors].sort(
            (a, b) => Math.abs(a - car.floor) - Math.abs(b - car.floor) || a - b,
          )[0] ?? null);

    if (car.carCalls.length > 0) return nearest(car.carCalls);

    // Stable assignment: call i belongs to car i mod carCount. Ranking cars by who happens to
    // be free instead would let two cars chase the same call, because the ranking shifts as
    // each car decides.
    const mine = context.hallCalls.filter((_, index) => index % context.cars.length === car.index);
    return mine.length > 0 ? nearest(mine.map((call) => call.floor)) : null;
  },
  boardingDirection: () => 'any',
};

function handMadeStream(
  passengers: readonly { id: number; arrivalTime: number; origin: number; destination: number }[],
  durationSeconds = 600,
): PassengerStream {
  return {
    seed: 0,
    building: RESIDENTIAL_LOW.name,
    pattern: 'hand-made',
    durationSeconds,
    // Hand-made passengers behave like the textbook: they never squeeze in the wrong way and
    // never give up, so these tests measure the lift and nothing else.
    passengers: passengers.map((passenger) => ({
      ...passenger,
      boardsAnyDirection: false,
      canUseStairs: false,
      patienceSeconds: null,
      spaceUnits: 1,
      doorHoldSeconds: 0,
    })),
  };
}

const residential = Building.of(RESIDENTIAL_LOW);

const TRAFFIC: TrafficConfig = {
  pattern: 'residential-sparse',
  durationSeconds: 1800,
  demandPercentPer5Min: 12,
  burstiness: 1,
  ...TEXTBOOK_BEHAVIOUR,
};

describe('a single journey, timed by hand', () => {
  // Every timing component is checked: a wrong one here is wrong everywhere downstream, and
  // still looks plausible.
  const stream = handMadeStream([{ id: 1, arrivalTime: 10, origin: 0, destination: 3 }]);
  const result = runSimulation({
    building: Building.of({ ...RESIDENTIAL_LOW, idlePolicy: 'stay-put' }),
    stream,
    dispatcher: nearestFirst,
    trace: true,
  });
  const journey = result.journeys[0];
  const car = RESIDENTIAL_CAR;

  it('delivers the passenger', () => {
    expect(result.unfinished).toBe(0);
    expect(journey?.arrivedAt).not.toBeNull();
  });

  it('boards them after the doors open and they walk in', () => {
    // Doors open in place (no advance opening, there was no trip), then one transfer time.
    expect(journey?.boardedAt).toBeCloseTo(10 + car.doorOpenTime + car.passengerTransferTime, 6);
  });

  it('arrives after close, start delay, flight, levelling, opening and stepping out', () => {
    const doorsClosed =
      10 + car.doorOpenTime + car.passengerTransferTime + car.doorDwellTime + car.doorCloseTime;
    const distance = 3 * 2.8;
    const travel = car.startDelay + flightTime(distance, car) + car.levellingDelay;
    const doorsOpenThere = doorsClosed + travel + (car.doorOpenTime - car.advanceDoorOpenTime);
    expect(journey?.arrivedAt).toBeCloseTo(doorsOpenThere + car.passengerTransferTime, 6);
  });

  it('lands in the ballpark a real lift would', () => {
    // Roughly 25 s from button to stepping out, three floors up. A wholesale modelling error
    // would not sit in this band.
    expect(timeToDestinationOf(journey!) ?? 0).toBeGreaterThan(15);
    expect(timeToDestinationOf(journey!) ?? 0).toBeLessThan(40);
  });

  it('counts one departure and the distance travelled', () => {
    expect(result.carStarts).toBe(1);
    expect(result.carDistance).toBeCloseTo(8.4, 6);
  });

  it('runs the door and travel phases in order', () => {
    const kinds = result.trace?.map((entry) => entry.kind) ?? [];
    expect(kinds).toEqual([
      'opens',
      'transfers',
      'closes',
      'departs',
      'arrives',
      'transfers',
      'closes',
    ]);
  });
});

describe('determinism', () => {
  it('produces an identical result for an identical run', () => {
    const stream = generateStream(residential, TRAFFIC, 5);
    const once = runSimulation({ building: residential, stream, dispatcher: nearestFirst });
    const twice = runSimulation({ building: residential, stream, dispatcher: nearestFirst });
    expect(once).toEqual(twice);
  });

  it('gives every algorithm the same demand to face', () => {
    const stream = generateStream(residential, TRAFFIC, 5);
    const before = JSON.stringify(stream);
    runSimulation({ building: residential, stream, dispatcher: nearestFirst });
    expect(JSON.stringify(stream)).toBe(before);
  });
});

describe('invariants hold on a full run', () => {
  const stream = generateStream(residential, TRAFFIC, 7);
  const result = runSimulation({
    building: residential,
    stream,
    dispatcher: nearestFirst,
    trace: true,
  });

  it('loses nobody', () => {
    expect(checkInvariants(stream, result)).toEqual([]);
  });

  it('carries everybody who called', () => {
    expect(result.journeys).toHaveLength(stream.passengers.length);
    expect(result.unfinished).toBe(0);
  });

  it('never exceeds the car capacity', () => {
    for (const entry of result.trace ?? []) {
      expect(entry.onboard).toBeLessThanOrEqual(RESIDENTIAL_CAR.capacity);
    }
  });

  it('never records a negative wait', () => {
    for (const journey of result.journeys) {
      const wait = waitOf(journey);
      if (wait !== null) expect(wait).toBeGreaterThanOrEqual(0);
    }
  });

  it('rides take time, nobody teleports', () => {
    for (const journey of result.journeys) {
      if (journey.boardedAt !== null && journey.arrivedAt !== null) {
        expect(journey.arrivedAt).toBeGreaterThan(journey.boardedAt);
      }
    }
  });
});

describe('a full car leaves people behind rather than swallowing them', () => {
  const tiny = Building.of({
    ...RESIDENTIAL_LOW,
    cars: [{ ...RESIDENTIAL_CAR, capacity: 1 }],
    idlePolicy: 'stay-put',
  });
  // Four people at the ground floor at the same instant, one seat.
  const stream = handMadeStream([
    { id: 1, arrivalTime: 0, origin: 0, destination: 5 },
    { id: 2, arrivalTime: 0, origin: 0, destination: 6 },
    { id: 3, arrivalTime: 0, origin: 0, destination: 7 },
    { id: 4, arrivalTime: 0, origin: 0, destination: 4 },
  ]);
  const result = runSimulation({ building: tiny, stream, dispatcher: nearestFirst, trace: true });

  it('records the people it could not take', () => {
    expect(result.journeys.some((journey) => journey.leftBehind > 0)).toBe(true);
  });

  it('still delivers all four eventually', () => {
    expect(result.unfinished).toBe(0);
    expect(checkInvariants(stream, result)).toEqual([]);
  });

  it('never carries two people in a one-person car', () => {
    for (const entry of result.trace ?? []) {
      expect(entry.onboard).toBeLessThanOrEqual(1);
    }
  });
});

describe('idle policy is a separate dimension from dispatch', () => {
  const stream = handMadeStream([{ id: 1, arrivalTime: 0, origin: 0, destination: 5 }]);

  it('leaves the car where it finished when told to stay put', () => {
    const result = runSimulation({
      building: residential,
      stream,
      dispatcher: nearestFirst,
      idlePolicy: 'stay-put',
      trace: true,
    });
    expect(result.trace?.some((entry) => entry.kind === 'parks')).toBe(false);
    expect(result.trace?.at(-1)?.floor).toBe(5);
  });

  it('sends the car back to the entrance when told to', () => {
    const result = runSimulation({
      building: residential,
      stream,
      dispatcher: nearestFirst,
      idlePolicy: 'return-to-entrance',
      trace: true,
    });
    expect(result.trace?.some((entry) => entry.kind === 'parks')).toBe(true);
    expect(result.trace?.at(-1)?.floor).toBe(0);
  });

  it('costs extra starts and distance to park', () => {
    const stay = runSimulation({
      building: residential,
      stream,
      dispatcher: nearestFirst,
      idlePolicy: 'stay-put',
    });
    const park = runSimulation({
      building: residential,
      stream,
      dispatcher: nearestFirst,
      idlePolicy: 'return-to-entrance',
    });
    expect(park.carStarts).toBeGreaterThan(stay.carStarts);
    expect(park.carDistance).toBeGreaterThan(stay.carDistance);
  });
});

describe('several cars', () => {
  it('runs a six-car tower with no special casing in the engine', () => {
    const stream = generateStream(residential, TRAFFIC, 3);
    const sixCars = Building.of({
      ...RESIDENTIAL_LOW,
      cars: Array.from({ length: 6 }, () => RESIDENTIAL_CAR),
    });
    const result = runSimulation({ building: sixCars, stream, dispatcher: nearestFirst });
    expect(checkInvariants(stream, result)).toEqual([]);
    expect(result.unfinished).toBe(0);
  });
});

describe('refusing to hide a broken dispatcher', () => {
  it('rejects a stop at a floor the building does not have', () => {
    const offPiste: Dispatcher = {
      name: 'off-piste',
      nextStop: () => 99,
      boardingDirection: () => 'any',
    };
    const stream = handMadeStream([{ id: 1, arrivalTime: 0, origin: 0, destination: 3 }]);
    expect(() => runSimulation({ building: residential, stream, dispatcher: offPiste })).toThrow(
      /which does not exist/,
    );
  });

  it('rejects a dispatcher that parks a car on a pointless loop', () => {
    // Always stops at floor 2, where nobody ever is. A real lift would never, and a silent
    // infinite loop is worse than a crash.
    const pointless: Dispatcher = {
      name: 'pointless',
      nextStop: () => 2,
      boardingDirection: () => 'up',
    };
    const stream = handMadeStream([{ id: 1, arrivalTime: 0, origin: 0, destination: 3 }]);
    expect(() => runSimulation({ building: residential, stream, dispatcher: pointless })).toThrow(
      /dispatcher bug, not a slow lift/,
    );
  });
});

describe('running out of time', () => {
  it('reports unfinished journeys instead of pretending they arrived', () => {
    const stream = handMadeStream([{ id: 1, arrivalTime: 0, origin: 0, destination: 7 }], 1);
    const result = runSimulation({
      building: residential,
      stream,
      dispatcher: nearestFirst,
      drainSeconds: 0,
    });
    expect(result.unfinished).toBe(1);
    expect(result.journeys[0]?.arrivedAt).toBeNull();
    expect(checkInvariants(stream, result)).toEqual([]);
  });
});

describe('what the dispatcher is shown', () => {
  interface Snapshot {
    time: number;
    cars: readonly CarView[];
    calls: readonly HallCall[];
  }

  const watcher = (seen: Snapshot[], next: Dispatcher['nextStop'] = () => null): Dispatcher => ({
    name: 'watcher',
    nextStop(car, context) {
      seen.push({ time: context.now, cars: context.cars, calls: context.hallCalls });
      return next(car, context);
    },
    boardingDirection: () => 'any',
  });

  const crowd = streamOf([
    passenger({ id: 1, arrivalTime: 2, origin: 3, destination: 5 }),
    passenger({ id: 2, arrivalTime: 4, origin: 3, destination: 1, spaceUnits: 2 }),
    passenger({ id: 3, arrivalTime: 6, origin: 3, destination: 6, spaceUnits: 3 }),
    passenger({ id: 4, arrivalTime: 8, origin: 5, destination: 0 }),
  ]);

  const callsSeen = (landingButtons: BuildingConfig['landingButtons']) => {
    const seen: Snapshot[] = [];
    runSimulation({
      building: Building.of({ ...RESIDENTIAL_LOW, landingButtons, idlePolicy: 'stay-put' }),
      stream: crowd,
      dispatcher: watcher(seen),
      drainSeconds: 100,
    });
    return seen.at(-1)?.calls;
  };

  it('shows an up and a down call per floor, with the oldest waiting and the smallest space', () => {
    expect(callsSeen('up-and-down')).toEqual([
      { floor: 3, direction: 'up', since: 2, waiting: 2, smallestSpace: 1 },
      { floor: 3, direction: 'down', since: 4, waiting: 1, smallestSpace: 2 },
      { floor: 5, direction: 'down', since: 8, waiting: 1, smallestSpace: 1 },
    ]);
  });

  it('shows one down call per floor where the landing has a single button', () => {
    expect(callsSeen('down-only')).toEqual([
      { floor: 3, direction: 'down', since: 2, waiting: 3, smallestSpace: 1 },
      { floor: 5, direction: 'down', since: 8, waiting: 1, smallestSpace: 1 },
    ]);
  });

  it('shows both directions where one button stops a car either way', () => {
    expect(callsSeen('single-any-direction')).toEqual([
      { floor: 3, direction: 'up', since: 2, waiting: 3, smallestSpace: 1 },
      { floor: 3, direction: 'down', since: 2, waiting: 3, smallestSpace: 1 },
      { floor: 5, direction: 'up', since: 8, waiting: 1, smallestSpace: 1 },
      { floor: 5, direction: 'down', since: 8, waiting: 1, smallestSpace: 1 },
    ]);
  });

  it('shows each car’s activity and idle time to the others', () => {
    const seen: Snapshot[] = [];
    const twoCars = Building.of({
      ...RESIDENTIAL_LOW,
      cars: [RESIDENTIAL_CAR, RESIDENTIAL_CAR],
      idlePolicy: 'return-to-entrance',
    });
    const first = streamOf([
      passenger({ id: 1, arrivalTime: 0, origin: 0, destination: 5 }),
      passenger({ id: 2, arrivalTime: 15, origin: 1, destination: 2 }),
    ]);
    const lead: Dispatcher['nextStop'] = (car, context) =>
      car.index === 0 ? (car.carCalls[0] ?? context.hallCalls[0]?.floor ?? null) : null;
    const run = (stream: PassengerStream, log: Snapshot[]) =>
      runSimulation({
        building: twoCars,
        stream,
        dispatcher: watcher(log, lead),
        drainSeconds: 200,
        trace: true,
      });
    const leaves = run(first, []).trace?.find((entry) => entry.kind === 'parks')?.time ?? 0;
    const third = passenger({ id: 3, arrivalTime: leaves + 1, origin: 1, destination: 2 });
    run(streamOf([...first.passengers, third]), seen);
    const activities = new Set(
      seen.flatMap((snapshot) => snapshot.cars.map((car) => car.activity)),
    );
    expect(activities).toEqual(new Set(['idle', 'doors', 'moving', 'parking']));
    const moving = seen.flatMap((s) => s.cars).find((car) => car.activity === 'moving');
    expect(moving?.target).toBe(5);
    expect(moving?.idleSince).toBeNull();
  });
});

describe('boundaries and failures of the engine', () => {
  const one = (arrivalTime: number) =>
    streamOf([passenger({ arrivalTime })], { durationSeconds: 10 });

  it('works out the direction of somebody going nowhere as down', () => {
    expect(directionOf(passenger({ origin: 3, destination: 3 }))).toBe('down');
    expect(directionOf(passenger({ origin: 3, destination: 4 }))).toBe('up');
  });

  it('will not start in a building without floors', () => {
    const hollow = Building.of({ ...RESIDENTIAL_LOW, floors: [] });
    expect(() =>
      runSimulation({ building: hollow, stream: streamOf([]), dispatcher: nearestFirst }),
    ).toThrow('The building has no floors to start from.');
  });

  it('starts every car at the first floor of a building with no entrance', () => {
    const noEntrance = Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) => ({ ...floor, isEntrance: false })),
    });
    const result = runSimulation({
      building: noEntrance,
      stream: streamOf([passenger({ origin: 0, destination: 0 })]),
      dispatcher: nearestFirst,
      trace: true,
    });
    expect(result.trace?.[0]).toMatchObject({ kind: 'opens', floor: 0 });
  });

  it('handles an event that falls exactly on the horizon', () => {
    const result = runSimulation({
      building: residential,
      stream: one(10),
      dispatcher: nearestFirst,
      drainSeconds: 0,
    });
    expect(result.journeys).toHaveLength(1);
    expect(result.unfinished).toBe(1);
  });

  it('refuses a stream whose passengers arrive after the horizon', () => {
    expect(() =>
      runSimulation({
        building: residential,
        stream: one(20),
        dispatcher: nearestFirst,
        drainSeconds: 0,
      }),
    ).toThrow('Passenger 1 was never registered.');
  });

  it('returns a trace only when asked for one', () => {
    const run = (trace: boolean) =>
      runSimulation({ building: residential, stream: one(1), dispatcher: nearestFirst, trace });
    expect(run(false)).not.toHaveProperty('trace');
    expect(run(true).trace).toBeDefined();
  });

  it('says which dispatcher is stuck, on which car and floor', () => {
    const pointless: Dispatcher = {
      name: 'pointless',
      nextStop: () => 2,
      boardingDirection: () => 'up',
    };
    const stream = streamOf([passenger({ origin: 0, destination: 3 })]);
    expect(() => runSimulation({ building: residential, stream, dispatcher: pointless })).toThrow(
      'pointless keeps stopping car 1 at floor 2 with nobody getting in or out. That is a ' +
        'dispatcher bug, not a slow lift.',
    );
  });
});

describe('parking', () => {
  const lone = streamOf([passenger({ arrivalTime: 0, origin: 0, destination: 5 })]);
  const parkedAt = (idlePolicy: IdlePolicy) =>
    runSimulation({
      building: residential,
      stream: lone,
      dispatcher: nearestFirst,
      idlePolicy,
      trace: true,
    })
      .trace?.filter((entry) => entry.kind === 'parked')
      .map((entry) => entry.floor);

  it.each([
    ['stay-put', []],
    ['return-to-entrance', [0]],
    ['park-at-busiest', [1]],
    ['park-at-middle', [4]],
  ] as const)('%s parks the car at %j', (policy, floors) => {
    expect(parkedAt(policy)).toEqual(floors);
  });

  it('answers somebody who calls while the car is on its way to park', () => {
    const quiet = runSimulation({
      building: residential,
      stream: lone,
      dispatcher: nearestFirst,
      idlePolicy: 'return-to-entrance',
      trace: true,
    });
    const leaves = quiet.trace?.find((entry) => entry.kind === 'parks')?.time ?? 0;
    const caller = passenger({ id: 2, arrivalTime: leaves + 1, origin: 2, destination: 4 });
    const busy = runSimulation({
      building: residential,
      stream: streamOf([...lone.passengers, caller]),
      dispatcher: nearestFirst,
      idlePolicy: 'return-to-entrance',
    });
    expect(busy.unfinished).toBe(0);
  });

  it('tells the dispatcher how long a car has been idle', () => {
    const seen: { time: number; idleSince: number | null }[] = [];
    const recorder: Dispatcher = {
      ...nearestFirst,
      nextStop(car, context) {
        seen.push({ time: context.now, idleSince: car.idleSince });
        return nearestFirst.nextStop(car, context);
      },
    };
    const result = runSimulation({
      building: residential,
      stream: lone,
      dispatcher: recorder,
      idlePolicy: 'stay-put',
      trace: true,
    });
    const closed = result.trace?.filter((entry) => entry.kind === 'closes').at(-1)?.time ?? 0;
    const later = seen.at(-1);
    expect(later?.time).toBe(closed + RESIDENTIAL_LOW.idleDelaySeconds);
    expect(later?.idleSince).toBe(closed);
  });
});

describe('timing and state details', () => {
  const onePassenger = (arrivalTime: number) =>
    streamOf([passenger({ arrivalTime })], { durationSeconds: 10 });

  it('stops processing at the stream duration plus the drain given', () => {
    const run = (arrivalTime: number) => () =>
      runSimulation({
        building: residential,
        stream: onePassenger(arrivalTime),
        dispatcher: nearestFirst,
        drainSeconds: 20,
      });
    expect(run(30)().journeys).toHaveLength(1);
    expect(run(35)).toThrow('Passenger 1 was never registered.');
  });

  it('lets the next person board after the last one has stepped out', () => {
    const stream = streamOf([
      passenger({ id: 1, arrivalTime: 0, origin: 0, destination: 3 }),
      passenger({ id: 2, arrivalTime: 0, origin: 3, destination: 0 }),
    ]);
    const result = runSimulation({
      building: Building.of({ ...RESIDENTIAL_LOW, idlePolicy: 'stay-put' }),
      stream,
      dispatcher: nearestFirst,
    });
    const [out, back] = result.journeys;
    expect((back?.boardedAt ?? 0) - (out?.arrivedAt ?? 0)).toBeCloseTo(
      RESIDENTIAL_CAR.passengerTransferTime,
      9,
    );
  });

  it('allows three fruitless stops in a row but not four', () => {
    const stream = streamOf([passenger({ arrivalTime: 0, origin: 0, destination: 3 })]);
    const stalling = (stops: number): Dispatcher => {
      let asked = 0;
      return {
        name: 'staller',
        nextStop(car, context) {
          asked += 1;
          return asked <= stops ? 2 : nearestFirst.nextStop(car, context);
        },
        boardingDirection: () => 'any',
      };
    };
    const run = (stops: number) =>
      runSimulation({ building: residential, stream, dispatcher: stalling(stops) });
    expect(run(3).unfinished).toBe(0);
    expect(() => run(4)).toThrow('keeps stopping car 1 at floor 2');
  });

  it('answers a call that only shows up when the idle check looks again', () => {
    let asked = 0;
    const slow: Dispatcher = {
      name: 'slow',
      nextStop(car, context) {
        asked += 1;
        return asked === 1 ? null : nearestFirst.nextStop(car, context);
      },
      boardingDirection: () => 'any',
    };
    const stream = streamOf([passenger({ arrivalTime: 0, origin: 3, destination: 0 })]);
    const result = runSimulation({
      building: Building.of({ ...RESIDENTIAL_LOW, idlePolicy: 'stay-put' }),
      stream,
      dispatcher: slow,
    });
    expect(result.unfinished).toBe(0);
  });

  it('shows the dispatcher which way each car last departed', () => {
    const directions: (string | null)[] = [];
    const watching: Dispatcher = {
      ...nearestFirst,
      nextStop(car, context) {
        directions.push(car.direction);
        return nearestFirst.nextStop(car, context);
      },
    };
    runSimulation({
      building: Building.of({ ...RESIDENTIAL_LOW, idlePolicy: 'stay-put' }),
      stream: streamOf([passenger({ arrivalTime: 0, origin: 4, destination: 0 })]),
      dispatcher: watching,
    });
    expect(directions).toContain('up');
    expect(directions).toContain('down');
  });
});
