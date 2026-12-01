import { DEFAULT_SCENARIO, type Scenario, scenarioFromPreset } from '@application/Scenario';
import { PRESET_NAMES } from '@domain/config/presets';
import { decodeScenario, encodeScenario } from '@infrastructure/url/ScenarioCodec';
import { describe, expect, it } from 'vitest';

describe('a scenario survives the round trip', () => {
  it('comes back identical', () => {
    expect(decodeScenario(encodeScenario(DEFAULT_SCENARIO))).toEqual(DEFAULT_SCENARIO);
  });

  it('comes back identical for every preset', () => {
    for (const name of PRESET_NAMES) {
      const scenario = scenarioFromPreset(name);
      expect(decodeScenario(encodeScenario(scenario))).toEqual(scenario);
    }
  });

  it('tolerates a leading question mark', () => {
    expect(decodeScenario(`?${encodeScenario(DEFAULT_SCENARIO)}`)).toEqual(DEFAULT_SCENARIO);
  });

  it('tolerates a stray extra one', () => {
    expect(decodeScenario('??f=12').floorsAbove).toBe(12);
  });
});

describe('a hand-edited link degrades instead of breaking', () => {
  it('falls back to defaults when the query is empty', () => {
    expect(decodeScenario('')).toEqual(DEFAULT_SCENARIO);
  });

  it('ignores junk values', () => {
    const scenario = decodeScenario('f=banana&c=-3&s=NaN&v=0');
    expect(scenario.floorsAbove).toBe(DEFAULT_SCENARIO.floorsAbove);
    expect(scenario.cars).toBe(DEFAULT_SCENARIO.cars);
    expect(scenario.seeds).toBe(DEFAULT_SCENARIO.seeds);
    expect(scenario.car.ratedSpeed).toBe(DEFAULT_SCENARIO.car.ratedSpeed);
  });

  it('ignores an idle policy or pattern it does not know', () => {
    const scenario = decodeScenario('ip=teleport&tp=rush-hour');
    expect(scenario.idlePolicy).toBe(DEFAULT_SCENARIO.idlePolicy);
    expect(scenario.pattern).toBe(DEFAULT_SCENARIO.pattern);
  });

  it('keeps only algorithms it recognises, and falls back below two', () => {
    expect(decodeScenario('a=collective,made-up').dispatchers).toEqual(
      DEFAULT_SCENARIO.dispatchers,
    );
    expect(decodeScenario('a=collective,fcfs,nonsense').dispatchers).toEqual([
      'collective',
      'fcfs',
    ]);
  });

  it('accepts zero for values that may legitimately be zero', () => {
    expect(decodeScenario('b=0&ad=0&lv=0').basements).toBe(0);
    expect(decodeScenario('ad=0').car.advanceDoorOpenTime).toBe(0);
  });

  it('keeps the query short enough to paste', () => {
    expect(encodeScenario(DEFAULT_SCENARIO).length).toBeLessThan(300);
  });
});

describe('links already in circulation', () => {
  // Every field away from its default, and the query exactly as it has always been written.
  const CUSTOM: Scenario = {
    floorsAbove: 12,
    basements: 2,
    floorHeight: 3.2,
    peoplePerFloor: 25,
    cars: 3,
    destinationEntry: true,
    landingButtons: 'up-and-down',
    idlePolicy: 'park-at-middle',
    idleDelaySeconds: 45,
    pattern: 'up-peak',
    durationMinutes: 20,
    demandPercentPer5Min: 8,
    burstiness: 1.5,
    seeds: 12,
    dispatchers: ['fcfs', 'etd'],
    opportunistShare: 0.25,
    stairsPatiencePerFloor: 15,
    stairsMaxFloors: 5,
    stairsAbleShare: 0.6,
    encumberedSpace: 3,
    doorBlockShare: 0.1,
    doorBlockSeconds: 40,
    roundsPerHour: 4,
    roundStops: 2,
    car: {
      capacity: 13,
      ratedSpeed: 2.5,
      acceleration: 1.1,
      jerk: 1.4,
      doorOpenTime: 2.2,
      doorCloseTime: 2.6,
      doorDwellTime: 3.5,
      startDelay: 0.9,
      levellingDelay: 0.7,
      advanceDoorOpenTime: 0.4,
      passengerTransferTime: 1.5,
    },
  };
  const CUSTOM_QUERY =
    'f=12&b=2&h=3.2&p=25&c=3&dd=1&ip=park-at-middle&id=45&tp=up-peak&dm=20&dp=8&bu=1.5&s=12' +
    '&a=fcfs%2Cetd&op=0.25&sp=15&sm=5&sa=0.6&rh=4&rs=2&lb=up-and-down&es=3&bs=0.1&bt=40&cap=13' +
    '&v=2.5&ac=1.1&j=1.4&do=2.2&dc=2.6&dw=3.5&sd=0.9&lv=0.7&ad=0.4&pt=1.5';
  const DEFAULT_QUERY =
    'f=7&b=0&h=2.8&p=6&c=1&dd=0&ip=stay-put&id=30&tp=residential-sparse&dm=30&dp=12&bu=2&s=30' +
    '&a=fcfs%2Cnearest-car%2Ccollective%2Cetd&op=0.4&sp=20&sm=3&sa=0.7&rh=2&rs=3&lb=down-only' +
    '&es=2.5&bs=0.05&bt=60&cap=6&v=1&ac=0.6&j=0.8&do=2&dc=3&dw=3&sd=0.5&lv=0.3&ad=0.5&pt=1.75';

  it.each([
    [CUSTOM, CUSTOM_QUERY],
    [DEFAULT_SCENARIO, DEFAULT_QUERY],
  ])('are written the way they always were', (scenario, query) => {
    expect(encodeScenario(scenario)).toBe(query);
  });

  it.each([CUSTOM_QUERY, `?${CUSTOM_QUERY}`])('are read the way they always were', (query) => {
    expect(decodeScenario(query)).toEqual(CUSTOM);
  });

  it('keep what a shorter, older link says and default the rest', () => {
    const scenario = decodeScenario('f=12&c=2&a=collective,etd&ip=return-to-entrance');
    expect(scenario).toEqual({
      ...DEFAULT_SCENARIO,
      floorsAbove: 12,
      cars: 2,
      dispatchers: ['collective', 'etd'],
      idlePolicy: 'return-to-entrance',
    });
  });
});

