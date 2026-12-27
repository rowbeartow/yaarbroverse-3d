import { expect, test, type Page } from '@playwright/test';
import { address, watch } from './helpers';

// How Caputo is drawn in the game itself: that the log rocks and he tilts on
// it, and that a pounce runs from its crouch to a landing that kicks up dust.
// The rules behind it are checked by tests/cat.test.ts and tests/moves.test.ts.

interface Input {
  moveX: number;
  moveZ: number;
  jump: boolean;
  move?: boolean;
}

interface Seen {
  nose: number;
  side: number;
  pounce: number;
  dust: number;
  rocked: string[];
}

/** Starts the grove at a piece as Caputo, played by a few lines of code, and notes the most he is ever drawn doing. */
const start = async (page: Page, at: string, pilot: 'run' | 'pounce'): Promise<void> => {
  await page.addInitScript(
    ([place, how]) => {
      const held = window as unknown as Record<string, unknown>;
      const seen: Seen = { nose: 0, side: 0, pounce: 0, dust: 0, rocked: [] };
      held.__seen = seen;
      held.__grovePreview = {
        level: 'bouncing-grove',
        at: place,
        difficulty: 'normal',
        hero: 'Caputo',
        pilot: (game: { seconds: number; z: number; groundId: string | null; level: { solids: { id: string; z: number; halfZ: number }[] } }): Input => {
          if (how === 'pounce') return { moveX: 0, moveZ: 0, jump: false, move: game.seconds > 0.3 && game.seconds < 0.4 };
          // Along the log and back, turning before its ends.
          const log = game.level.solids.find((s) => s.id === place)!;
          return { moveX: 0, moveZ: game.z > log.z - log.halfZ + 1.2 ? -0.6 : 0, jump: false };
        },
      };
      const look = (): void => {
        requestAnimationFrame(look);
        const pose = (held.__grove as { pose?: { tilt: { nose: number; side: number }; pounce: number | null; rocking: string | null; dust: number } | null } | undefined)?.pose;
        if (!pose) return;
        seen.nose = Math.max(seen.nose, Math.abs(pose.tilt.nose));
        seen.side = Math.max(seen.side, Math.abs(pose.tilt.side));
        seen.pounce = Math.max(seen.pounce, pose.pounce ?? 0);
        seen.dust = Math.max(seen.dust, pose.dust);
        if (pose.rocking && !seen.rocked.includes(pose.rocking)) seen.rocked.push(pose.rocking);
      };
      requestAnimationFrame(look);
    },
    [at, pilot] as const,
  );
  await page.goto(address());
};

const seen = (page: Page): Promise<Seen> => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);

test('on a tipping log he tilts nose down and rocks from side to side with it', async ({ page }) => {
  const problems = watch(page);
  await start(page, 'tip-log-1', 'run');
  // Far enough to see from the game's camera: 6 degrees to a side at this slow pace, and 10 nose down.
  await expect.poll(async () => (await seen(page)).side, { timeout: 90_000 }).toBeGreaterThan(0.1);
  await expect.poll(async () => (await seen(page)).nose, { timeout: 90_000 }).toBeGreaterThan(0.18);
  expect((await seen(page)).rocked).toEqual(['tip-log-1']);
  expect(problems).toEqual([]);
});

test('a pounce is drawn from its crouch right through to coming down, with dust', async ({ page }) => {
  const problems = watch(page);
  await start(page, 'bank-start', 'pounce');
  await expect.poll(async () => (await seen(page)).pounce, { timeout: 90_000 }).toBeGreaterThan(0.6);
  await expect.poll(async () => (await seen(page)).dust, { timeout: 90_000 }).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});
