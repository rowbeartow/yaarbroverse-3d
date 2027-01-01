// Sound, without a browser: nothing plays before the first tap or key press,
// mute works and is remembered, and what the rules report turns into the
// right sounds. A stand-in speaker writes down what it is asked to do.

import { AVALANCHE } from '../src/levels/selkirks/layout';
import { SELKIRKS_LEVEL } from '../src/levels/selkirks/level';
import { describe, expect, it } from 'vitest';
import { GameSounds, FAR, LAPPING, NEAR, RESCUE_RINGS, STROKE, byDistance, lappingAt, splashVolume } from '../src/audio/game-sounds';
import { buildLake } from '../src/levels/cocolalla/layout';
import { buildSandbox } from '../src/levels/sandbox/layout';
import { MUTE_KEY, Sound, type Memory, type PlayOptions, type Speaker } from '../src/audio/mix';
import { VOICE, soundAt, type SoundName } from '../src/audio/sounds';
import { Game } from '../src/game/game';
import { lineNumbers } from '../src/game/pike';
import { buildGrove } from '../src/levels/bouncing-grove/layout';
import { JUMP, RIGHT, hold, solid, yard } from './helpers/yard';

class Notebook implements Speaker {
  woken = 0;
  played: { name: SoundName; options: PlayOptions }[] = [];
  loops = new Map<SoundName, number>();
  music: SoundName | null = null;
  tunes: (SoundName | null)[] = [];
  /** Seconds each tune was asked to wait. */
  waits: number[] = [];
  muted: boolean | null = null;
  /** Everything it was asked to do that would reach the speakers. */
  calls = 0;
  wake(): void {
    this.woken += 1;
  }
  play(name: SoundName, options: PlayOptions): void {
    this.calls += 1;
    this.played.push({ name, options });
  }
  setLoop(name: SoundName, volume: number): void {
    this.calls += 1;
    this.loops.set(name, volume);
  }
  setMusic(name: SoundName | null): void {
    this.calls += 1;
    this.music = name;
  }
  playTune(name: SoundName | null, after = 0): void {
    this.calls += 1;
    this.tunes.push(name);
    this.waits.push(after);
  }
  setMuted(muted: boolean): void {
    this.muted = muted;
  }
  underwater = false;
  setUnderwater(under: boolean): void {
    this.underwater = under;
  }
  names(): SoundName[] {
    return this.played.map((entry) => entry.name);
  }
}

const shelf = (): Memory & { items: Map<string, string> } => {
  const items = new Map<string, string>();
  return { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) };
};

describe('before the first tap or key press', () => {
  it('plays nothing at all, whatever is asked for', () => {
    const speaker = new Notebook();
    const sound = new Sound(speaker, shelf());
    sound.setMusic('groveMusic');
    sound.play('bounce');
    sound.play('button');
    sound.playTune('leafTune');
    sound.setLoop('roll', 1);
    sound.setMuted(true);
    sound.setMuted(false);
    expect(sound.unlocked).toBe(false);
    expect(speaker.calls).toBe(0);
    expect(speaker.woken).toBe(0);
    expect(speaker.muted).toBeNull();
  });

  it('a whole game played before it makes no sound', () => {
    const speaker = new Notebook();
    const sounds = new GameSounds(new Sound(speaker, shelf()));
    const game = new Game(yard(), 'normal', 'Yaarbro');
    for (const input of [RIGHT, JUMP, RIGHT]) {
      hold(game, input, 0.5, () => sounds.step(game));
    }
    expect(speaker.calls).toBe(0);
  });

  it('the first tap starts the music that was waiting, and sounds play from then on', () => {
    const speaker = new Notebook();
    const sound = new Sound(speaker, shelf());
    sound.setMusic('groveMusic');
    sound.setLoop('mosquitoHover', 0.5);
    sound.unlock();
    expect(sound.unlocked).toBe(true);
    expect(speaker.woken).toBe(1);
    expect(speaker.music).toBe('groveMusic');
    expect(speaker.loops.get('mosquitoHover')).toBe(0.5);
    sound.play('bounce');
    expect(speaker.names()).toEqual(['bounce']);
  });

  it('later taps wake the speaker again without starting the music twice', () => {
    const speaker = new Notebook();
    const sound = new Sound(speaker, shelf());
    sound.setMusic('groveMusic');
    sound.unlock();
    const calls = speaker.calls;
    sound.unlock();
    sound.unlock();
    expect(speaker.woken).toBe(3);
    expect(speaker.calls).toBe(calls);
  });
});

