import { RunTimeline } from '@application/RunTimeline';
import { buildingOf, DEFAULT_SCENARIO, trafficConfigOf } from '@application/Scenario';
import { Building } from '@domain/building/Building';
import { OFFICE_MID, RESIDENTIAL_LOW } from '@domain/config/presets';
import { collective } from '@domain/dispatch/Collective';
import { runSimulation } from '@domain/sim/Simulation';
import type { Journey } from '@domain/sim/types';
import { generateStream } from '@domain/traffic/PassengerStream';
import { beforeEach, describe, expect, it } from 'vitest';

const scenario = { ...DEFAULT_SCENARIO, durationMinutes: 10 };
const building = buildingOf(scenario);
const stream = generateStream(building, trafficConfigOf(scenario), 1);
const result = runSimulation({
  building,
  stream,
  dispatcher: collective,
  idlePolicy: 'stay-put',
  trace: true,
});
const timeline = new RunTimeline(building, result);

describe('positions', () => {
  it('stays within the shaft at every moment sampled', () => {
    const lowest = building.floors[0]?.id ?? 0;
    const highest = building.floors.at(-1)?.id ?? 0;
    for (let time = 0; time <= timeline.duration; time += 2) {
      for (const car of timeline.at(time).cars) {
        expect(car.position).toBeGreaterThanOrEqual(lowest);
        expect(car.position).toBeLessThanOrEqual(highest);
      }
    }
  });

  it('moves continuously, never jumping a floor between frames', () => {
    let previous = timeline.at(0).cars[0]?.position ?? 0;
    for (let time = 0.25; time <= timeline.duration; time += 0.25) {
      const position = timeline.at(time).cars[0]?.position ?? 0;
      expect(Math.abs(position - previous)).toBeLessThan(1);
      previous = position;
    }
  });

  it('sits exactly on a floor while the doors are open', () => {
    for (let time = 0; time <= timeline.duration; time += 1) {
      for (const car of timeline.at(time).cars) {
        if (car.doorsOpen) expect(car.position).toBeCloseTo(Math.round(car.position), 6);
      }
    }
  });
});

describe('waiting counts', () => {
  it('starts empty and ends empty', () => {
    expect([...timeline.at(0).waiting.values()].reduce((a, b) => a + b.total, 0)).toBe(0);
    const atEnd = timeline.at(timeline.duration).waiting;
    expect([...atEnd.values()].reduce((a, b) => a + b.total, 0)).toBe(0);
  });

  it('never counts more people than ever called from that floor', () => {
    for (let time = 0; time <= timeline.duration; time += 5) {
      for (const [floor, waiting] of timeline.at(time).waiting) {
        const everCalled = result.journeys.filter((journey) => journey.origin === floor).length;
        expect(waiting.total).toBeLessThanOrEqual(everCalled);
        expect(waiting.bulky).toBeLessThanOrEqual(waiting.total);
      }
    }
  });

  it('counts somebody the instant they press the button', () => {
    const first = result.journeys[0];
    if (!first) throw new Error('expected a journey');
    expect(timeline.at(first.calledAt).waiting.get(first.origin)?.total ?? 0).toBeGreaterThan(0);
  });
});

describe('people stepping in and out', () => {
  const transferTime = scenario.car.passengerTransferTime;

  it('shows somebody crossing the threshold in the moment before they board', () => {
    const journey = result.journeys.find((entry) => entry.boardedAt !== null);
    if (!journey?.boardedAt) throw new Error('expected somebody to board');

    const midway = journey.boardedAt - transferTime / 2;
    const boarding = timeline
      .at(midway)
      .transfers.filter((transfer) => transfer.direction === 'boarding');
    expect(boarding.some((transfer) => transfer.floor === journey.origin)).toBe(true);
  });

  it('shows somebody stepping out in the moment before they arrive', () => {
    const journey = result.journeys.find((entry) => entry.arrivedAt !== null);
    if (!journey?.arrivedAt) throw new Error('expected somebody to arrive');

    const alighting = timeline
      .at(journey.arrivedAt - transferTime / 2)
      .transfers.filter((transfer) => transfer.direction === 'alighting');
    expect(alighting.some((transfer) => transfer.floor === journey.destination)).toBe(true);
  });

  it('walks them from nought to one across exactly the transfer time', () => {
    const journey = result.journeys.find((entry) => entry.boardedAt !== null);
    if (!journey?.boardedAt) throw new Error('expected somebody to board');

    const at = (offset: number) =>
      timeline
        .at(journey.boardedAt! + offset)
        .transfers.find(
          (transfer) => transfer.direction === 'boarding' && transfer.floor === journey.origin,
        );

    expect(at(-transferTime + 0.01)?.progress).toBeLessThan(0.05);
    expect(at(0)?.progress).toBeCloseTo(1, 6);
    expect(at(-transferTime - 0.5)).toBeUndefined();
    expect(at(0.5)).toBeUndefined();
  });

  it('nobody is mid-step while the car is between floors', () => {
    for (let time = 0; time <= timeline.duration; time += 0.5) {
      const snapshot = timeline.at(time);
      if (snapshot.transfers.length === 0) continue;
      const car = snapshot.cars[0];
      if (!car) continue;
      expect(car.doorsOpen).toBe(true);
      expect(car.position).toBeCloseTo(Math.round(car.position), 6);
    }
  });

  it('never shows more people inside than the car holds', () => {
    for (let time = 0; time <= timeline.duration; time += 1) {
      for (const car of timeline.at(time).cars) {
        expect(car.onboard).toBeLessThanOrEqual(scenario.car.capacity);
      }
    }
  });
});

