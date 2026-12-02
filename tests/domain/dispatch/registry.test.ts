import {
  BASELINE,
  DISPATCHER_NAMES,
  DISPATCHERS,
  dispatcherByName,
} from '@domain/dispatch/registry';
import { describe, expect, it } from 'vitest';

describe('dispatcher registry', () => {
  it.each(DISPATCHER_NAMES)('looks up %s by the name it reports', (name) => {
    expect(dispatcherByName(name)).toBe(DISPATCHERS[name]);
    expect(dispatcherByName(name).name).toBe(name);
  });

  it('measures everything against collective control', () => {
    expect(BASELINE).toBe('collective');
  });
});