describe('mute', () => {
  it('starts with sound on', () => {
    expect(new Sound(new Notebook(), shelf()).muted).toBe(false);
  });

  it('silences single sounds and tunes, and tells the speaker', () => {
    const speaker = new Notebook();
    const sound = new Sound(speaker, shelf());
    sound.unlock();
    sound.toggleMute();
    expect(sound.muted).toBe(true);
    expect(speaker.muted).toBe(true);
    sound.play('bounce');
    sound.playTune('leafTune');
    expect(speaker.played).toEqual([]);
    expect(speaker.tunes).toEqual([]);
    sound.toggleMute();
    expect(speaker.muted).toBe(false);
    sound.play('bounce');
    expect(speaker.names()).toEqual(['bounce']);
  });

  it('keeps the music going underneath, so it is there when sound comes back', () => {
    const speaker = new Notebook();
    const sound = new Sound(speaker, shelf());
    sound.setMusic('groveMusic');
    sound.unlock();
    sound.setMuted(true);
    expect(speaker.music).toBe('groveMusic');
  });

  it('is remembered between visits', () => {
    const memory = shelf();
    const first = new Sound(new Notebook(), memory);
    first.setMuted(true);
    expect(memory.items.get(MUTE_KEY)).toBe('yes');
    const speaker = new Notebook();
    const second = new Sound(speaker, memory);
    expect(second.muted).toBe(true);
    second.unlock();
    expect(speaker.muted).toBe(true);
    second.play('bounce');
    expect(speaker.played).toEqual([]);
    second.setMuted(false);
    expect(new Sound(new Notebook(), memory).muted).toBe(false);
  });

  it('can be set before the first tap, and is remembered then too', () => {
    const memory = shelf();
    const speaker = new Notebook();
    const sound = new Sound(speaker, memory);
    sound.toggleMute();
    expect(speaker.calls).toBe(0);
    expect(memory.items.get(MUTE_KEY)).toBe('yes');
    sound.unlock();
    expect(speaker.muted).toBe(true);
  });

  it('tells the page, so the button can show it', () => {
    const sound = new Sound(new Notebook(), shelf());
    const seen: boolean[] = [];
    sound.onMute = (muted) => seen.push(muted);
    sound.toggleMute();
    sound.toggleMute();
    expect(seen).toEqual([true, false]);
  });

  it('still works when the browser will not store anything', () => {
    const broken: Memory = {
      getItem: () => {
        throw new Error('no storage');
      },
      setItem: () => {
        throw new Error('no storage');
      },
    };
    const speaker = new Notebook();
    const sound = new Sound(speaker, broken);
    expect(sound.muted).toBe(false);
    sound.unlock();
    sound.setMuted(true);
    expect(sound.muted).toBe(true);
    expect(speaker.muted).toBe(true);
    expect(new Sound(new Notebook(), null).muted).toBe(false);
  });
});

describe('distance', () => {
  it('is full close by, fades steadily, and is gone out of earshot', () => {
    expect(byDistance(0)).toBe(1);
    expect(byDistance(NEAR)).toBe(1);
    expect(byDistance(FAR)).toBe(0);
    expect(byDistance(FAR + 30)).toBe(0);
    let before = 1;
    for (let metres = NEAR; metres <= FAR; metres += 0.5) {
      const now = byDistance(metres);
      expect(now).toBeLessThanOrEqual(before);
      before = now;
    }
  });

  it('carries past the edge of the screen: still a quarter as loud at 30 metres', () => {
    expect(byDistance(30)).toBeGreaterThan(0.25);
    expect(byDistance(15)).toBeGreaterThan(0.45);
  });
});

const listening = (game: Game): { speaker: Notebook; sound: Sound; sounds: GameSounds; run: (input: Parameters<typeof hold>[1], seconds: number) => void } => {
  const speaker = new Notebook();
  const sound = new Sound(speaker, shelf());
  sound.unlock();
  const sounds = new GameSounds(sound);
  return { speaker, sound, sounds, run: (input, seconds) => hold(game, input, seconds, () => sounds.step(game)) };
};

