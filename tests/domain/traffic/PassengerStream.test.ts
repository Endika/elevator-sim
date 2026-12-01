import { Building } from '@domain/building/Building';
import { OFFICE_MID, RESIDENTIAL_LOW } from '@domain/config/presets';
import {
  expectedArrivals,
  OBSERVED_BEHAVIOUR,
  TEXTBOOK_BEHAVIOUR,
  type TrafficConfig,
} from '@domain/config/TrafficConfig';
import { generateStream, stairsDecisionFor } from '@domain/traffic/PassengerStream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { scriptedPrng } from '../../helpers/domainPrng';

const residential = Building.of(RESIDENTIAL_LOW);
const office = Building.of(OFFICE_MID);

const UP_PEAK: TrafficConfig = {
  pattern: 'up-peak',
  durationSeconds: 1800,
  demandPercentPer5Min: 12,
  burstiness: 1,
  ...TEXTBOOK_BEHAVIOUR,
};

const entranceIds = residential.entrances.map((f) => f.id);

describe('common random numbers — the guarantee the whole method rests on', () => {
  it('produces an identical stream for the same seed', () => {
    const a = generateStream(residential, UP_PEAK, 1);
    const b = generateStream(residential, UP_PEAK, 1);
    expect(a).toEqual(b);
  });

  it('produces different demand for different seeds', () => {
    const a = generateStream(residential, UP_PEAK, 1);
    const b = generateStream(residential, UP_PEAK, 2);
    expect(a.passengers).not.toEqual(b.passengers);
  });

  it('cannot be mutated by whoever is being judged on it', () => {
    const stream = generateStream(residential, UP_PEAK, 1);
    const first = stream.passengers[0];
    if (!first) throw new Error('expected at least one passenger');
    // Frozen, so a dispatcher cannot quietly alter the demand it is being measured against.
    expect(Object.isFrozen(stream)).toBe(true);
    expect(Object.isFrozen(stream.passengers)).toBe(true);
    expect(Object.isFrozen(first)).toBe(true);
    expect(() => {
      (first as { arrivalTime: number }).arrivalTime = 0;
    }).toThrow(TypeError);
  });

  it('produces byte-for-byte the same stream as when this test was pinned', () => {
    // A golden digest, verified stable across separate processes. Its job is to fail when the
    // generator changes by accident; a deliberate change means updating this number on purpose
    // and saying so, which is the point.
    //
    // Updated 18 Aug 2026, from 1bdef9fe and then da8beed0: passengers gained the traits that
    // decide whether they squeeze into a car going the wrong way, whether they can manage the
    // stairs, how much room they take and whether they hold the doors. Each new trait draws from
    // the same generator, so the arrival times shift too — that is expected, not a regression.
    const json = JSON.stringify(generateStream(residential, UP_PEAK, 1));
    let hash = 0x811c9dc5;
    for (let i = 0; i < json.length; i += 1) {
      hash ^= json.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    expect((hash >>> 0).toString(16)).toBe('75db29c');
  });
});

describe('the shape of a stream', () => {
  const stream = generateStream(residential, UP_PEAK, 99);

  it('carries the seed and the scenario, so a result can be traced back', () => {
    expect(stream.seed).toBe(99);
    expect(stream.pattern).toBe('up-peak');
    expect(stream.building).toBe(residential.name);
  });

  it('is ordered in time', () => {
    const times = stream.passengers.map((p) => p.arrivalTime);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  it('stays inside the simulated period', () => {
    for (const passenger of stream.passengers) {
      expect(passenger.arrivalTime).toBeGreaterThanOrEqual(0);
      expect(passenger.arrivalTime).toBeLessThan(UP_PEAK.durationSeconds);
    }
  });

  it('never sends anybody to the floor they are already on', () => {
    for (const passenger of stream.passengers) {
      expect(passenger.origin).not.toBe(passenger.destination);
    }
  });

  it('only uses floors the building has', () => {
    const ids = new Set(residential.floorIds);
    for (const passenger of stream.passengers) {
      expect(ids.has(passenger.origin)).toBe(true);
      expect(ids.has(passenger.destination)).toBe(true);
    }
  });

  it('numbers passengers consecutively from one', () => {
    expect(stream.passengers.map((p) => p.id)).toEqual(
      stream.passengers.map((_, index) => index + 1),
    );
  });
});

describe('up-peak is pure, because the up-peak analytic check assumes it is', () => {
  it('starts every journey at an entrance', () => {
    const stream = generateStream(office, UP_PEAK, 4);
    const fromEntrance = stream.passengers.filter((p) => office.at(p.origin).isEntrance);
    expect(fromEntrance).toHaveLength(stream.passengers.length);
  });

  it('sends everybody upstairs', () => {
    const stream = generateStream(office, UP_PEAK, 4);
    for (const passenger of stream.passengers) {
      expect(passenger.destination).toBeGreaterThan(passenger.origin);
    }
  });
});

describe('down-peak', () => {
  it('ends every journey at an entrance', () => {
    const stream = generateStream(residential, { ...UP_PEAK, pattern: 'down-peak' }, 4);
    expect(stream.passengers.length).toBeGreaterThan(0);
    for (const passenger of stream.passengers) {
      expect(entranceIds).toContain(passenger.destination);
    }
  });
});

describe('demand adds up to what was asked for', () => {
  it('averages the expected number of passengers across 30 seeds', () => {
    const counts = Array.from(
      { length: 30 },
      (_, seed) => generateStream(residential, UP_PEAK, seed + 1).passengers.length,
    );
    const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
    const expected = expectedArrivals(UP_PEAK, residential.totalPopulation);
    // 42 people, 12% per 5 min over 30 min = 30.24 expected arrivals. Fixed seeds, so this is
    // a deterministic assertion despite looking statistical.
    expect(expected).toBeCloseTo(30.24, 2);
    expect(mean).toBeGreaterThan(expected * 0.85);
    expect(mean).toBeLessThan(expected * 1.15);
  });

  it('keeps the same expected demand when arrivals are bursty', () => {
    const smooth = Array.from(
      { length: 30 },
      (_, seed) => generateStream(residential, UP_PEAK, seed + 1).passengers.length,
    );
    const bursty = Array.from(
      { length: 30 },
      (_, seed) =>
        generateStream(residential, { ...UP_PEAK, burstiness: 3 }, seed + 1).passengers.length,
    );
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    // Burstiness clumps arrivals; it must not smuggle in extra demand.
    expect(mean(bursty)).toBeGreaterThan(mean(smooth) * 0.8);
    expect(mean(bursty)).toBeLessThan(mean(smooth) * 1.2);
  });

  it('clumps arrivals when bursty and does not when smooth', () => {
    const smooth = generateStream(residential, UP_PEAK, 8);
    const bursty = generateStream(residential, { ...UP_PEAK, burstiness: 3 }, 8);
    const distinctShare = (times: readonly number[]) => new Set(times).size / times.length;

    expect(distinctShare(smooth.passengers.map((p) => p.arrivalTime))).toBe(1);
    expect(distinctShare(bursty.passengers.map((p) => p.arrivalTime))).toBeLessThan(1);
  });

  it('gives a group a shared origin', () => {
    const bursty = generateStream(residential, { ...UP_PEAK, burstiness: 4 }, 8);
    const byTime = new Map<number, Set<number>>();
    for (const passenger of bursty.passengers) {
      const origins = byTime.get(passenger.arrivalTime) ?? new Set<number>();
      origins.add(passenger.origin);
      byTime.set(passenger.arrivalTime, origins);
    }
    for (const origins of byTime.values()) {
      expect(origins.size).toBe(1);
    }
  });
});

describe('refusing to generate nonsense', () => {
  it('rejects impossible demand instead of producing an empty morning', () => {
    expect(() => generateStream(residential, { ...UP_PEAK, demandPercentPer5Min: 0 }, 1)).toThrow(
      /greater than zero/,
    );
  });

  it('rejects a building where the only populated floor is the only way in', () => {
    const oneFloor = Building.of({
      ...RESIDENTIAL_LOW,
      floors: [
        { id: 0, label: 'G', heightAboveGround: 0, population: 4, isEntrance: true },
        { id: 1, label: '1', heightAboveGround: 2.8, population: 0, isEntrance: false },
      ],
    });
    expect(() => generateStream(oneFloor, { ...UP_PEAK, pattern: 'down-peak' }, 1)).toThrow(
      /no journey to simulate/,
    );
  });
});

describe('who walks, and how long they wait first', () => {
  const walkers = { ...OBSERVED_BEHAVIOUR, stairsPatiencePerFloor: 20, stairsMaxFloors: 3 };
  const decide = (able: boolean, from: number, to: number, overrides = {}) =>
    stairsDecisionFor(able, from, to, { ...UP_PEAK, ...walkers, ...overrides });

  it.each([
    ['climbs three floors', 2, 5, 60],
    ['climbs at the edge of their reach', 0, 3, 60],
    ['will not climb four', 2, 6, null],
    ['walks down four, which counts as two', 6, 2, 40],
    ['walks down six, which counts as three', 6, 0, 60],
    ['will not walk down eight', 8, 0, null],
    ['goes nowhere', 4, 4, null],
  ])('somebody able %s', (_what, from, to, patience) => {
    expect(decide(true, from, to).patienceSeconds).toBe(patience);
  });

  it('never gives up when patience is switched off', () => {
    expect(decide(true, 2, 4, { stairsPatiencePerFloor: 0 }).patienceSeconds).toBeNull();
  });

  it('keeps somebody who cannot manage the stairs in the lift, taking more room', () => {
    expect(decide(false, 2, 4)).toEqual({
      canUseStairs: false,
      patienceSeconds: null,
      spaceUnits: 2.5,
    });
    expect(decide(true, 2, 4)).toEqual({ canUseStairs: true, patienceSeconds: 40, spaceUnits: 1 });
  });
});

describe('draws that land exactly on a threshold', () => {
  afterEach(() => {
    vi.doUnmock('@domain/random/Prng');
    vi.resetModules();
  });

  const thresholds = {
    ...TEXTBOOK_BEHAVIOUR,
    opportunistShare: 0.5,
    stairsAbleShare: 0.5,
    doorBlockShare: 0.5,
    doorBlockSeconds: 60,
    encumberedSpace: 2.5,
  };

  async function generateWith(gap: number, traffic: TrafficConfig, groupGap = gap) {
    vi.resetModules();
    vi.doMock('@domain/random/Prng', async (importOriginal) => ({
      ...(await importOriginal<typeof import('@domain/random/Prng')>()),
      createPrng: () =>
        scriptedPrng({ nextExponentialGap: (rate) => (rate >= 1 ? gap : groupGap) }),
    }));
    const { generateStream: generate } = await import('@domain/traffic/PassengerStream');
    return generate(residential, traffic, 1);
  }

  const base: TrafficConfig = {
    ...UP_PEAK,
    durationSeconds: 400,
    ...thresholds,
  };

  it('treats a draw equal to a share as not within it, for everybody', async () => {
    const stream = await generateWith(100, { ...base, roundsPerHour: 0, roundStops: 0 });
    expect(stream.passengers).toEqual([
      ...[100, 200, 300].map((arrivalTime, index) => ({
        id: index + 1,
        arrivalTime,
        origin: 0,
        destination: 1,
        boardsAnyDirection: false,
        canUseStairs: false,
        patienceSeconds: null,
        spaceUnits: 2.5,
        doorHoldSeconds: 0,
      })),
    ]);
  });

  it('lets a draw below the share make a courier squeeze into any car', async () => {
    const stream = await generateWith(100, {
      ...base,
      opportunistShare: 0.75,
      roundsPerHour: 3600,
      roundStops: 2,
    });
    const legs = stream.passengers.filter((p) => p.id > 3);
    expect(legs).toHaveLength(6);
    expect(legs.every((p) => p.boardsAnyDirection)).toBe(true);
  });

  it('starts nothing at the very end of the period', async () => {
    const stream = await generateWith(400, { ...base, roundsPerHour: 3600, roundStops: 2 });
    expect(stream.passengers).toEqual([]);
  });

  it('puts rounds among the residents in order of arrival, ties by id', async () => {
    const stream = await generateWith(100, { ...base, roundsPerHour: 3600, roundStops: 2 });
    expect(stream.passengers.map((p) => [p.id, p.arrivalTime, p.origin, p.destination])).toEqual([
      [1, 100, 0, 1],
      [4, 100, 0, 1],
      [5, 190, 1, 0],
      [2, 200, 0, 1],
      [6, 200, 0, 1],
      [7, 290, 1, 0],
      [3, 300, 0, 1],
      [8, 300, 0, 1],
      [9, 390, 1, 0],
    ]);
    const leg = stream.passengers.find((p) => p.id === 5);
    expect(leg).toEqual({
      id: 5,
      arrivalTime: 190,
      origin: 1,
      destination: 0,
      boardsAnyDirection: false,
      canUseStairs: false,
      patienceSeconds: null,
      spaceUnits: 2.5,
      doorHoldSeconds: 0,
    });
  });
});

describe('rounds', () => {
  const rounds: TrafficConfig = {
    ...UP_PEAK,
    durationSeconds: 3600,
    roundsPerHour: 20,
    roundStops: 3,
    encumberedSpace: 2,
  };
  const quiet = { ...rounds, roundsPerHour: 0, roundStops: 0 };
  const legsOf = (building: Building, traffic: TrafficConfig, seed: number) => {
    const residents = generateStream(building, quiet, seed).passengers.length;
    return generateStream(building, traffic, seed).passengers.filter((p) => p.id > residents);
  };

  it('is skipped when either figure is zero', () => {
    for (const off of [{ roundsPerHour: 0 }, { roundStops: 0 }]) {
      expect(legsOf(residential, { ...rounds, ...off }, 3)).toEqual([]);
    }
  });

  it('goes in at an entrance, out through one, and never stops at one', () => {
    const populatedEntrance = Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) =>
        floor.id === 0 ? { ...floor, population: 30 } : floor,
      ),
    });
    const legs = legsOf(populatedEntrance, rounds, 3).sort((a, b) => a.id - b.id);
    expect(legs.length).toBeGreaterThan(10);
    for (const [index, leg] of legs.entries()) {
      const next = legs[index + 1];
      const continues = next !== undefined && next.arrivalTime === leg.arrivalTime + 90;
      expect(leg.origin).not.toBe(leg.destination);
      expect(leg.canUseStairs).toBe(false);
      expect(leg.spaceUnits).toBe(2);
      expect(leg.destination === 0).toBe(!continues);
      if (next && continues) expect(next.origin).toBe(leg.destination);
    }
  });

  it('collapses repeated stops into one visit', () => {
    const oneUpstairs = Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) =>
        floor.id === 3 ? floor : { ...floor, population: 0 },
      ),
    });
    const legs = legsOf(oneUpstairs, { ...rounds, roundStops: 5 }, 4).sort((a, b) => a.id - b.id);
    expect(legs.length % 2).toBe(0);
    for (let i = 0; i < legs.length; i += 2) {
      expect([legs[i]?.destination, legs[i + 1]?.origin, legs[i + 1]?.destination]).toEqual([
        3, 3, 0,
      ]);
    }
  });

  it('leaves the residents alone when there is nowhere upstairs to go', () => {
    const twoDoors = Building.of({
      ...RESIDENTIAL_LOW,
      floors: RESIDENTIAL_LOW.floors.map((floor) =>
        floor.id <= 1 ? { ...floor, isEntrance: true, population: 5 } : { ...floor, population: 0 },
      ),
    });
    const withRounds = generateStream(twoDoors, { ...rounds, pattern: 'interfloor' }, 2);
    const without = generateStream(
      twoDoors,
      { ...rounds, pattern: 'interfloor', ...{ roundsPerHour: 0, roundStops: 0 } },
      2,
    );
    expect(withRounds.passengers).toEqual(without.passengers);
  });
});
