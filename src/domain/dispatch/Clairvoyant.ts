import type { FloorId } from '../config/BuildingConfig';
import type { CarView, DispatchContext, Dispatcher, HallCall } from '../ports/Dispatcher';
import type { Passenger, PassengerStream } from '../traffic/PassengerStream';
import { callsFor, claimedByOthers, travelTime } from './assignment';

/** Seconds a pre-positioned car must arrive *after* the passenger, so the landing is not empty. */
const PRE_POSITION_MARGIN = 2;

/**
 * An offline reference, not a competitor: this one is handed the passenger stream and may look at
 * arrivals that have not happened yet. No real controller can do that, which is exactly the point
 * — the gap between it and the online algorithms is what foresight is worth.
 *
 * It is NOT a proven optimum and must never be presented as one. It is a clairvoyant heuristic:
 * a lower bound for multi-car lift scheduling is a research problem in its own right, and a weak
 * bound would mislead more than it informs. The provable bound this project does offer is the
 * unavoidable journey time in IdealJourney.ts.
 *
 * It only pre-positions for somebody who will already be standing there when it arrives, so
 * foresight never turns into a door cycle opened for nobody.
 */
export function clairvoyantOf(stream: PassengerStream, horizonSeconds = 120): Dispatcher {
  const byTime = [...stream.passengers].sort((a, b) => a.arrivalTime - b.arrivalTime);

  const upcoming = (now: number): Passenger[] =>
    byTime.filter(
      (passenger) => passenger.arrivalTime > now && passenger.arrivalTime <= now + horizonSeconds,
    );

  return {
    name: 'clairvoyant',

    nextStop(car, context) {
      const calls = callsFor(car, context);
      // Same rule as callsFor: half a place free is no use to anybody, so a nearly full car must
      // not keep touring the floors of people it could never take.
      const room = car.capacity - car.spaceUsed;
      const future = upcoming(context.now).filter((passenger) => passenger.spaceUnits <= room);

      // Pre-position only where the passenger will certainly be standing when the car arrives,
      // and only to a floor no other car has taken. Without both, foresight turns into a door
      // cycle opened for somebody another car already collected.
      const claimed = claimedByOthers(car, context);
      const reachable = future.filter(
        (passenger) =>
          !claimed.has(passenger.origin) &&
          passenger.arrivalTime + PRE_POSITION_MARGIN <=
            context.now + travelTime(car.floor, passenger.origin, context),
      );

      const candidates = [
        ...new Set([
          ...car.carCalls,
          ...calls.map((call) => call.floor),
          ...reachable.map((passenger) => passenger.origin),
        ]),
      ];
      if (candidates.length === 0) return null;

      return candidates.reduce((best, candidate) =>
        cost(candidate, car, context, calls, future) < cost(best, car, context, calls, future)
          ? candidate
          : best,
      );
    },

    boardingDirection: () => 'any',
  };
}

export function cost(
  candidate: FloorId,
  car: CarView,
  context: DispatchContext,
  calls: readonly HallCall[],
  future: readonly Passenger[],
): number {
  const reach = travelTime(car.floor, candidate, context);

  const waitingNow = calls.reduce((sum, call) => {
    const beyond = travelTime(candidate, call.floor, context);
    return sum + call.waiting * (Math.max(0, context.now - call.since) + reach + beyond);
  }, 0);

  const waitingSoon = future.reduce((sum, passenger) => {
    const beyond = travelTime(candidate, passenger.origin, context);
    const servedAt = context.now + reach + beyond;
    return sum + Math.max(0, servedAt - passenger.arrivalTime);
  }, 0);

  const riding = car.carCalls.reduce((sum, floor) => {
    const beyond = travelTime(candidate, floor, context);
    return sum + reach + beyond;
  }, 0);

  return waitingNow + waitingSoon + riding;
}