describe('what the game sounds like', () => {
  it('a jump is a quiet push-off and a landing a soft double step, both in the sound of the surface', () => {
    const idle = { moveX: 0, moveZ: 0, jump: false };
    for (const [kind, push, land] of [['bank', 'pushMoss', 'landMoss'], ['log', 'pushWood', 'landWood'], ['stump', 'pushWood', 'landWood']] as const) {
      const level = yard();
      for (const piece of level.solids) piece.kind = kind;
      const game = new Game(level, 'normal', 'Yaarbro');
      const { speaker, run } = listening(game);
      run(idle, 0.1);
      run(JUMP, 0.1);
      expect(speaker.names(), kind).toContain(push);
      run(idle, 2);
      expect(speaker.names(), kind).toContain(land);
    }
  });

  it("Caputo's jump and landing are in his softer voice", () => {
    const game = new Game(yard(), 'normal', 'Caputo');
    const { speaker, run } = listening(game);
    run(JUMP, 0.1);
    run({ moveX: 0, moveZ: 0, jump: false }, 2);
    const heard = speaker.played.filter((entry) => entry.name.startsWith('push') || entry.name.startsWith('land'));
    expect(heard.length).toBe(2);
    expect(heard.every((entry) => entry.options.voice === 'caputo')).toBe(true);
  });

  it('footsteps on moss for a bank and on wood for a log, a stride apart', () => {
    const level = yard([solid('floor', 40, 0, 40, 5, 0)], { spawn: { x: 2, y: 0, z: 0 } });
    level.solids[0]!.kind = 'bank';
    const game = new Game(level, 'normal', 'Yaarbro');
    const { speaker, run } = listening(game);
    run(RIGHT, 2);
    const steps = speaker.played.filter((entry) => entry.name === 'stepMoss');
    expect(speaker.names()).not.toContain('landMoss');
    // About 12 metres at walking speed, a step every metre and a quarter.
    expect(steps.length).toBeGreaterThanOrEqual(8);
    expect(steps.length).toBeLessThanOrEqual(10);
    expect(steps.every((entry) => entry.options.voice === 'yaarbro')).toBe(true);

    level.solids[0]!.kind = 'log';
    speaker.played = [];
    run(RIGHT, 1);
    expect(speaker.names()).toContain('stepWood');
    expect(speaker.names()).not.toContain('stepMoss');
  });

  it('Caputo steps more often, in his own softer voice', () => {
    const level = () => yard([solid('floor', 40, 0, 40, 5, 0)], { spawn: { x: 2, y: 0, z: 0 } });
    const cat = new Game(level(), 'normal', 'Caputo');
    const dwarf = new Game(level(), 'normal', 'Yaarbro');
    const a = listening(cat);
    const b = listening(dwarf);
    a.run(RIGHT, 2);
    b.run(RIGHT, 2);
    const catSteps = a.speaker.played.filter((entry) => entry.name.startsWith('step'));
    expect(catSteps.length).toBeGreaterThan(b.speaker.played.filter((entry) => entry.name.startsWith('step')).length);
    expect(catSteps.every((entry) => entry.options.voice === 'caputo')).toBe(true);
  });

  it('standing still makes no footsteps', () => {
    const game = new Game(yard(), 'normal', 'Yaarbro');
    const { speaker, run } = listening(game);
    run({ moveX: 0, moveZ: 0, jump: false }, 2);
    expect(speaker.played).toEqual([]);
  });

  it("Yaarbro's roll rumbles while he rolls, with no footsteps, and stops when he stops", () => {
    const level = yard([solid('floor', 40, 0, 40, 5, 0)], { spawn: { x: 2, y: 0, z: 0 } });
    const game = new Game(level, 'normal', 'Yaarbro');
    const { speaker, run } = listening(game);
    run({ ...RIGHT, move: true }, 1);
    expect(speaker.loops.get('roll')).toBeGreaterThan(0.5);
    expect(speaker.names().filter((name) => name.startsWith('step'))).toEqual([]);
    run({ moveX: 0, moveZ: 0, jump: false }, 0.2);
    expect(speaker.loops.get('roll')).toBe(0);
  });

  it('the avalanche roars while it comes down, louder the nearer it is, and not before or long after', () => {
    const level = SELKIRKS_LEVEL.build('easy');
    const game = new Game(level, 'easy', 'Yaarbro');
    const { speaker, run } = listening(game);
    game.startDown(AVALANCHE.from - 12, level.hill!.plan.sides[0].middle(AVALANCHE.from - 12));
    run({ moveX: 0, moveZ: 0, jump: false }, 0.1);
    expect(speaker.loops.get('avalanche') ?? 0).toBe(0);
    while (game.slide!.phase === 'waiting') run({ moveX: 0, moveZ: 0, jump: false }, 0.1);
    const far = speaker.loops.get('avalanche')!;
    expect(far).toBeGreaterThan(0.3);
    run({ moveX: 0, moveZ: 1, jump: false }, 5);
    expect(speaker.loops.get('avalanche')).toBeGreaterThan(far);
    game.startDown(AVALANCHE.to + 20, 0);
    run({ moveX: 0, moveZ: 0, jump: false }, 0.1);
    expect(speaker.loops.get('avalanche')).toBe(0);
  });

  it("Caputo's pounce", () => {
    const game = new Game(yard(), 'normal', 'Caputo');
    const { speaker, run } = listening(game);
    run({ ...RIGHT, move: true }, 0.1);
    expect(speaker.names()).toContain('pounce');
  });

  it("the new button: Walblum's kick for Yaarbro and Claw Slash for Caputo, once for each time it is sent, as the recording is", () => {
    for (const [hero, own] of [['Yaarbro', 'kick'], ['Caputo', 'clawSlash']] as const) {
      const game = new Game(yard(), 'normal', hero, { ability: true });
      const { speaker, run } = listening(game);
      run({ moveX: 0, moveZ: 0, jump: false, attack: true }, 1.5);
      const sent = speaker.played.filter((entry) => ['kick', 'clawSlash', 'pounce'].includes(entry.name));
      expect(sent.map((entry) => entry.name)).toEqual([own]);
      // Not in Caputo's softened voice: that would dull the swishes the owner picked.
      expect(sent[0].options.voice).toBeUndefined();
      // Every level can play it: a player who has won the button has it everywhere.
      for (const level of ['bouncing-grove', 'cocolalla', 'sandbox']) expect(soundAt(own, level)).toBe(true);
    }
  });

  it('a hit, and running out of hearts', () => {
    const game = new Game(yard(), 'hard', 'Yaarbro');
    const { speaker, run } = listening(game);
    const hearts = game.hearts;
    for (let lost = 1; lost <= hearts; lost++) {
      game.protectedFor = 0;
      game.hurt(game.x + 1, game.z);
      run({ moveX: 0, moveZ: 0, jump: false }, 0.05);
    }
    const names = speaker.names();
    expect(names.filter((name) => name === 'hit').length).toBe(hearts - 1);
    expect(names.filter((name) => name === 'heartsOut').length).toBe(1);
  });

  it('starting again quiets what lasts and cuts a tune short', () => {
    const game = new Game(yard(), 'normal', 'Yaarbro');
    const { speaker, sound, sounds } = listening(game);
    sound.setLoop('roll', 1);
    sounds.reset();
    expect(speaker.loops.get('roll')).toBe(0);
    expect(speaker.tunes).toEqual([null]);
  });
});

