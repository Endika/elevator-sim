import type { Prng } from '@domain/random/Prng';

/** A generator that says what it is told to, for hitting a comparison exactly on its boundary. */
export function scriptedPrng(overrides: Partial<Prng> = {}): Prng {
  return {
    nextUint32: () => 0,
    nextFloat: () => 0.5,
    nextInt: (minInclusive) => minInclusive,
    nextExponentialGap: () => 1,
    nextWeightedIndex: () => 0,
    ...overrides,
  };
}
