"""Draws the grove's foliage sheet: every bough, frond, leaf, flower and hanging
moss the forest is dressed with, modelled leaf by leaf and drawn flat-on.
Original work, made for this game.

    python tools/textures/foliage.py <out.png> [cell,cell,...]

The cells are listed in CELLS, in pixels from the top left. The game reads the
same places from src/view/grove/foliage-sheet.ts: change both together.
"""

import sys

import numpy as np
from PIL import Image

from kit import Shapes, draw, mix, srgb, to_srgb

SIZE = 2048
CELLS = {
    'cedarA': (0, 0, 512, 1024),
    'cedarB': (512, 0, 512, 1024),
    'fir': (1024, 0, 512, 1024),
    'fern': (1536, 0, 512, 1024),
    'leafA': (0, 1024, 512, 512),
    'leafB': (512, 1024, 512, 512),
    'grass': (1024, 1024, 512, 512),
    'umbel': (1536, 1024, 256, 512),
    'beardA': (1792, 1024, 128, 512),
    'beardB': (1920, 1024, 128, 512),
    'fringe': (0, 1536, 1536, 256),
    'berry': (1536, 1536, 512, 512),
    'clover': (0, 1792, 256, 256),
    'moss': (256, 1792, 256, 256),
    'daisy': (512, 1792, 256, 256),
    'bell': (768, 1792, 256, 256),
    'fiddle': (1024, 1792, 256, 256),
    'leaf': (1280, 1792, 256, 256),
}

GREEN = {
    'cedar': (srgb('#1d3d25'), srgb('#4f8136'), srgb('#a4bc48')),
    'fir': (srgb('#17382a'), srgb('#3f7440'), srgb('#8fb04e')),
    'fern': (srgb('#2c5a22'), srgb('#6fa334'), srgb('#bcd355')),
    'broad': (srgb('#2b5a26'), srgb('#6ea23a'), srgb('#b9cf52')),
    'gold': (srgb('#6b7a1e'), srgb('#b7ae2e'), srgb('#f0cf55')),
    'moss': (srgb('#4a6a16'), srgb('#93ad28'), srgb('#d6dc5a')),
}


def blend(three, t):
    a, b, c = three
    return mix(a, b, t * 2) if t < 0.5 else mix(b, c, t * 2 - 1)


def spine(length, bend, n=40, sway=0.0):
    """A stem from (0.5, 0.02) up the picture, bending to one side."""
    t = np.linspace(0, 1, n)
    x = 0.5 + bend * t**2 + sway * np.sin(t * 5)
    y = 0.02 + length * t
    return np.stack([x, y, 0.02 * np.sin(t * np.pi)], -1)


def along(path, t):
    i = np.clip(t * (len(path) - 1), 0, len(path) - 1.001)
    k = int(i)
    p = path[k] + (path[k + 1] - path[k]) * (i - k)
    d = path[k + 1] - path[k]
    return p, np.arctan2(d[1], d[0])


def spray(s, kind, height, reach, pairs, fingers, bend, seed, lobe=(0.12, 0.05), angle=0.95, bark='#5a3d26'):
    """A flat bough: a twig with side twigs, each a row of fat pointed lobes that lighten to the tip."""
    r = s.random
    greens = GREEN[kind]
    path = spine(height, bend, sway=0.012)
    s.tube(path, np.linspace(0.013, 0.004, len(path)), srgb(bark), 6)
    for k in range(pairs):
        t = 0.05 + 0.93 * (k / (pairs - 1)) ** 0.95
        for side in (-1, 1):
            tt = min(1, t + (0.012 if side > 0 else 0))
            p, d = along(path, tt)
            # Longest a third of the way up; a point at the end.
            size = reach * (0.32 + 0.68 * np.sin(np.pi * min(1, (tt * 0.9 + 0.14)) ** 0.8)) * (1 - tt**5 * 0.6) * (0.86 + 0.28 * r.random())
            turn = d - side * (angle * (1 - 0.45 * tt) + (r.random() - 0.5) * 0.16)
            curl = side * (0.25 + 0.25 * r.random())
            u = np.linspace(0, 1, 12)
            heading = turn + curl * u
            step = size / 11
            twig = np.stack([p[0] + np.cumsum(np.cos(heading)) * step, p[1] + np.cumsum(np.sin(heading)) * step, 0.03 + 0.05 * np.sin(u * 2) - 0.05 * u * u + (k % 3) * 0.012], -1)
            s.tube(twig, np.linspace(0.006, 0.002, 12), mix(srgb(bark), greens[0], 0.5), 5)
            for j in range(fingers):
                f = 0.06 + 0.94 * j / (fingers - 1)
                q, e = along(twig, f)
                for hand in (-1, 1):
                    long = lobe[0] * (1 - 0.55 * f) * (0.7 + 0.5 * size / reach) * (0.85 + 0.3 * r.random())
                    light = np.clip(0.12 + 0.62 * f + 0.16 * tt + (r.random() - 0.5) * 0.22, 0, 1)
                    s.leaf(q + [0, 0, 0.012 * r.random()], e + hand * (0.72 - 0.3 * f) + (r.random() - 0.5) * 0.2, long, lobe[1] * (1 - 0.3 * f), blend(greens, light * 0.72), blend(greens, min(1, light + 0.18)), lift=0.1, droop=0.05, fold=0.35)
            # The end lobe.
            q, e = along(twig, 1)
            s.leaf(q, e, lobe[0] * 0.75, lobe[1], blend(greens, 0.7), blend(greens, 0.98), lift=0.1)