describe('the timeline reads the run rather than redoing it', () => {
  it('does not alter the result it was given', () => {
    const before = JSON.stringify(result.journeys);
    new RunTimeline(building, result).at(50);
    expect(JSON.stringify(result.journeys)).toBe(before);
  });
});

describe('a hand-made run', () => {
  const entry = (time: number, kind: string, floor: number, onboard = 0, carIndex = 0) => ({
    time,
    carIndex,
    kind,
    floor,
    onboard,
  });
  const journey = (id: number, patch: Partial<Journey>): Journey => ({
    passengerId: id,
    origin: 0,
    destination: 3,
    direction: 'up',
    calledAt: 0,
    boardedAt: null,
    arrivedAt: null,
    leftBehind: 0,
    abandonedAt: null,
    couldUseStairs: true,
    spaceUnits: 1,
    ...patch,
  });

  // Car 0: a door that closes before it ever opened, a trip up, a second trip down, and an
  // arrival nobody left for. Car 2 only ever parks, at floor 2. Car 1 is never mentioned.
  const trace = [
    entry(0, 'parked', 0),
    entry(0, 'parked', 2, 0, 2),
    entry(1, 'closes', 0),
    entry(10, 'departs', 0),
    entry(20, 'arrives', 3, 0),
    entry(21, 'closes', 3, 2),
    entry(30, 'parks', 3, 2),
    entry(40, 'parked', 1, 2),
    entry(50, 'opens', 1, 2),
    entry(55, 'closes', 1, 1),
    entry(60, 'arrives', 1, 1),
    entry(65, 'closes', 1, 1),
  ];
  const journeys = [
    journey(1, { calledAt: 2, boardedAt: 12, arrivedAt: 22 }),
    journey(2, { calledAt: 4, boardedAt: 14, arrivedAt: 24, spaceUnits: 2 }),
    journey(3, { calledAt: 6, abandonedAt: 16, spaceUnits: 2 }),
    journey(4, { calledAt: 8 }),
    journey(5, { calledAt: 20, boardedAt: 30, spaceUnits: 2, destination: 5 }),
  ];
  const run = (building: Building, withTrace: typeof trace = trace) =>
    new RunTimeline(building, { journeys, endTime: 999, trace: withTrace } as never);

  const single = Building.of(RESIDENTIAL_LOW);
  const group = Building.of(OFFICE_MID);
  const transferTime = single.cars[0]?.passengerTransferTime ?? 0;
  let timeline: RunTimeline;
  beforeEach(() => {
    timeline = run(single);
  });

  it('ends with the last thing that happened, or with the run when nothing was traced', () => {
    expect(run(single).duration).toBe(65);
    expect(new RunTimeline(single, { journeys, endTime: 999 } as never).duration).toBe(999);
    expect(run(single, []).duration).toBe(999);
  });

  it('puts the car where the moves say, eased between floors', () => {
    const rows = [
      [0, 0],
      [10, 0],
      [12.5, 0.46875],
      [15, 1.5],
      [20, 3],
      [25, 3],
      [35, 2],
      [40, 1],
      [70, 1],
    ] as const;
    for (const [time, position] of rows) {
      expect(timeline.at(time).cars[0]?.position, `at ${time} s`).toBeCloseTo(position, 10);
    }
  });

  it('has the doors open from the moment they open to the moment they close, inclusive', () => {
    const rows = [
      [0.5, false],
      [1.5, false],
      [19.9, false],
      [20, true],
      [21, true],
      [21.1, false],
      [41, false],
      [49.9, false],
      [50, true],
      [55, true],
      [55.1, false],
      [60, true],
      [65.1, false],
    ] as const;
    for (const [time, open] of rows) {
      expect(timeline.at(time).cars[0]?.doorsOpen, `at ${time} s`).toBe(open);
    }
  });

  it('counts the people aboard from the last thing traced', () => {
    const rows = [
      [0, 0],
      [20.9, 0],
      [21, 2],
      [39.9, 2],
      [55, 1],
    ] as const;
    for (const [time, onboard] of rows) {
      expect(timeline.at(time).cars[0]?.onboard, `at ${time} s`).toBe(onboard);
    }
  });

  it('counts who is waiting from the call until boarding or giving up', () => {
    const rows = [
      [1.9, undefined],
      [2, { total: 1, bulky: 0 }],
      [4, { total: 2, bulky: 1 }],
      [8, { total: 4, bulky: 2 }],
      [12, { total: 3, bulky: 2 }],
      [14, { total: 2, bulky: 1 }],
      [15.9, { total: 2, bulky: 1 }],
      [16, { total: 1, bulky: 0 }],
      [20, { total: 2, bulky: 1 }],
      [30, { total: 1, bulky: 0 }],
    ] as const;
    for (const [time, waiting] of rows) {
      expect(timeline.at(time).waiting.get(0), `at ${time} s`).toEqual(waiting);
    }
  });

  it('counts the bulky people aboard from boarding until arriving', () => {
    const rows = [
      [13.9, 0],
      [14, 1],
      [23.9, 1],
      [24, 0],
      [30, 1],
      [999, 1],
    ] as const;
    for (const [time, bulky] of rows) {
      expect(timeline.at(time).cars[0]?.bulky, `at ${time} s`).toBe(bulky);
    }
  });

  it('counts nothing as bulky when there is more than one car to be aboard of', () => {
    expect(
      run(group)
        .at(15)
        .cars.map((car) => car.bulky),
    ).toEqual([0, 0, 0]);
  });

  it('keeps every car to its own trace', () => {
    expect(
      run(group)
        .at(15)
        .cars.map((car) => car.position),
    ).toEqual([1.5, 0, 2]);
    expect(
      run(group)
        .at(15)
        .cars.map((car) => car.onboard),
    ).toEqual([0, 0, 0]);
    expect(
      run(group)
        .at(25)
        .cars.map((car) => car.onboard),
    ).toEqual([2, 0, 0]);
  });

  describe('somebody mid-step', () => {
    const half = transferTime / 2;
    const boarding = (progress: number, bulky: boolean) => ({
      floor: 0,
      direction: 'boarding',
      progress,
      bulky,
    });
    const alighting = (progress: number, bulky: boolean) => ({
      floor: 3,
      direction: 'alighting',
      progress,
      bulky,
    });

    it('walks people across the threshold during the transfer time before they board or alight', () => {
      const rows = [
        [12 - transferTime, []],
        [12 - half, [boarding(0.5, false)]],
        [12, [boarding(1, false)]],
        [12.01, []],
        [14 - half, [boarding(0.5, true)]],
        [30, [boarding(1, true)]],
        [22 - half, [alighting(0.5, false)]],
        [22 - transferTime, []],
        [24, [alighting(1, true)]],
        [24.01, []],
      ] as const;
      for (const [time, expected] of rows) {
        const found = timeline.at(time).transfers;
        expect(found, `at ${time} s`).toHaveLength(expected.length);
        found.forEach((transfer, index) => {
          expect(transfer, `at ${time} s`).toMatchObject({
            ...expected[index],
            progress: transfer.progress,
          });
          expect(transfer.progress, `at ${time} s`).toBeCloseTo(
            expected[index]?.progress ?? Number.NaN,
            10,
          );
        });
      }
    });
  });

  it('copes with a building that has no car', () => {
    const empty = run(Building.of({ ...OFFICE_MID, cars: [] }));
    expect(empty.at(11.5).cars).toEqual([]);
    expect(empty.at(11.5).transfers).toEqual([
      { floor: 0, direction: 'boarding', progress: 0.5, bulky: false },
    ]);
  });
});
