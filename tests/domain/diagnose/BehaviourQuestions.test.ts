import {
  type BehaviourQuestion,
  QUESTIONS,
  questionsWithoutDiscriminatingPower,
} from '@domain/diagnose/BehaviourQuestions';
import { describe, expect, it } from 'vitest';

describe('every question in the questionnaire separates algorithms', () => {
  it('has no question that fails to separate at least two algorithms', () => {
    expect(questionsWithoutDiscriminatingPower().map((question) => question.id)).toEqual([]);
  });

  it('gives every question a prompt somebody could answer from the landing', () => {
    for (const question of QUESTIONS) {
      expect(question.prompt.length).toBeGreaterThan(20);
      expect(question.detail.length).toBeGreaterThan(20);
    }
  });
});

describe('the questionnaire', () => {
  it('lists the questions with what each implies', () => {
    expect(
      QUESTIONS.map(({ id, consistentWith, implies, outOfScope }) => ({
        id,
        consistentWith,
        implies,
        scoped: outOfScope === undefined,
      })),
    ).toEqual([
      { id: 'passes-opposite-call', consistentWith: ['collective'], scoped: true },
      { id: 'serves-later-nearer-call', consistentWith: ['nearest-car', 'etd'], scoped: true },
      { id: 'strict-order', consistentWith: ['fcfs'], scoped: true },
      { id: 'sweeps-then-reverses', consistentWith: ['collective', 'etd'], scoped: true },
      {
        id: 'one-button-upstairs',
        consistentWith: [],
        implies: { landingButtons: 'down-only' },
        scoped: true,
      },
      { id: 'destination-in-lobby', consistentWith: [], scoped: false },
      {
        id: 'returns-to-entrance',
        consistentWith: [],
        implies: { idlePolicy: 'return-to-entrance' },
        scoped: true,
      },
      { id: 'stays-put', consistentWith: [], implies: { idlePolicy: 'stay-put' }, scoped: true },
    ]);
  });

  it('words every question as the person at the landing will read it', () => {
    expect(
      QUESTIONS.map(({ prompt, detail, outOfScope }) => ({ prompt, detail, outOfScope })),
    ).toMatchInlineSnapshot(`
        [
          {
            "detail": "Stand on an upper floor and press the down button while the lift is coming up from below with someone in it. Collective control passes you; a simple queue would not.",
            "outOfScope": undefined,
            "prompt": "Travelling up, does it sail past a floor where someone is waiting to go down?",
          },
          {
            "detail": "Order of pressing is ignored by anything that optimises for distance or cost.",
            "outOfScope": undefined,
            "prompt": "Does it answer someone who pressed after you, because they were closer to it?",
          },
          {
            "detail": "The signature of a naive queue, and unmistakable once you watch for it.",
            "outOfScope": undefined,
            "prompt": "Does it always answer calls in the order they were pressed, however far away?",
          },
          {
            "detail": "A clean sweep up and then a clean sweep down is collective control at work.",
            "outOfScope": undefined,
            "prompt": "Does it finish every call in one direction before turning round?",
          },
          {
            "detail": "The easiest thing in this list to check, and one of the most telling. One button is down collective: the lift never learns which way you want to go, so it cannot pass you by for going the wrong way — it simply collects whoever is there.",
            "outOfScope": undefined,
            "prompt": "On an upstairs landing, is there just one button rather than an up and a down?",
          },
          {
            "detail": "Destination entry changes what the controller knows before you even board.",
            "outOfScope": "Destination dispatch is not modelled here. Doing it faithfully needs the car to board by destination rather than by direction, which changes the engine contract — so the comparison below does not apply to your installation.",
            "prompt": "Do you enter your floor on a keypad in the lobby, rather than pressing up or down?",
          },
          {
            "detail": "This is the idle parking policy, not the dispatch algorithm. It often matters more than the algorithm does.",
            "outOfScope": undefined,
            "prompt": "When nobody has called it for a while, does it return to the ground floor by itself?",
          },
          {
            "detail": "Also the idle policy. Good for the last passenger, worse for everyone in the lobby.",
            "outOfScope": undefined,
            "prompt": "Does it just sit wherever the last person left it?",
          },
        ]
      `);
  });
});

describe('questions that fail to separate algorithms', () => {
  const question = (overrides: Partial<BehaviourQuestion>): BehaviourQuestion => ({
    id: 'q',
    prompt: '',
    detail: '',
    consistentWith: ['collective'],
    ...overrides,
  });
  const names = ['fcfs', 'nearest-car', 'collective', 'etd'] as const;

  it.each([
    ['fits no algorithm', { consistentWith: [] }, true],
    ['fits only names that are not implemented', { consistentWith: ['ghost' as never] }, true],
    ['fits every algorithm', { consistentWith: [...names] }, true],
    ['fits every algorithm and a stranger', { consistentWith: [...names, 'ghost' as never] }, true],
    ['fits some algorithms', { consistentWith: ['collective', 'etd'] }, false],
    ['fits one algorithm and a stranger', { consistentWith: ['etd', 'ghost' as never] }, false],
    ['reports an idle policy', { consistentWith: [], implies: { idlePolicy: 'stay-put' } }, false],
    ['says the installation is out of scope', { consistentWith: [], outOfScope: 'x' }, false],
  ] as const)('a question that %s', (_what, overrides, flagged) => {
    const q = question(overrides as Partial<BehaviourQuestion>);
    expect(questionsWithoutDiscriminatingPower([q])).toEqual(flagged ? [q] : []);
  });
});

describe('installations this tool cannot model', () => {
  it('flags destination entry rather than pretending to cover it', () => {
    const question = QUESTIONS.find((entry) => entry.id === 'destination-in-lobby');
    expect(question?.outOfScope).toContain('not modelled here');
    expect(question?.consistentWith).toEqual([]);
  });
});
