import { DEFAULT_SCENARIO } from '@application/Scenario';
import { isSweepRequest } from '@infrastructure/worker/protocol';
import { describe, expect, it } from 'vitest';

describe('isSweepRequest', () => {
  it('accepts a well-formed request', () => {
    expect(isSweepRequest({ scenario: DEFAULT_SCENARIO })).toBe(true);
  });

  it('rejects null and undefined', () => {
    expect(isSweepRequest(null)).toBe(false);
    expect(isSweepRequest(undefined)).toBe(false);
  });

  it('rejects a scenario with a field of the wrong type', () => {
    expect(isSweepRequest({ scenario: { ...DEFAULT_SCENARIO, seeds: '30' } })).toBe(false);
    expect(isSweepRequest({ scenario: { ...DEFAULT_SCENARIO, destinationEntry: 'yes' } })).toBe(
      false,
    );
  });

  it('rejects dispatchers that are empty, missing, or contain an unknown name', () => {
    expect(isSweepRequest({ scenario: { ...DEFAULT_SCENARIO, dispatchers: [] } })).toBe(false);
    expect(isSweepRequest({ scenario: { ...DEFAULT_SCENARIO, dispatchers: ['made-up'] } })).toBe(
      false,
    );
    expect(
      isSweepRequest({ scenario: { ...DEFAULT_SCENARIO, dispatchers: ['fcfs', 'made-up'] } }),
    ).toBe(false);
    const { dispatchers, ...rest } = DEFAULT_SCENARIO;
    expect(isSweepRequest({ scenario: rest })).toBe(false);
  });

  it('rejects a car spec missing a field the worker reads', () => {
    const { capacity, ...restOfCar } = DEFAULT_SCENARIO.car;
    expect(isSweepRequest({ scenario: { ...DEFAULT_SCENARIO, car: restOfCar } })).toBe(false);
  });
});
