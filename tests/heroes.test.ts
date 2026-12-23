// Which heroes a level can be played as (`heroes` in its entry), who plays
// when a player's own hero is not one of them, and that taking a hero off a
// level loses nothing a player has saved.

import { describe, expect, it } from 'vitest';
import { HEROES } from '../src/game/hero';
import { LEVELS, findLevel, heroFor, heroesOn } from '../src/levels';
import { PLAYERS_KEY, Players, bestFor, progressOn } from '../src/save/players';
import { FakeStorage } from './helpers/storage';

const grove = findLevel('bouncing-grove')!;
const lake = findLevel('cocolalla')!;

describe('the heroes a level can be played as', () => {
  it.each(LEVELS.map((level) => [level.id, level] as const))('%s names at least one, each once', (_id, level) => {
    expect(level.heroes.length).toBeGreaterThan(0);
    expect(new Set(level.heroes).size).toBe(level.heroes.length);
    for (const hero of level.heroes) expect(HEROES).toContain(hero);
  });

  it('are both in the Bouncing Grove, and Yaarbro alone at Cocolalla Lake', () => {
    expect(heroesOn(grove)).toEqual(['Yaarbro', 'Caputo']);
    expect(heroesOn(lake)).toEqual(['Yaarbro']);
  });

  it('are everyone when the address asks, for the browser checks', () => {
    expect(heroesOn(lake, '?level=cocolalla&heroes=all')).toEqual(HEROES);
    expect(heroesOn(lake, '?level=cocolalla')).toEqual(['Yaarbro']);
    expect(heroesOn(lake, '?heroes=Caputo')).toEqual(['Yaarbro']);
  });

  it('a player keeps their own hero where the level has them, and plays as its first hero where it does not', () => {
    expect(heroFor(grove.heroes, 'Caputo')).toBe('Caputo');
    expect(heroFor(grove.heroes, 'Yaarbro')).toBe('Yaarbro');
    expect(heroFor(lake.heroes, 'Caputo')).toBe('Yaarbro');
    expect(heroFor(lake.heroes, 'Yaarbro')).toBe('Yaarbro');
  });
});

describe('what a player saved as a hero the level has since left out', () => {
  const pip = {
    id: 'p-pip',
    name: 'Pip',
    colour: 'berry',
    hero: 'Caputo',
    difficulty: 'normal',
    bests: { cocolalla: { Caputo: { normal: { seconds: 212.5, falls: 1, course: 2 } } } },
    finds: { cocolalla: { berries: 31, on: { normal: { most: 20, leaves: ['leaf-1'] } } } },
    fish: { trout: { count: 3, biggest: 41 } },
    rescued: true,
  };

  it('is all still there, and still shows on the level card, after a run as another hero', () => {
    const storage = new FakeStorage();
    storage.items.set(PLAYERS_KEY, JSON.stringify({ version: 1, players: [pip], last: 'p-pip' }));
    const players = new Players(storage);
    // Their first finish as Yaarbro stands beside Caputo's time and does not replace it.
    const outcome = players.finish('p-pip', { levelId: 'cocolalla', hero: 'Yaarbro', difficulty: 'normal', seconds: 240, falls: 0, complete: true, course: 2 });
    expect(outcome).toMatchObject({ counted: true, first: true });
    const again = new Players(storage).get('p-pip')!;
    expect(again).toMatchObject({ hero: 'Caputo', finds: pip.finds, fish: pip.fish, rescued: true });
    expect(bestFor(again, 'cocolalla', 'Caputo', 'normal')).toEqual({ seconds: 212.5, falls: 1, course: 2 });
    expect(bestFor(again, 'cocolalla', 'Yaarbro', 'normal')?.seconds).toBe(240);
    expect(progressOn(again, 'cocolalla').normal).toEqual({ finished: true, seconds: 212.5 });
  });
});