def serrated(s, path, width, greens, light, teeth):
    """One long leaf along `path` with a toothed edge, paler down its middle and at its tip."""
    t = np.linspace(0, 1, teeth * 2 + 1)
    rows, tones = [], []
    for i, u in enumerate(t):
        p, d = along(path, u)
        half = width * 0.5 * np.sin(np.pi * min(1, 0.1 + 0.9 * u) ** 0.7) ** 0.8 * (1.0 if i % 2 else 0.6)
        if i == len(t) - 1:
            half = 0
        # The teeth lean toward the tip.
        lean = width * 0.22 * (i % 2)
        rows.append([p + [-np.sin(d) * half * k + np.cos(d) * lean * abs(k), np.cos(d) * half * k + np.sin(d) * lean * abs(k), -abs(k) * width * 0.16] for k in (-1, -0.5, 0, 0.5, 1)])
        tones.append([blend(greens, np.clip(light + 0.3 * u + (0.1 if k == 0 else 0.0) + 0.12 * abs(k), 0, 1)) for k in (-1, -0.5, 0, 0.5, 1)])
    s.grid(np.array(rows), np.array(tones))


def fern(s):
    """A sword fern's frond, twice as long as it is drawn wide."""
    r = s.random
    path = spine(1.9, 0.06, n=80)
    s.tube(path, np.linspace(0.017, 0.004, len(path)), srgb('#7f7a30'), 6)
    pairs = 23
    for k in range(pairs):
        t = 0.07 + 0.92 * (k / (pairs - 1)) ** 0.96
        for side in (-1, 1):
            p, d = along(path, t)
            size = 0.44 * np.sin(np.pi * (0.2 + 0.8 * t) ** 0.78) ** 0.75 * (0.93 + 0.14 * r.random()) + 0.02
            turn = d - side * (1.3 - 0.5 * t + (r.random() - 0.5) * 0.1)
            u = np.linspace(0, 1, 12)
            heading = turn + side * 0.45 * u
            line = np.stack([p[0] + np.cumsum(np.cos(heading)) * size / 11, p[1] + np.cumsum(np.sin(heading)) * size / 11, 0.03 + 0.05 * np.sin(2 * u) + 0.004 * k], -1)
            serrated(s, line, 0.088 * (0.5 + 0.5 * size / 0.44), GREEN['fern'], 0.24 + 0.22 * t + 0.16 * r.random(), 8)


