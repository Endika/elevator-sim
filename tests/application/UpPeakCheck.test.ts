import { runExperiment } from '@application/Experiment';
import { upPeakRoundTripOf } from '@application/UpPeakCheck';
import { Building } from '@domain/building/Building';
import { OFFICE_MID } from '@domain/config/presets';
import { TEXTBOOK_BEHAVIOUR } from '@domain/config/TrafficConfig';
import { analyseUpPeak } from '@domain/validation/UpPeakAnalytic';
import { describe, expect, it } from 'vitest';

const office = Building.of(OFFICE_MID);

describe('the up-peak round trip check', () => {
  const result = runExperiment({
    building: office,
    traffic: {
      pattern: 'up-peak',
      durationSeconds: 1800,
      demandPercentPer5Min: 10,
      burstiness: 1,
      ...TEXTBOOK_BEHAVIOUR,
    },
    dispatchers: ['collective'],
    baseline: 'collective',
    seeds: 3,
  });
  const collective = result.aggregates[0];
  if (!collective) throw new Error('The experiment ran no algorithm.');

  const withDelivered = (delivered: number) => ({
    ...collective,
    perSeed: collective.perSeed.map((metrics) => ({ ...metrics, delivered })),
  });
  const car = office.cars[0];
  if (!car) throw new Error('The office has no car.');

  // Load is a tenth of what was delivered, at least one person and at most a full car.
  it.each([
    [5, 1],
    [20, 2],
    [10_000, car.capacity],
  ])('turns %s deliveries into %s passengers a trip', (delivered, passengersPerTrip) => {
    const expected = analyseUpPeak({ building: office, passengersPerTrip }).roundTripTime;
    expect(upPeakRoundTripOf(office, withDelivered(delivered))).toBeCloseTo(expected, 10);
  });

  it('has nothing to say for a building with no car', () => {
    expect(upPeakRoundTripOf(Building.of({ ...OFFICE_MID, cars: [] }), collective)).toBeNull();
  });

  it('has nothing to say when nobody was delivered', () => {
    expect(upPeakRoundTripOf(office, withDelivered(0))).toBeNull();
  });
});