describe('in the grove', () => {
  const grove = (hero: 'Yaarbro' | 'Caputo' = 'Yaarbro') => new Game(buildGrove('normal'), 'normal', hero);

  it('a bounce off a mushroom, a checkpoint, and the golden leaf tune', () => {
    const game = grove();
    const { speaker, run } = listening(game);
    const idle = { moveX: 0, moveZ: 0, jump: false };
    const mushroom = game.level.solids.find((s) => s.kind === 'mushroom')!;
    game.x = mushroom.x;
    game.z = mushroom.z;
    game.y = mushroom.top + 1;
    game.grounded = false;
    run(idle, 0.6);
    expect(speaker.names()).toContain('bounce');

    const bank = game.level.solids.filter((s) => s.safe)[1]!;
    game.x = bank.x;
    game.z = bank.z;
    game.y = bank.top + 0.5;
    game.vx = 0;
    game.vy = 0;
    game.vz = 0;
    game.grounded = false;
    run(idle, 0.6);
    expect(speaker.names()).toContain('checkpoint');

    // The leaf is out of reach until the marmot chief is beaten.
    game.x = game.level.leaf.x;
    game.y = game.level.leaf.y;
    game.z = game.level.leaf.z;
    run(idle, 0.1);
    expect(game.complete).toBe(false);
    Object.assign(game.boss!, { phase: 'defeated', health: 0 });
    game.x = game.level.leaf.x;
    game.y = game.level.leaf.y;
    game.z = game.level.leaf.z;
    run(idle, 0.1);
    expect(game.complete).toBe(true);
    expect(speaker.tunes).toEqual(['leafTune']);
    // Nobody is rescued here: the tune does not wait.
    expect(speaker.waits).toEqual([0]);
    expect(speaker.names()).not.toContain('rescue');
  });

  it('a fall off the route', () => {
    const game = grove();
    const { speaker, run } = listening(game);
    game.x += 30;
    game.grounded = false;
    run({ moveX: 0, moveZ: 0, jump: false }, 4);
    expect(speaker.names()).toContain('fall');
  });

  it("each enemy's warning and attack are heard, quieter from further off", () => {
    const game = grove();
    const { speaker, sounds } = listening(game);
    const marmot = game.enemies.find((enemy) => enemy.kind === 'marmot')!;
    const mosquito = game.enemies.find((enemy) => enemy.kind === 'mosquito')!;
    const hear = (enemy: typeof marmot, phase: 'warning' | 'attack', metres: number) => {
      game.x = enemy.x + metres;
      game.y = enemy.y;
      game.z = enemy.z;
      game.events = [{ type: 'enemy', id: enemy.spot.id, kind: enemy.kind, phase }];
      speaker.played = [];
      sounds.step(game);
      return speaker.played.filter((entry) => !entry.name.startsWith('step'))[0];
    };
    expect(hear(marmot, 'warning', 3)).toEqual({ name: 'marmotTell', options: { volume: 1 } });
    expect(hear(marmot, 'attack', 3)?.name).toBe('marmotThrow');
    expect(hear(mosquito, 'warning', 3)?.name).toBe('mosquitoTell');
    expect(hear(mosquito, 'attack', 3)?.name).toBe('mosquitoDive');
    const far = hear(marmot, 'warning', 25);
    expect(far?.name).toBe('marmotTell');
    expect(far?.options.volume).toBeGreaterThan(0.2);
    expect(far?.options.volume).toBeLessThan(0.5);
    // Out of earshot there is nothing to hear.
    expect(hear(marmot, 'warning', FAR + 5)).toBeUndefined();
  });

  it("the mosquito's whine grows as the hero comes near, before it is on screen, and stops when it is beaten", () => {
    const game = grove();
    const { speaker, sounds } = listening(game);
    const mosquito = game.enemies.find((enemy) => enemy.kind === 'mosquito')!;
    const whineAt = (metres: number): number => {
      game.x = mosquito.x;
      game.y = mosquito.y;
      game.z = mosquito.z + metres;
      game.events = [];
      sounds.step(game);
      return speaker.loops.get('mosquitoHover') ?? 0;
    };
    expect(whineAt(80)).toBe(0);
    const far = whineAt(35);
    const near = whineAt(10);
    expect(far).toBeGreaterThan(0);
    expect(near).toBeGreaterThan(far);
    expect(whineAt(2)).toBe(1);
    mosquito.phase = 'defeated';
    expect(whineAt(2)).toBe(0);
  });

  it('landing on an enemy', () => {
    const game = grove();
    const { speaker, sounds } = listening(game);
    game.events = [{ type: 'strike', id: 'x', kind: 'marmot', how: 'stomp', left: 1 }];
    sounds.step(game);
    expect(speaker.names()).toContain('strike');
  });

  it('a boss: its warning, its throw, its charge, a hit, a landing that bounces off, and being beaten', () => {
    const game = grove();
    const { speaker, sounds } = listening(game);
    const heard = (event: (typeof game.events)[number]): string[] => {
      const before = speaker.names().length;
      game.events = [event];
      sounds.step(game);
      return speaker.names().slice(before);
    };
    const id = 'marmot-chief';
    expect(heard({ type: 'boss', id, what: 'phase', phase: 'warning', attack: 'throw' })).toEqual(['marmotTell']);
    expect(heard({ type: 'boss', id, what: 'phase', phase: 'attack', attack: 'throw' })).toEqual(['marmotThrow']);
    expect(heard({ type: 'boss', id, what: 'phase', phase: 'attack', attack: 'charge' })).toEqual(['pounce']);
    expect(heard({ type: 'boss', id, what: 'hit', how: 'stomp', left: 3 })).toEqual(['strike']);
    expect(heard({ type: 'boss', id, what: 'blocked' })).toEqual(['bounce']);
    expect(heard({ type: 'boss', id, what: 'beaten' })).toEqual(['bossBeaten']);
    // Resting and going back on watch make no sound.
    expect(heard({ type: 'boss', id, what: 'phase', phase: 'rest', attack: 'throw' })).toEqual([]);
    expect(heard({ type: 'boss', id, what: 'phase', phase: 'idle', attack: null })).toEqual([]);
  });

  it('the monster pike: a chime the moment a hit would count, and a clonk for every hit that does not', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const game = new Game(buildLake(difficulty), difficulty, 'Yaarbro');
      const { speaker, sounds } = listening(game);
      const heard = (event: (typeof game.events)[number]): string[] => {
        const before = speaker.names().length;
        game.events = [event];
        sounds.step(game);
        return speaker.names().slice(before);
      };
      const id = game.level.pike!.id;
      const guarded = game.level.pike!.numbers.guarded;
      expect(guarded).toBe(difficulty !== 'easy');
      // The chime comes once an attack: with the jaws where a hit counts from then, and on Hard only when it lies spent.
      expect(heard({ type: 'pike', id, what: 'phase', phase: 'gape' }).includes('pikeOpen')).toBe(!guarded);
      expect(heard({ type: 'pike', id, what: 'phase', phase: 'rest' }).includes('pikeOpen')).toBe(guarded);
      expect(heard({ type: 'pike', id, what: 'phase', phase: 'circling' })).toEqual([]);
      // A landing that bounces off and a roll that does nothing sound the same, and neither sounds like a hit.
      expect(heard({ type: 'pike', id, what: 'blocked' })).toEqual(['pikeShrug']);
      expect(heard({ type: 'pike', id, what: 'glanced' })).toEqual(['pikeShrug']);
      expect(heard({ type: 'pike', id, what: 'hit', how: 'stomp', left: 2 })).toEqual(['crocHit']);
    }
  });

  it('the monster pike has sounds of its own as it takes the line, comes up beside the log and snaps', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const game = new Game(buildLake(difficulty), difficulty, 'Yaarbro');
      const { speaker, sounds } = listening(game);
      const heard = (event: (typeof game.events)[number]): string[] => {
        const before = speaker.names().length;
        game.events = [event];
        sounds.step(game);
        return speaker.names().slice(before);
      };
      const id = game.level.pike!.id;
      expect(heard({ type: 'pike', id, what: 'hooked' })).toEqual(['pikeHooked']);
      // Coming up is its own splash, under the growl that is still its warning.
      expect(heard({ type: 'pike', id, what: 'phase', phase: 'gape' }).filter((name) => name !== 'pikeOpen')).toEqual(['pikeSurface', 'crocTell']);
      expect(heard({ type: 'pike', id, what: 'phase', phase: 'snap' })).toEqual(['pikeSnap']);
      // The rest is borrowed still.
      expect(heard({ type: 'pike', id, what: 'dragged' })).toEqual(['crocSplash']);
      expect(heard({ type: 'pike', id, what: 'phase', phase: 'charge-tell' })).toEqual(['crocTell']);
    }
  });

  it("the rescue: reaching Walblum rings his chime, and the golden leaf tune waits for it", () => {
    const game = new Game(buildLake('normal'), 'normal', 'Yaarbro');
    const { speaker, run } = listening(game);
    const idle = { moveX: 0, moveZ: 0, jump: false };
    game.startOn('dock');
    for (const enemy of game.enemies) Object.assign(enemy, { phase: 'defeated', timer: 99 });
    Object.assign(game.pike!, { phase: 'beaten', health: 0, timer: 99 });
    Object.assign(game.rescue!, { phase: 'waiting', timer: 0 });
    run(idle, 0.1);
    expect(speaker.names()).not.toContain('rescue');
    const { leaf } = game.level;
    Object.assign(game, { x: leaf.x, z: leaf.z });
    run(idle, 0.2);
    expect(game.complete).toBe(true);
    expect(speaker.names().filter((name) => name === 'rescue')).toHaveLength(1);
    expect(speaker.tunes).toEqual(['leafTune']);
    expect(speaker.waits).toEqual([RESCUE_RINGS]);
  });

  it("a boss's warnings, throws and hits are the scout's sounds played lower, and nothing else is", () => {
    const game = grove();
    const { speaker, sounds } = listening(game);
    const id = 'marmot-chief';
    game.events = [
      { type: 'boss', id, what: 'phase', phase: 'intro', attack: null },
      { type: 'boss', id, what: 'phase', phase: 'warning', attack: 'throw' },
      { type: 'boss', id, what: 'phase', phase: 'attack', attack: 'throw' },
      { type: 'boss', id, what: 'phase', phase: 'roar', attack: null },
      { type: 'boss', id, what: 'hit', how: 'stomp', left: 3 },
      { type: 'boss', id, what: 'phase', phase: 'attack', attack: 'charge' },
      { type: 'boss', id, what: 'blocked' },
      { type: 'boss', id, what: 'beaten' },
      { type: 'strike', id: 'x', kind: 'marmot', how: 'stomp', left: 1 },
    ];
    sounds.step(game);
    expect(speaker.played.map((entry) => [entry.name, entry.options.voice])).toEqual([
      ['marmotTell', 'chief'],
      ['marmotTell', 'chief'],
      ['marmotThrow', 'chief'],
      ['marmotTell', 'chief'],
      ['strike', 'chief'],
      ['pounce', undefined],
      ['bounce', undefined],
      ['bossBeaten', undefined],
      ['strike', undefined],
    ]);
    expect(VOICE.chief.rate).toBeLessThan(VOICE.yaarbro.rate);
  });

  it('a sidekick its boss has not called makes no whine', () => {
    const game = grove();
    const { speaker, sounds } = listening(game);
    const sidekick = game.enemies.find((enemy) => enemy.spot.sidekickOf)!;
    expect(sidekick.dormant).toBe(true);
    for (const enemy of game.enemies) if (enemy !== sidekick) enemy.phase = 'defeated';
    Object.assign(game, { x: sidekick.x, z: sidekick.z + 2 });
    game.events = [];
    sounds.step(game);
    expect(speaker.loops.get('mosquitoHover') ?? 0).toBe(0);
    sidekick.dormant = false;
    sounds.step(game);
    expect(speaker.loops.get('mosquitoHover')).toBeGreaterThan(0);
  });
});