def broad(s, kind, leaves, size, lobed=False):
    """A sprig of broad leaves on a branching stem."""
    r = s.random
    greens = GREEN[kind]
    path = spine(0.62, 0.03)
    s.tube(path, np.linspace(0.012, 0.004, len(path)), srgb('#5b4526'), 6)
    order = []
    for k in range(leaves):
        t = 0.25 + 0.75 * k / (leaves - 1)
        side = -1 if k % 2 else 1
        p, d = along(path, t)
        turn = d - side * (1.25 * (1 - t) + 0.25 + 0.3 * r.random()) if k < leaves - 1 else d
        stem = 0.05 + 0.16 * (1 - t) + 0.05 * r.random()
        q = p + [np.cos(turn) * stem, np.sin(turn) * stem, 0.02 + 0.015 * k]
        s.tube(np.linspace(p, q, 5), 0.0045, srgb('#7a7a34'), 5)
        order.append((q, turn + (r.random() - 0.5) * 0.5, size * (1.05 - 0.3 * t) * (0.85 + 0.3 * r.random()), 0.35 + 0.6 * r.random()))
    # Leaves behind, in the shade, so the sprig is full in the middle.
    for k in range(leaves):
        t = 0.3 + 0.65 * r.random()
        p, d = along(path, t)
        order.insert(0, (p + [0, 0, -0.03], d + (r.random() - 0.5) * 3.2, size * (0.8 + 0.3 * r.random()), 0.08 + 0.3 * r.random()))
    for q, turn, long, light in order:
        if lobed:
            # A maple's leaf: five pointed fingers from one place.
            for finger in range(-3, 4):
                f = abs(finger) / 3
                s.leaf(q + [0, 0, 0.012 * (1 - f)], turn + finger * 0.5, long * (1 - 0.42 * f), long * 0.36, blend(greens, light * 0.75), blend(greens, min(1, light + 0.12)), fold=0.2, shape=0.62)
        else:
            s.leaf(q, turn, long, long * 0.56, blend(greens, light * 0.75), blend(greens, min(1, light + 0.1)), fold=0.3, shape=0.72, steps=10)


def grass(s):
    r = s.random
    for k in range(46):
        x = 0.5 + (r.random() - 0.5) * 0.5
        lean = (x - 0.5) * 1.1 + (r.random() - 0.5) * 0.35
        tall = 0.45 + 0.5 * r.random() * (1 - abs(x - 0.5))
        t = np.linspace(0, 1, 10)
        half = 0.016 * (1 - t**1.6) + 0.0012
        cx = x + lean * tall * t**1.8 * 0.6
        cy = 0.01 + tall * t * (1 - 0.12 * abs(lean) * t)
        z = 0.05 * r.random() + 0.04 * t
        points = np.stack([np.stack([cx + side * half, cy, z + abs(side) * 0.006], -1) for side in (-1, 0, 1)], 1)
        light = 0.25 + 0.6 * r.random()
        c = np.stack([blend(GREEN['moss'] if k % 3 == 0 else GREEN['fern'], np.clip(light * (0.25 + 0.95 * f), 0, 1)) for f in t])
        s.grid(points, np.repeat(c[:, None], 3, 1))


def umbel(s):
    """Cow parsnip: a tall stem and a flat head of white flower clusters."""
    r = s.random
    path = spine(1.32, 0.02)
    path[:, 0] -= 0.0
    s.tube(path, np.linspace(0.016, 0.009, len(path)), srgb('#7c9a3c'), 6)
    top = path[-1]
    for k in range(17):
        a = (k / 16 - 0.5) * 2.5
        long = 0.42 * (0.8 + 0.25 * np.cos(a)) * (0.85 + 0.2 * r.random())
        end = top + [np.sin(a) * long, np.cos(a) * long * 0.9, 0.05 * r.random()]
        s.tube(np.linspace(top, end, 6), 0.004, srgb('#9ab34a'), 4)
        for _ in range(26):
            o = r.normal(0, 0.032, 2)
            s.ball(end + [o[0], o[1] * 0.7, 0.02 * r.random()], 0.013 + 0.008 * r.random(), mix(srgb('#fffbe8'), srgb('#e6e6b8'), r.random() * 0.7), rows=4, cols=6)
    for k, t in enumerate((0.25, 0.45, 0.62)):
        p, d = along(path, t)
        side = -1 if k % 2 else 1
        for finger in range(-2, 3):
            s.leaf(p, d - side * 1.0 + finger * 0.42, 0.34 - 0.05 * abs(finger), 0.12, GREEN['broad'][1] * 0.8, GREEN['broad'][2], fold=0.25)


