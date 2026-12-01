import { fingerprint } from '@domain/diagnose/AlgorithmFingerprint';
import type { Answer } from '@domain/diagnose/BehaviourQuestions';
import { describe, expect, it } from 'vitest';

function answers(entries: Record<string, Answer>): Map<string, Answer> {
  return new Map(Object.entries(entries));
}

describe('identifying an algorithm', () => {
  it('starts every algorithm level, in alphabetical order', () => {
    const result = fingerprint(answers({}));
    expect(result.candidates).toEqual([
      { name: 'collective', score: 0 },
      { name: 'etd', score: 0 },
      { name: 'fcfs', score: 0 },
      { name: 'nearest-car', score: 0 },
    ]);
    expect(result.ambiguous).toBe(true);
    expect(result.identified).toBeNull();
  });

  it('scores each answer against every algorithm', () => {
    const result = fingerprint(answers({ 'passes-opposite-call': 'yes', 'strict-order': 'no' }));
    expect(result.candidates).toEqual([
      { name: 'collective', score: 2 },
      { name: 'etd', score: 0 },
      { name: 'nearest-car', score: 0 },
      { name: 'fcfs', score: -2 },
    ]);
  });

  it('names collective when the answers only fit collective', () => {
    const result = fingerprint(
      answers({
        'passes-opposite-call': 'yes',
        'serves-later-nearer-call': 'no',
        'strict-order': 'no',
        'sweeps-then-reverses': 'yes',
      }),
    );
    expect(result.identified).toBe('collective');
    expect(result.ambiguous).toBe(false);
  });

  it('names fcfs when calls are answered strictly in order', () => {
    const result = fingerprint(
      answers({
        'strict-order': 'yes',
        'passes-opposite-call': 'no',
        'serves-later-nearer-call': 'no',
        'sweeps-then-reverses': 'no',
      }),
    );
    expect(result.identified).toBe('fcfs');
  });

  it('admits when it cannot separate nearest-car from etd', () => {
    const result = fingerprint(
      answers({ 'serves-later-nearer-call': 'yes', 'strict-order': 'no' }),
    );
    expect(result.identified).toBeNull();
    expect(result.ambiguous).toBe(true);
    expect(
      result.candidates
        .slice(0, 2)
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(['etd', 'nearest-car']);
  });

  it('offers a question that would settle an ambiguity', () => {
    const result = fingerprint(
      answers({ 'serves-later-nearer-call': 'yes', 'strict-order': 'no' }),
    );
    expect(result.nextQuestion?.id).toBe('sweeps-then-reverses');
  });

  it('offers no question when the answer is already clear', () => {
    const result = fingerprint(answers({ 'passes-opposite-call': 'yes' }));
    expect(result.ambiguous).toBe(false);
    expect(result.nextQuestion).toBeNull();
  });

  it('offers a question left unsure, but not one already answered', () => {
    const tied = { 'serves-later-nearer-call': 'yes', 'strict-order': 'no' } as const;
    expect(
      fingerprint(answers({ ...tied, 'sweeps-then-reverses': 'unsure' })).nextQuestion?.id,
    ).toBe('sweeps-then-reverses');
  });

  it('has nothing to offer when every separating question was answered', () => {
    const result = fingerprint(
      answers({ 'passes-opposite-call': 'yes', 'serves-later-nearer-call': 'yes' }),
    );
    expect(result.ambiguous).toBe(true);
    expect(result.nextQuestion).toBeNull();
  });

  it('measures confidence against the questions that score', () => {
    expect(fingerprint(answers({ 'passes-opposite-call': 'yes' })).confidence).toBe(0.2);
    expect(fingerprint(answers({ 'returns-to-entrance': 'yes' })).confidence).toBe(0.2);
  });

  it('treats unsure as no evidence at all', () => {
    const result = fingerprint(answers({ 'passes-opposite-call': 'unsure' }));
    expect(result.confidence).toBe(0);
    expect(result.identified).toBeNull();
  });

  it('grows confidence as questions are answered', () => {
    const few = fingerprint(answers({ 'passes-opposite-call': 'yes' }));
    const many = fingerprint(
      answers({
        'passes-opposite-call': 'yes',
        'serves-later-nearer-call': 'no',
        'strict-order': 'no',
        'sweeps-then-reverses': 'yes',
      }),
    );
    expect(many.confidence).toBeGreaterThan(few.confidence);
    expect(many.confidence).toBeLessThanOrEqual(1);
  });
});

describe('the idle policy is diagnosed separately from the algorithm', () => {
  it('reads it off the parking behaviour without touching the algorithm scores', () => {
    const withoutParking = fingerprint(answers({ 'strict-order': 'yes' }));
    const withParking = fingerprint(
      answers({ 'strict-order': 'yes', 'returns-to-entrance': 'yes' }),
    );
    expect(withParking.idlePolicy).toBe('return-to-entrance');
    expect(withParking.candidates).toEqual(withoutParking.candidates);
  });

  it('ignores a parking behaviour that was denied', () => {
    expect(fingerprint(answers({ 'returns-to-entrance': 'no' })).idlePolicy).toBeNull();
  });

  it('reads the landing buttons off a single button upstairs', () => {
    const result = fingerprint(answers({ 'one-button-upstairs': 'yes', 'stays-put': 'yes' }));
    expect(result.landingButtons).toBe('down-only');
    expect(result.idlePolicy).toBe('stay-put');
    expect(fingerprint(answers({ 'one-button-upstairs': 'no' })).landingButtons).toBeNull();
  });

  it('reports staying put', () => {
    expect(fingerprint(answers({ 'stays-put': 'yes' })).idlePolicy).toBe('stay-put');
  });
});
