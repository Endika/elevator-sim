import type { Passenger, PassengerStream } from '@domain/traffic/PassengerStream';

export function passenger(overrides: Partial<Passenger> = {}): Passenger {
  return {
    id: 1,
    arrivalTime: 0,
    origin: 0,
    destination: 1,
    boardsAnyDirection: false,
    canUseStairs: false,
    patienceSeconds: null,
    spaceUnits: 1,
    doorHoldSeconds: 0,
    ...overrides,
  };
}

export function streamOf(
  passengers: readonly Passenger[],
  overrides: Partial<PassengerStream> = {},
): PassengerStream {
  return {
    seed: 0,
    building: 'test',
    pattern: 'hand-made',
    durationSeconds: 600,
    passengers,
    ...overrides,
  };
}
