import { fingerprint } from '@domain/diagnose/AlgorithmFingerprint';
import type { Answer } from '@domain/diagnose/BehaviourQuestions';
import { describe, expect, it } from 'vitest';

function answers(entries: Record<string, Answer>): Map<string, Answer> {
  return new Map(Object.entries(entries));
}

describe('identifying an algorithm', () => {
  it('scores each answer against every algorithm', () => {
    const result = fingerprint(answers({ 'passes-opposite-call': 'yes', 'strict-order': 'no' }));
    expect(result.candidates).toEqual([
      { name: 'collective', score: 2 },
      { name: 'etd', score: 0 },
      { name: 'nearest-car', score: 0 },
      { name: 'fcfs', score: -2 },
    ]);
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
});

describe('the idle policy is diagnosed separately from the algorithm', () => {
  it('reads the landing buttons off a single button upstairs', () => {
    const result = fingerprint(answers({ 'one-button-upstairs': 'yes', 'stays-put': 'yes' }));
    expect(result.landingButtons).toBe('down-only');
    expect(result.idlePolicy).toBe('stay-put');
    expect(fingerprint(answers({ 'one-button-upstairs': 'no' })).landingButtons).toBeNull();
  });
});
