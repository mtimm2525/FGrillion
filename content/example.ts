// Dummy content so builds, tests and demo mode work without the real prompts.
// The real game lives in content/fg.private.ts, which is gitignored.
import { defineContent } from '@fgrillion/shared';

export default defineContent({
  version: 1,
  prompts: [
    {
      id: 'pizza-toppings',
      text: 'Name a pizza topping.',
      aliases: [
        ['Pepperoni', 'peperoni', 'pepperonis'],
        ['Pineapple', 'pinapple'],
      ],
      overrides: [{ kind: 'invalid', answer: 'pizza' }],
    },
    {
      id: 'board-games',
      text: 'Name a board game.',
      aliases: [['Monopoly', 'monopoly deal']],
      overrides: [{ kind: 'fixed', answer: 'Calvinball', points: 50 }],
    },
    {
      id: 'finale',
      text: 'Name something you would bring to a bonfire.',
      timeLimitSec: 30,
      multiplier: 2,
      overrides: [{ kind: 'bonus', answer: 'school supplies', points: 100 }],
    },
  ],
  depth: { pointsToBottom: 1500 },
});
