import type { CarSpec } from '@domain/config/BuildingConfig';
import { overheadAgainstIdeal, unavoidableJourneyTime } from '@domain/validation/IdealJourney';
import { describe, expect, it } from 'vitest';
import { grid } from '../../helpers/domainDispatch';
import { journey } from '../../helpers/domainResult';

// Every component differs, so a wrong sign or a missing term moves the total. With v = a = j = 1
// a flight over d >= 2 metres takes d + 2 seconds.
const CAR: CarSpec = {
  capacity: 6,
  ratedSpeed: 1,
  acceleration: 1,
  jerk: 1,
  doorOpenTime: 2,
  doorCloseTime: 3,
  doorDwellTime: 1,
  startDelay: 0.5,
  levellingDelay: 0.25,
  advanceDoorOpenTime: 0.75,
  passengerTransferTime: 1.5,
};

describe('the unavoidable journey time', () => {
  it('adds every mandatory step', () => {
    // open 2 + in 1.5 + close 3 + start 0.5 + flight 14 + level 0.25 + open 1.25 + out 1.5
    expect(unavoidableJourneyTime(grid, CAR, 0, 3)).toBe(24);
    expect(unavoidableJourneyTime(grid, CAR, 3, 0)).toBe(24);
  });

  it('takes no credit beyond the whole door opening', () => {
    const early = { ...CAR, advanceDoorOpenTime: 5 };
    expect(unavoidableJourneyTime(grid, early, 0, 3)).toBe(24 - 1.25);
  });
});

describe('overhead against the ideal', () => {
  it('averages the completed journeys and ignores the rest', () => {
    const summary = overheadAgainstIdeal(grid, CAR, [
      journey({ passengerId: 1, origin: 0, destination: 3, calledAt: 0, arrivedAt: 30 }),
      journey({ passengerId: 2, origin: 0, destination: 1, calledAt: 10, arrivedAt: 36 }),
      journey({ passengerId: 3, boardedAt: null, arrivedAt: null }),
    ]);
    expect(summary).toEqual({
      journeys: 2,
      meanActual: 28,
      meanUnavoidable: 20,
      meanOverhead: 8,
      overheadShare: 8 / 28,
      worstOverhead: 10,
    });
  });

  it('reports nothing for a run in which nobody arrived', () => {
    const summary = overheadAgainstIdeal(grid, CAR, [
      journey({ passengerId: 1, boardedAt: null, arrivedAt: null }),
    ]);
    expect(summary).toEqual({
      journeys: 0,
      meanActual: 0,
      meanUnavoidable: 0,
      meanOverhead: 0,
      overheadShare: 0,
      worstOverhead: 0,
    });
  });

  it('has no share to report when the average journey took no time', () => {
    const summary = overheadAgainstIdeal(grid, CAR, [
      journey({ passengerId: 1, calledAt: 5, boardedAt: 5, arrivedAt: 5 }),
    ]);
    expect(summary.overheadShare).toBe(0);
    expect(summary.worstOverhead).toBe(0);
  });
});
