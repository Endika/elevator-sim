import { Building } from '@domain/building/Building';
import type { CarSpec, Floor } from '@domain/config/BuildingConfig';
import { RESIDENTIAL_LOW } from '@domain/config/presets';
import { analyseUpPeak, singleFloorFlightTime } from '@domain/validation/UpPeakAnalytic';
import { describe, expect, it } from 'vitest';
import { UNIT_CAR } from '../../helpers/domainDispatch';

// Rated speed 4 with a = j = 1 keeps hops of 2 to 20 m in the second flight case, where a flight
// takes 1 + sqrt(1 + 4d) seconds, so the per-stop time depends on the hop.
const CAR: CarSpec = {
  ...UNIT_CAR,
  ratedSpeed: 4,
  doorOpenTime: 2,
  doorCloseTime: 3,
  doorDwellTime: 1,
  startDelay: 0.5,
  levellingDelay: 0.25,
  advanceDoorOpenTime: 0.75,
  passengerTransferTime: 1.5,
};

const floor = (id: number, population: number, isEntrance = false): Floor => ({
  id,
  label: String(id),
  heightAboveGround: 10 + id * 4,
  population,
  isEntrance,
});

// A populated basement, a populated terminal and an empty floor must all be left out.
const FLOORS = [floor(-1, 7), floor(0, 5, true), floor(1, 10), floor(2, 0), floor(3, 20)];
const building = (cars = 1, floors = FLOORS) =>
  Building.of({ ...RESIDENTIAL_LOW, floors, cars: Array.from({ length: cars }, () => CAR) });

const stopTimeFor = (hop: number): number =>
  1 + Math.sqrt(1 + 4 * hop) + 0.5 + 0.25 + 1 - hop / 4 + 3 + 2 - 0.75;

describe('the closed form, worked by hand', () => {
  it('serves only the populated floors above the terminal', () => {
    const analysis = analyseUpPeak({ building: building(), passengersPerTrip: 1 });
    expect(analysis.floorsAbove).toBe(2);
    expect(analysis.effectivePopulation).toBe(30);
  });

  it('follows equations 3, 4, 17, 18 and 19 for one passenger', () => {
    const a = analyseUpPeak({ building: building(), passengersPerTrip: 1 });
    // H = 2 - 10/30; S = 2 - (20/30 + 10/30); reversal floor 1.667 sits 5/3 of the way from the
    // first served floor (4 m) to the second (12 m).
    expect(a.highestReversalFloor).toBeCloseTo(2 - 1 / 3, 12);
    expect(a.averageStops).toBeCloseTo(1, 12);
    expect(a.distanceToReversal).toBeCloseTo(4 + (2 / 3) * 8, 12);
    expect(a.stopTime).toBeCloseTo(stopTimeFor(a.distanceToReversal), 12);
    const round = (2 * a.distanceToReversal) / 4 + 2 * a.stopTime + 2 * 1.5;
    expect(a.roundTripTime).toBeCloseTo(round, 12);
    expect(a.interval).toBeCloseTo(round, 12);
    expect(a.handlingCapacity).toBeCloseTo(300 / round, 12);
    expect(a.populationPercent).toBeCloseTo(((300 / round) * 100) / 30, 12);
  });

  it('spreads the round trip over several cars', () => {
    const a = analyseUpPeak({ building: building(3), passengersPerTrip: 2 });
    // P = 2: H = 2 - (1/3)^2, S = 2 - ((2/3)^2 + (1/3)^2).
    expect(a.highestReversalFloor).toBeCloseTo(2 - 1 / 9, 12);
    expect(a.averageStops).toBeCloseTo(2 - 5 / 9, 12);
    expect(a.stopTime).toBeCloseTo(stopTimeFor(a.distanceToReversal / a.averageStops), 12);
    const round = (2 * a.distanceToReversal) / 4 + (a.averageStops + 1) * a.stopTime + 2 * 2 * 1.5;
    expect(a.roundTripTime).toBeCloseTo(round, 12);
    expect(a.interval).toBeCloseTo(round / 3, 12);
    expect(a.handlingCapacity).toBeCloseTo((300 * 2 * 3) / round, 12);
  });

  it('puts a hop that is not a whole number of floors on the right fraction of the way', () => {
    const a = analyseUpPeak({ building: building(), passengersPerTrip: 1 });
    expect(a.distanceToReversal).toBeGreaterThan(4);
    expect(a.distanceToReversal).toBeLessThan(12);
  });
});

describe('what the closed form refuses', () => {
  it.each([
    [
      'no cars',
      () => ({ building: building(0), passengersPerTrip: 1 }),
      'The up-peak calculation needs at least one car.',
    ],
    [
      'no passengers',
      () => ({ building: building(), passengersPerTrip: 0 }),
      'Passengers per trip must be positive; got 0.',
    ],
    [
      'no way in',
      () => ({
        building: building(
          1,
          FLOORS.map((f) => ({ ...f, isEntrance: false })),
        ),
        passengersPerTrip: 1,
      }),
      'The up-peak calculation needs a main terminal floor.',
    ],
    [
      'nobody above the terminal',
      () => ({
        building: building(1, [floor(0, 5, true), floor(1, 0), floor(-1, 4)]),
        passengersPerTrip: 1,
      }),
      'No populated floor sits above the main terminal.',
    ],
  ])('a building with %s', (_what, inputs, message) => {
    expect(() => analyseUpPeak(inputs())).toThrow(message);
  });

  it('does not count the terminal itself as a floor to serve', () => {
    const onlyTerminal = building(1, [floor(0, 5, true), floor(1, 0)]);
    expect(() => analyseUpPeak({ building: onlyTerminal, passengersPerTrip: 1 })).toThrow(
      'No populated floor sits above the main terminal.',
    );
  });
});

describe('the single-floor flight time', () => {
  it('is the flight between the first two floors plus the start delay', () => {
    expect(singleFloorFlightTime(building(), CAR)).toBe(1 + Math.sqrt(17) + 0.5);
  });

  it('needs two floors', () => {
    const one = Building.of({ ...RESIDENTIAL_LOW, floors: [floor(0, 5, true)] });
    const none = Building.of({ ...RESIDENTIAL_LOW, floors: [] });
    for (const hollow of [one, none]) {
      expect(() => singleFloorFlightTime(hollow, CAR)).toThrow(
        'Need two floors to measure a single-floor hop.',
      );
    }
  });
});