describe('in the water', () => {
  /** A hero dropped into the Sandbox's pool from `height` metres over the water. */
  const dropped = (height: number, hero: 'Yaarbro' | 'Caputo' = 'Yaarbro', difficulty: 'easy' | 'normal' = 'normal') => {
    const game = new Game(buildSandbox(difficulty), difficulty, hero);
    const pool = game.level.water![0];
    Object.assign(game, { x: 0, z: pool.maxZ - 4, y: pool.surface + height, vx: 0, vy: 0, vz: 0, grounded: false, groundId: null });
    return { game, ...listening(game) };
  };
  const idle = { moveX: 0, moveZ: 0, jump: false };

  it('going in splashes, louder the higher the drop', () => {
    const low = dropped(0.5);
    low.run(idle, 1.5);
    const high = dropped(6);
    high.run(idle, 2.5);
    const volume = (speaker: Notebook): number => speaker.played.find((entry) => entry.name === 'waterIn')!.options.volume!;
    expect(volume(high.speaker)).toBeGreaterThan(volume(low.speaker));
    expect(splashVolume(0)).toBeGreaterThan(0.3);
    expect(splashVolume(40)).toBe(1);
  });

  it.each(['Yaarbro', 'Caputo'] as const)('%s makes a stroke for each stretch swum at the surface, none standing still, none underwater', (hero) => {
    const { speaker, run } = dropped(0.5, hero);
    run(idle, 2);
    expect(speaker.names()).not.toContain('stroke');
    run({ moveX: 0, moveZ: -1, jump: false }, 2);
    const strokes = speaker.names().filter((name) => name === 'stroke').length;
    // About 3.6 metres a second at the surface.
    expect(strokes).toBeGreaterThanOrEqual(Math.floor((3.6 * 1.5) / STROKE[hero]));
    speaker.played = [];
    run({ moveX: 0, moveZ: -1, jump: false, move: true }, 1.5);
    expect(speaker.names()).not.toContain('stroke');
    expect(speaker.names()).not.toContain('stepMoss');
  });

  it('underwater everything is muffled, and surfacing clears it with a splash', () => {
    const { speaker, sound, run } = dropped(0.5);
    run(idle, 2);
    expect(speaker.underwater).toBe(false);
    run({ ...idle, move: true }, 1);
    expect(speaker.underwater).toBe(true);
    expect(sound.underwater).toBe(true);
    run(idle, 5);
    expect(speaker.underwater).toBe(false);
    expect(speaker.names()).toContain('surfacing');
  });

  it('a new run clears the muffle', () => {
    const { speaker, sounds, run } = dropped(0.5);
    run({ ...idle, move: true }, 2);
    expect(speaker.underwater).toBe(true);
    sounds.reset();
    expect(speaker.underwater).toBe(false);
  });

  it('running out of breath sounds like running out of hearts', () => {
    const { speaker, run } = dropped(0.5);
    run({ ...idle, move: true }, 16);
    expect(speaker.names()).toContain('heartsOut');
  });
});