def beard(s, spread):
    """Old man's beard: pale lichen hanging in loose strands, longest in the middle, with air between. Hangs from the top."""
    r = s.random
    for k in range(21):
        x = 0.5 + (k / 20 - 0.5) * spread * 2 + r.normal(0, 0.02)
        long = 3.8 * (0.25 + 0.75 * r.random()) * (1 - 0.75 * abs(k / 20 - 0.5) * 2 * r.random())
        t = np.linspace(0, 1, 26)
        wave = np.cumsum(r.normal(0, 0.02, 26))
        px = np.clip(x + (0.5 - x) * t * 0.35 + wave * 0.6, 0.06, 0.94)
        path = np.stack([px, 3.97 - long * t, 0.1 * r.random() + 0.0 * t], -1)
        tone = mix(srgb('#8fa07a'), srgb('#dfe6c4'), r.random())
        s.tube(path, 0.021 * (1 - 0.55 * t), tone, 5)
        for j in range(int(7 * long)):
            p, _ = along(path, r.random())
            a = -np.pi / 2 + r.normal(0, 0.75)
            s.leaf(p, a, 0.15, 0.026, tone * 0.85, tone * 1.1, fold=0.1)


def fringe(s):
    """Moss that spills over an edge: solid along the top, feathery tongues of all lengths below. Joins up with itself."""
    r = s.random
    greens = GREEN['moss']
    # In units of the strip's height; it is six long.
    def tongue(x, long, z, light):
        path = np.stack([x + 0.05 * np.sin(np.linspace(0, 3, 14) + x * 9), 1.0 - long * np.linspace(0, 1, 14), z + 0.03 * np.sin(np.linspace(0, 3, 14))], -1)
        for j in range(int(5 + long * 15)):
            t = (j + 0.5) / int(5 + long * 15)
            p, _ = along(path, t)
            for side in (-1, 1):
                tone = np.clip(light + 0.42 * t + (r.random() - 0.5) * 0.2, 0, 1)
                size = (0.15 - 0.075 * t) * (0.85 + 0.35 * r.random())
                s.leaf(p + [0, 0, 0.02 * r.random()], -np.pi / 2 + side * (0.85 - 0.45 * t) + (r.random() - 0.5) * 0.35, size, size * 0.48, blend(greens, tone * 0.7), blend(greens, min(1, tone + 0.2)), fold=0.35)
    pieces = []
    for layer, (count, low, high, light) in enumerate(((40, 0.45, 0.95, 0.02), (46, 0.3, 0.72, 0.2), (52, 0.15, 0.46, 0.42))):
        for k in range(count):
            x = (k + r.random() * 0.8) / count * 6
            wave = 0.5 + 0.5 * np.sin(x * 2 * np.pi / 6 * 3 + layer) * np.sin(x * 2 * np.pi / 6 * 5 + 1)
            pieces.append((x, low + (high - low) * (0.35 * r.random() + 0.65 * wave), layer * 0.06, light))
    for x, long, z, light in pieces:
        state = r.bit_generator.state
        for shift in (-6, 0, 6):
            if -0.4 < x + shift < 6.4:
                r.bit_generator.state = state
                tongue(x + shift, long, z, light)


def berry(s):
    """Huckleberry: a twiggy bush with small bright leaves and red berries."""
    r = s.random
    greens = GREEN['broad']
    def branch(p, turn, long, depth):
        u = np.linspace(0, 1, 9)
        heading = turn + (r.random() - 0.5) * 0.7 * u
        path = np.stack([p[0] + np.cumsum(np.cos(heading)) * long / 9, p[1] + np.cumsum(np.sin(heading)) * long / 9, p[2] + 0.02 * u], -1)
        s.tube(path, np.linspace(0.006 * depth + 0.002, 0.002, 9), srgb('#6a4a2a'), 5)
        if depth > 0:
            for k in range(3):
                q, d = along(path, 0.35 + 0.3 * k)
                branch(q, d + (0.7 if k % 2 else -0.7) + (r.random() - 0.5) * 0.3, long * 0.62, depth - 1)
        for k in range(7):
            q, d = along(path, 0.15 + 0.85 * k / 6)
            light = 0.35 + 0.6 * r.random()
            s.leaf(q, d + (0.9 if k % 2 else -0.9), 0.066, 0.04, blend(greens, light * 0.8), blend(greens, light), fold=0.25)
            if r.random() < 0.07:
                s.ball(q + [0, -0.022, 0.03], 0.019, srgb('#d8263a'), rows=6, cols=8)
    for k in range(5):
        a = np.pi / 2 + (k - 2) * 0.36
        branch(np.array([0.5 + (k - 2) * 0.02, 0.02, 0.01 * k]), a, 0.42, 2)


