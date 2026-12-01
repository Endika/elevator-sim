import type { Building } from '../domain/building/Building';
import type { IdlePolicy } from '../domain/config/BuildingConfig';
import type { TrafficConfig } from '../domain/config/TrafficConfig';
import { DISPATCHERS, type DispatcherName } from '../domain/dispatch/registry';
import { mean } from '../domain/metrics/Percentiles';
import { runSimulation } from '../domain/sim/Simulation';
import { generateStream } from '../domain/traffic/PassengerStream';

export interface MeanWaitSpec {
  readonly building: Building;
  readonly traffic: TrafficConfig;
  readonly dispatcher: DispatcherName;
  readonly idlePolicy?: IdlePolicy;
  readonly seeds: number;
  readonly firstSeed?: number;
}

/**
 * Mean waiting time over consecutive seeds, for one algorithm. Only people who boarded count:
 * somebody who gave up and took the stairs has no wait to average.
 */
export function meanWaitOf(spec: MeanWaitSpec): number {
  const firstSeed = spec.firstSeed ?? 1;
  const perSeed: number[] = [];

  for (let offset = 0; offset < spec.seeds; offset += 1) {
    const stream = generateStream(spec.building, spec.traffic, firstSeed + offset);
    const result = runSimulation({
      building: spec.building,
      stream,
      dispatcher: DISPATCHERS[spec.dispatcher],
      idlePolicy: spec.idlePolicy,
    });
    perSeed.push(
      mean(
        result.journeys
          .filter((journey) => journey.boardedAt !== null)
          .map((journey) => (journey.boardedAt ?? 0) - journey.calledAt),
      ),
    );
  }

  return mean(perSeed);
}