describe('water lapping', () => {
  it('is full by and in the water, fades out 20 m away, and is never heard where there is no water', () => {
    const pool = [{ id: 'p', minX: -2, maxX: 2, minZ: -10, maxZ: 0, surface: 0, floor: -4 }];
    expect(lappingAt(pool, 0, -5)).toBe(1);
    expect(lappingAt(pool, 0, LAPPING.full)).toBe(1);
    const halfway = lappingAt(pool, 0, (LAPPING.full + LAPPING.gone) / 2);
    expect(halfway).toBeGreaterThan(0);
    expect(halfway).toBeLessThan(1);
    expect(lappingAt(pool, 0, LAPPING.gone + 1)).toBe(0);
    expect(lappingAt(undefined, 0, 0)).toBe(0);
  });

  it('laps all the way across Cocolalla Lake, and not in the grove', () => {
    const lake = new Game(buildLake('normal'), 'normal', 'Yaarbro');
    const lakeSound = listening(lake);
    lakeSound.sounds.step(lake);
    expect(lakeSound.speaker.loops.get('lapping')).toBe(1);
    const forest = new Game(buildGrove('normal'), 'normal', 'Yaarbro');
    const forestSound = listening(forest);
    forestSound.sounds.step(forest);
    expect(forestSound.speaker.loops.get('lapping') ?? 0).toBe(0);
  });
});