def small(s, kind):
    r = s.random
    if kind == 'clover':
        # Wood sorrel: three hearts on each stem, seen from a little above.
        for k in range(15):
            a, d = k * 2.4, 0.36 * np.sqrt((k + 0.5) / 15)
            c = np.array([0.5 + np.cos(a) * d, 0.5 + np.sin(a) * d, 0.02 * (15 - k) / 3])
            light = 0.4 + 0.5 * r.random()
            for f in range(3):
                t = f * 2.094 + a
                for half in (-0.36, 0.36):
                    s.leaf(c, t + half, 0.115, 0.085, blend(GREEN['fern'], light * 0.7), blend(GREEN['fern'], light + 0.1), fold=0.2, shape=1.3)
    elif kind == 'moss':
        # One cushion sprig, seen from above: feathery arms all round.
        for ring, (count, long, light) in enumerate(((13, 0.46, 0.15), (10, 0.35, 0.45), (7, 0.22, 0.8))):
            for k in range(count):
                a = (k + r.random() * 0.5) / count * 2 * np.pi
                for j in range(9):
                    f = j / 8
                    p = np.array([0.5 + np.cos(a) * long * f, 0.5 + np.sin(a) * long * f, 0.05 * ring + 0.05 * np.sin(f * 2)])
                    for side in (-1, 1):
                        tone = np.clip(light + 0.3 * f + (r.random() - 0.5) * 0.15, 0, 1)
                        s.leaf(p, a + side * 0.75, 0.085 * (1 - 0.4 * f), 0.04, blend(GREEN['moss'], tone * 0.8), blend(GREEN['moss'], tone), fold=0.3)
    elif kind in ('daisy', 'bell'):
        petal = srgb('#fdf6e4') if kind == 'daisy' else srgb('#8f7be0')
        heart = srgb('#f2b92e') if kind == 'daisy' else srgb('#ffe9a8')
        for k in range(5):
            x, y = 0.2 + 0.6 * r.random(), 0.5 + 0.34 * r.random()
            s.tube(np.linspace([0.5 + (x - 0.5) * 0.3, 0.02, 0], [x, y, 0.02], 8), 0.008, srgb('#6d9238'), 5)
            count = 9 if kind == 'daisy' else 5
            for f in range(count):
                a = f / count * 2 * np.pi + k
                s.leaf([x, y, 0.04 + 0.01 * k], a, 0.12, 0.062 if kind == 'daisy' else 0.1, petal * 0.85, petal, fold=0.1, shape=1.2)
            s.ball([x, y, 0.06 + 0.01 * k], 0.034, heart, squash=0.6)
        for k in range(8):
            s.leaf([0.5, 0.03, 0], np.pi / 2 + (k - 3.5) * 0.36, 0.3, 0.07, GREEN['fern'][0], GREEN['fern'][1], fold=0.2)
    elif kind == 'fiddle':
        # Young fern heads, still curled.
        for k in range(3):
            x = 0.3 + 0.2 * k
            tall = 0.5 + 0.12 * ((k * 2) % 3)
            hand = -1 if k == 1 else 1
            t = np.linspace(0, 1, 14)
            stem = np.stack([x + 0 * t, 0.02 + tall * t, 0.02 * k + 0 * t], -1)
            u = np.linspace(0, 1, 40)
            turn = u * 4.4 * np.pi / 2
            rad = 0.13 * (1 - 0.8 * u)
            curl = np.stack([x + hand * (0.13 - np.cos(turn) * rad), 0.02 + tall + np.sin(turn) * rad, 0.02 * k + 0.02 * u], -1)
            s.tube(np.concatenate([stem, curl[1:]]), np.concatenate([np.full(14, 0.02), np.linspace(0.02, 0.014, 39)]), np.linspace(GREEN['fern'][1], GREEN['fern'][2], 53), 7)
            for j in range(26):
                q, e = along(curl, j / 25)
                s.leaf(q, e - hand * 1.5, 0.045, 0.026, GREEN['fern'][1], GREEN['fern'][2])
    else:
        # One fallen maple leaf, gold, for the air.
        for finger in range(-3, 4):
            f = abs(finger) / 3
            s.leaf([0.5, 0.34, 0.01 * (1 - f)], np.pi / 2 + finger * 0.52, 0.56 * (1 - 0.4 * f), 0.22, GREEN['gold'][1], GREEN['gold'][2], fold=0.2, shape=0.62)
        s.tube(np.linspace([0.5, 0.06, 0], [0.5, 0.36, 0], 6), 0.012, srgb('#8a6a24'), 5)


