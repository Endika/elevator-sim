import { collective } from '@domain/dispatch/Collective';
import { describe, expect, it } from 'vitest';
import { call, carAt, contextWith } from '../../helpers/domainDispatch';

describe('collective heading for a car with no committed direction', () => {
  it('turns towards the lower of two equally close passenger destinations', () => {
    const car = carAt(4, { carCalls: [6, 2] });
    expect(collective.nextStop(car, contextWith([car], []))).toBe(2);
  });

  it('turns up when everything is above', () => {
    const car = carAt(4, { carCalls: [6, 7] });
    expect(collective.nextStop(car, contextWith([car], []))).toBe(6);
  });

  it('boards the other way when it is idle with nobody waiting', () => {
    const car = carAt(4);
    expect(collective.boardingDirection(car, contextWith([car], []))).toBe('down');
  });
});

describe('collective, remaining paths', () => {
  it('goes back for a call behind it when nothing lies ahead', () => {
    const car = carAt(3, { direction: 'up' });
    expect(collective.nextStop(car, contextWith([car], [call(1, 'up')]))).toBe(1);
  });

  it('keeps boarding its own direction while a passenger is still going that way', () => {
    const car = carAt(2, { direction: 'up', carCalls: [6], onboard: 1, spaceUsed: 1 });
    expect(collective.boardingDirection(car, contextWith([car], []))).toBe('up');
  });

  it('works out the heading from the calls it owns', () => {
    const car = carAt(4);
    expect(collective.boardingDirection(car, contextWith([car], [call(2, 'up')]))).toBe('up');
  });

  it('boards downwards when it turned towards a passenger destination below', () => {
    const car = carAt(4, { carCalls: [2] });
    expect(collective.boardingDirection(car, contextWith([car], []))).toBe('down');
  });

  it('reverses at the furthest opposite call ahead when travelling up', () => {
    const car = carAt(2, { direction: 'up' });
    const context = contextWith([car], [call(5, 'down'), call(7, 'down')]);
    expect(collective.nextStop(car, context)).toBe(7);
  });
});
