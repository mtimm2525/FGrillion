// Dummy content so builds, tests and test games work without the real prompts.
// The real game lives in content/fg.private.ts, which is gitignored. A room
// plays this until real content is uploaded.
import { defineContent } from '@fgrillion/shared';

export default defineContent({
  version: 1,
  prompts: [
    {
      id: 'pizza-toppings',
      text: 'Name a pizza topping.',
      aliases: [
        ['Pepperoni', 'peperoni', 'roni'],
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
      id: 'fast-food',
      text: 'Name a fast food chain.',
      aliases: [
        ["McDonald's", 'mcdonalds', 'mcd', 'mickey ds'],
        ['Chick-fil-A', 'chickfila', 'chick fil a'],
      ],
    },
    {
      id: 'video-games',
      text: 'Name a video game you could play at a sleepover.',
      aliases: [['Mario Kart', 'mariokart', 'mk8']],
    },
    {
      id: 'backyard',
      text: 'Name something you would find in a backyard.',
      overrides: [{ kind: 'bonus', answer: 'pool', points: 25 }],
    },
    {
      id: 'school-supplies',
      text: 'Name a school supply.',
      aliases: [['Pencil', 'pencils', '#2 pencil']],
    },
    {
      id: 'finale',
      text: 'Name something you would bring to a bonfire.',
      timeLimitSec: 30,
      multiplier: 2,
      overrides: [{ kind: 'bonus', answer: 'school supplies', points: 100 }],
    },
  ],
  depth: { pointsToBottom: 2500 },
});