def build(name):
    s = Shapes(seed=sum(map(ord, name)) * 7)
    if name == 'cedarA':
        spray(s, 'cedar', 1.86, 0.46, 13, 8, 0.05, 1, lobe=(0.15, 0.042), angle=1.05)
    elif name == 'cedarB':
        spray(s, 'cedar', 1.84, 0.47, 11, 8, -0.07, 2, lobe=(0.17, 0.045), angle=1.2)
    elif name == 'fir':
        spray(s, 'fir', 1.88, 0.42, 26, 12, 0.02, 3, lobe=(0.085, 0.026), angle=1.12)
    elif name == 'fern':
        fern(s)
    elif name == 'leafA':
        broad(s, 'broad', 15, 0.29)
    elif name == 'leafB':
        broad(s, 'gold', 13, 0.25, lobed=True)
    elif name == 'grass':
        grass(s)
    elif name == 'umbel':
        umbel(s)
    elif name in ('beardA', 'beardB'):
        beard(s, 0.36 if name == 'beardA' else 0.24)
    elif name == 'fringe':
        fringe(s)
    elif name == 'berry':
        berry(s)
    else:
        small(s, name)
    return s


def bleed(picture):
    """Carries colour out past the edges of the leaves, so no dark line shows round them from afar."""
    levels = [picture * np.concatenate([np.repeat(picture[..., 3:], 3, 2), np.ones_like(picture[..., 3:])], 2)]
    while min(levels[-1].shape[:2]) > 1:
        a = levels[-1]
        h, w = a.shape[0] // 2, a.shape[1] // 2
        levels.append(a[: h * 2, : w * 2].reshape(h, 2, w, 2, 4).mean((1, 3)))
    under = levels[-1]
    for a in reversed(levels[:-1]):
        up = np.repeat(np.repeat(under, 2, 0), 2, 1)
        up = np.pad(up, ((0, a.shape[0] - up.shape[0]), (0, a.shape[1] - up.shape[1]), (0, 0)), mode='edge')
        under = a + up * (1 - a[..., 3:])
        under[..., 3] = np.maximum(under[..., 3], 1e-6)
        under = under / under[..., 3:]
    out = picture.copy()
    keep = np.clip(picture[..., 3:] * 1.0, 0, 1)
    out[..., :3] = picture[..., :3] * keep + under[..., :3] * (1 - keep)
    return out


def paint(name):
    x, y, w, h = CELLS[name]
    shapes = build(name)
    wide, high = (6, 1) if name == 'fringe' else (1, h / w)
    pictures = draw(shapes, wide, high, w, ('color', 'shade'), samples=64, light=(-0.35, 0.75, 0.8), sun=0.35)
    color = pictures['color']
    alpha = color[..., 3:]
    rgb = color[..., :3] / np.maximum(alpha, 1e-4)
    shade = pictures['shade'][..., :3].mean(2, keepdims=True) / np.maximum(pictures['shade'][..., 3:], 1e-4)
    # The deep places are darkened as a painter would, and a little bluer.
    shade = np.clip(shade, 0, 1.15)
    rgb = rgb * mix(np.array([0.42, 0.5, 0.6]), np.array([1.06, 1.05, 0.98]), np.clip(shade, 0, 1) ** 1.25)
    return np.concatenate([rgb, alpha], 2)


if __name__ == '__main__':
    out = sys.argv[1]
    names = sys.argv[2].split(',') if len(sys.argv) > 2 else list(CELLS)
    try:
        sheet = np.asarray(Image.open(out).convert('RGBA')).astype(float) / 255
        sheet = sheet.copy()
    except FileNotFoundError:
        sheet = np.zeros((SIZE, SIZE, 4))
    for name in names:
        x, y, w, h = CELLS[name]
        picture = bleed(paint(name))
        # Two clear pixels round each cell, so neighbours never leak in. The fringe joins up sideways and at the top.
        if name != 'fringe':
            picture[:, :2, 3] = picture[:, -2:, 3] = 0
            picture[:2, :, 3] = 0
        picture[-2:, :, 3] = 0
        picture[..., :3] = to_srgb(picture[..., :3])
        sheet[y : y + h, x : x + w] = np.clip(picture, 0, 1)
        print('drawn', name)
    Image.fromarray((sheet * 255 + 0.5).astype(np.uint8)).save(out)