describe('what each kind of value accepts', () => {
  const D = DEFAULT_SCENARIO;

  it('rounds a whole number to one', () => {
    const rows = [
      ['f=2.4', (s: Scenario) => s.floorsAbove, 2],
      ['f=2.6', (s: Scenario) => s.floorsAbove, 3],
      ['p=2.4', (s: Scenario) => s.peoplePerFloor, 2],
      ['c=2.4', (s: Scenario) => s.cars, 2],
      ['s=20.4', (s: Scenario) => s.seeds, 20],
      ['cap=9.4', (s: Scenario) => s.car.capacity, 9],
      ['b=1.4', (s: Scenario) => s.basements, 1],
      ['sm=1.6', (s: Scenario) => s.stairsMaxFloors, 2],
      ['rs=1.6', (s: Scenario) => s.roundStops, 2],
      ['h=2.45', (s: Scenario) => s.floorHeight, 2.45],
      ['dm=0.5', (s: Scenario) => s.durationMinutes, 0.5],
    ] as const;
    for (const [query, pick, expected] of rows) {
      expect(pick(decodeScenario(query)), query).toBe(expected);
    }
  });

  it('rejects what a positive number cannot be', () => {
    for (const query of ['f=0', 'f=-2', 'f=Infinity', 'f=']) {
      expect(decodeScenario(query).floorsAbove, query).toBe(D.floorsAbove);
    }
  });

  it('accepts zero where a number may be zero, and nothing negative or infinite', () => {
    const rows = [
      ['id=0', 0],
      ['id=12.5', 12.5],
      ['id=-1', D.idleDelaySeconds],
      ['id=Infinity', D.idleDelaySeconds],
      ['id=soon', D.idleDelaySeconds],
    ] as const;
    for (const [query, expected] of rows) {
      expect(decodeScenario(query).idleDelaySeconds, query).toBe(expected);
    }
  });

  it('accepts a share from zero to one and nothing else', () => {
    const rows = [
      ['op=0', 0],
      ['op=1', 1],
      ['op=0.75', 0.75],
      ['op=1.5', D.opportunistShare],
      ['op=-0.1', D.opportunistShare],
      ['op=Infinity', D.opportunistShare],
      ['op=most', D.opportunistShare],
    ] as const;
    for (const [query, expected] of rows) {
      expect(decodeScenario(query).opportunistShare, query).toBe(expected);
    }
  });

  it('reads the other shares the same way', () => {
    expect(decodeScenario('sa=1&bs=0')).toMatchObject({ stairsAbleShare: 1, doorBlockShare: 0 });
    expect(decodeScenario('sa=2&bs=2')).toMatchObject({
      stairsAbleShare: D.stairsAbleShare,
      doorBlockShare: D.doorBlockShare,
    });
  });

  it('is on only for exactly 1', () => {
    expect(decodeScenario('dd=1').destinationEntry).toBe(true);
    expect(decodeScenario('dd=0').destinationEntry).toBe(false);
    expect(decodeScenario('dd=true').destinationEntry).toBe(false);
    expect(decodeScenario('').destinationEntry).toBe(false);
  });
});