describe('a rope swing', () => {
  it('creaks as a hero takes hold and whooshes as they let go', () => {
    const game = new Game(buildLake('normal'), 'normal', 'Yaarbro');
    const { speaker, sounds } = listening(game);
    game.events = [{ type: 'rope', id: 'rope-1', what: 'grab' }];
    sounds.step(game);
    expect(speaker.names()).toContain('ropeGrab');
    speaker.played.length = 0;
    game.events = [{ type: 'rope', id: 'rope-1', what: 'release' }];
    sounds.step(game);
    expect(speaker.names()).toContain('ropeRelease');
  });
});

describe('collecting', () => {
  it('plays a drop for a huckleberry and a chime for a hidden leaf', () => {
    const game = new Game(buildLake('normal'), 'normal', 'Yaarbro');
    const { speaker, sounds } = listening(game);
    game.events = [{ type: 'pickup', id: 'shore-1', kind: 'berry', found: 1 }];
    sounds.step(game);
    expect(speaker.names()).toContain('huckleberry');
    speaker.played.length = 0;
    game.events = [{ type: 'pickup', id: 'leaf-logs', kind: 'leaf', found: 1 }];
    sounds.step(game);
    expect(speaker.names()).toEqual(['hiddenLeaf']);
  });
});

describe('fishing', () => {
  it('plays the cast, a quiet splash as the lure lands, the bite, a splash to warn of a thrash and a lower one for the thrash, and the catch', () => {
    const game = new Game(buildLake('normal'), 'normal', 'Yaarbro');
    const { speaker, sounds } = listening(game);
    const heard = (event: object): Array<{ name: string; volume?: number }> => {
      speaker.played.length = 0;
      game.events = [{ type: 'fishing', ...event } as never];
      sounds.step(game);
      return speaker.played.map((each) => ({ name: each.name, volume: each.options?.volume }));
    };
    expect(heard({ what: 'cast' }).map((each) => each.name)).toEqual(['fishCast']);
    const plop = heard({ what: 'plop' });
    expect(plop.map((each) => each.name)).toEqual(['fishSplash']);
    expect(plop[0].volume).toBeLessThan(0.5);
    expect(heard({ what: 'bite', species: 'bass' }).map((each) => each.name)).toEqual(['fishBite']);
    // The warning is the loud one: it is the moment to let go.
    const tell = heard({ what: 'tell', species: 'bass' });
    expect(tell.map((each) => each.name)).toEqual(['fishSplash']);
    expect(tell[0].volume ?? 1).toBe(1);
    const thrash = heard({ what: 'thrash', species: 'bass' });
    expect(thrash.map((each) => each.name)).toEqual(['fishSplash']);
    expect(thrash[0].volume).toBeLessThan(1);
    expect(heard({ what: 'landed', species: 'bass', size: 40 }).map((each) => each.name)).toEqual(['fishLanded']);
    // The line going: broken by any fish, or shaken off by the monster pike.
    for (const what of ['snapped', 'thrown']) expect(heard({ what }).map((each) => each.name), what).toEqual(['lineSnap']);
    // Nothing for the moments that have no sound of their own.
    for (const what of ['start', 'stop', 'nibble', 'hooked', 'calm', 'missed', 'scared', 'away', 'wound']) expect(heard({ what, species: 'bass' }), what).toEqual([]);
  });

  it('the reel winds while the button reels a hooked fish, louder through a thrash, and quietly while it winds an empty line in', () => {
    const game = new Game(buildLake('normal'), 'normal', 'Yaarbro');
    const { speaker, sounds } = listening(game);
    sounds.step(game);
    // Silent to begin with: a loop that has never sounded is not even asked for.
    expect(speaker.loops.get('fishReel') ?? 0).toBe(0);
    Object.assign(game.fishing!, { phase: 'hooked', reeling: true, fight: 'calm' });
    sounds.step(game);
    expect(speaker.loops.get('fishReel')).toBe(0.7);
    game.fishing!.fight = 'thrash';
    sounds.step(game);
    expect(speaker.loops.get('fishReel')).toBe(1);
    game.fishing!.reeling = false;
    sounds.step(game);
    expect(speaker.loops.get('fishReel')).toBe(0);
    Object.assign(game.fishing!, { phase: 'wait', reeling: true });
    sounds.step(game);
    expect(speaker.loops.get('fishReel')).toBe(0.5);
    Object.assign(game.fishing!, { phase: 'aim', reeling: false });
    sounds.step(game);
    expect(speaker.loops.get('fishReel')).toBe(0);
  });

  it('the fishing sounds are the lake’s own: a level with nowhere to fish never asks for the reel', () => {
    const game = new Game(buildGrove('normal'), 'normal', 'Yaarbro');
    const { speaker, sounds } = listening(game);
    sounds.step(game);
    expect(speaker.loops.has('fishReel')).toBe(false);
  });
});

