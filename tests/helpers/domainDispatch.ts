import { Building } from '@domain/building/Building';
import type { CarSpec } from '@domain/config/BuildingConfig';
import { floorStack, RESIDENTIAL_LOW } from '@domain/config/presets';
import type { CarView, Direction, DispatchContext, HallCall } from '@domain/ports/Dispatcher';

export const NOW = 100;

/** A car whose hop of n floors takes exactly 4n + 2 seconds: no doors, no delays, v = a = j = 1. */
export const UNIT_CAR: CarSpec = {
  capacity: 6,
  ratedSpeed: 1,
  acceleration: 1,
  jerk: 1,
  doorOpenTime: 0,
  doorCloseTime: 0,
  doorDwellTime: 0,
  startDelay: 0,
  levellingDelay: 0,
  advanceDoorOpenTime: 0,
  passengerTransferTime: 1,
};

/** Eight floors four metres apart with the unit car, so all times are exact integers. */
export const grid = Building.of({
  ...RESIDENTIAL_LOW,
  cars: [UNIT_CAR],
  floors: floorStack({
    from: 0,
    to: 7,
    floorHeight: 4,
    populationPerFloor: 6,
    entrances: [0],
  }),
});

export function carAt(floor: number, overrides: Partial<CarView> = {}): CarView {
  return {
    index: 0,
    floor,
    target: null,
    activity: 'idle',
    direction: null,
    onboard: 0,
    spaceUsed: 0,
    capacity: 6,
    carCalls: [],
    idleSince: 0,
    ...overrides,
  };
}

export function call(
  floor: number,
  direction: Direction,
  since = 0,
  overrides: Partial<HallCall> = {},
): HallCall {
  return { floor, direction, since, waiting: 1, smallestSpace: 1, ...overrides };
}

export function contextWith(
  cars: readonly CarView[],
  hallCalls: readonly HallCall[],
  building: Building = grid,
): DispatchContext {
  return { building, now: NOW, cars, hallCalls };
}

/** Seconds for a hop of `floors` floors in the grid building. */
export function hop(floors: number): number {
  return floors * 4 + 2;
}