describe("the hooked pike's leap", () => {
  it('plays the heavy splash once as it crashes back in, and nothing for a pike that is off the line by then', () => {
    const game = new Game(buildLake('normal'), 'normal', 'Yaarbro');
    const { speaker, sounds } = listening(game);
    const pike = game.pike!;
    const fishing = game.fishing!;
    const thrash = 1.9;
    const at = (into: number): string[] => {
      speaker.played.length = 0;
      game.events = [];
      Object.assign(fishing, { phase: 'hooked', fight: 'thrash', fightFor: thrash - into, fightLasts: thrash, monster: lineNumbers(pike.spot.numbers) });
      sounds.step(game);
      return speaker.names();
    };
    pike.phase = 'hooked';
    expect(at(0.1)).not.toContain('crocSplash');
    expect(at(0.6)).not.toContain('crocSplash');
    expect(at(1.2)).toContain('crocSplash');
    expect(at(1.3)).not.toContain('crocSplash');
    // Dragged in mid-leap: the drag has its own splash, and the leap adds none.
    expect(at(0.5)).not.toContain('crocSplash');
    pike.phase = 'dragging';
    expect(at(0.6)).not.toContain('crocSplash');
  });
});

describe('a crocodile stepping stone', () => {
  it('growls as its hold runs out, bites if it snaps, and splashes quietly as it comes up or goes under', () => {
    const game = new Game(buildLake('hard'), 'hard', 'Yaarbro');
    const stone = game.level.solids.find((s) => s.id === 'stone-1')!;
    Object.assign(game, { x: stone.x, z: stone.z, y: stone.top });
    const { speaker, sounds } = listening(game);
    const heard = (what: 'tell' | 'snap' | 'fall' | 'back'): string[] => {
      speaker.played.length = 0;
      game.events = [{ type: 'piece', id: 'stone-1', kind: 'float', what }];
      sounds.step(game);
      return speaker.names();
    };
    expect(heard('tell')).toContain('crocTell');
    expect(heard('snap')).toContain('crocBite');
    expect(heard('fall')).toContain('crocSplash');
    expect(heard('back')).toContain('crocSplash');
  });
});

describe('the crocodile', () => {
  it('growls at its tell, bites as it lunges, splashes as it comes down or is beaten, and thumps when struck', () => {
    const level = buildLake('normal');
    level.enemies = [{ id: 'croc', kind: 'crocodile', x: 0, y: -0.25, z: -60, arena: { minX: -8, maxX: 8, minZ: -70, maxZ: -50 }, surface: 0, floor: -4 }];
    const game = new Game(level, 'normal', 'Yaarbro');
    const croc = game.enemies[0];
    // The hero right beside it, so nothing is faded out by distance.
    Object.assign(game, { x: croc.x + 1, z: croc.z, y: croc.y });
    const { speaker, sounds } = listening(game);
    const heard = (event: (typeof game.events)[number]): string[] => {
      speaker.played.length = 0;
      game.events = [event];
      sounds.step(game);
      return speaker.names();
    };
    const id = croc.spot.id;
    expect(heard({ type: 'enemy', id, kind: 'crocodile', phase: 'warning' })).toContain('crocTell');
    expect(heard({ type: 'enemy', id, kind: 'crocodile', phase: 'attack' })).toContain('crocBite');
    expect(heard({ type: 'enemy', id, kind: 'crocodile', phase: 'rest' })).toContain('crocSplash');
    expect(heard({ type: 'enemy', id, kind: 'crocodile', phase: 'defeated' })).toContain('crocSplash');
    expect(heard({ type: 'strike', id, kind: 'crocodile', how: 'stomp', left: 0 })).toEqual(expect.arrayContaining(['crocHit']));
    expect(heard({ type: 'strike', id, kind: 'crocodile', how: 'stomp', left: 0 })).not.toContain('strike');
  });
});
