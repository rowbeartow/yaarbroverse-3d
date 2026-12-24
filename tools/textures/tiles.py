"""Draws the grove's surface pictures, each one joining up with itself on all
sides: ropy cedar bark, a carpet of moss, a wall of roots and earth, chiselled
rock and the forest floor. Original work, made for this game.

    python tools/textures/tiles.py <folder> [name,name,...] [size]

Each gives <folder>/<name>/<name>_diff_1k.jpg (colour) and <name>_nor_gl_1k.jpg
(bumps), the names scripts/build-assets.mjs looks for in assets/textures/.
"""

import os
import sys

import numpy as np
from PIL import Image

from kit import Shapes, draw, mix, srgb, tiled, to_srgb

TAU = 2 * np.pi


def value_noise(size, cells, seed, layers=4):
    """Smooth noise from 0 to 1 that joins up with itself: (size, size)."""
    r = np.random.default_rng(seed)
    out, weight, share = np.zeros((size, size)), 0, 1.0
    for _ in range(layers):
        grid = r.random((cells, cells))
        at = np.arange(size) / size * cells
        i = at.astype(int)
        f = at - i
        f = f * f * (3 - 2 * f)
        a, b = grid[i % cells], grid[(i + 1) % cells]
        rows = a * (1 - f[:, None]) + b * f[:, None]
        out += share * (rows[:, i % cells] * (1 - f) + rows[:, (i + 1) % cells] * f)
        weight += share
        share /= 2
        cells *= 2
    return out / weight


def blur(a, n):
    """A soft blur that wraps round the edges."""
    f = np.fft.fftfreq(a.shape[0])[:, None] ** 2 + np.fft.fftfreq(a.shape[1])[None, :] ** 2
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * n) ** 2 * f)).real


def slopes(height, strength):
    """Bumps from a height picture: which way each place faces."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(dx)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def together(a, b):
    """Two sets of bumps laid one over the other."""
    n = np.stack([a[..., 0] + b[..., 0], a[..., 1] + b[..., 1], a[..., 2] * b[..., 2]], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def shaded(color, shade, deep=(0.34, 0.38, 0.46), bright=(1.06, 1.05, 1.0), curve=1.2):
    """Darkens the hollows as a painter would."""
    return color * mix(np.array(deep), np.array(bright), np.clip(shade, 0, 1)[..., None] ** curve)


def from_shapes(shapes, span, size, margin, samples=48, sun=0.2):
    pictures = draw(tiled(shapes, span, span, margin), span, span, size, ('color', 'shade', 'normal'), samples=samples, light=(-0.4, 0.8, 0.9), sun=sun)
    return pictures['color'][..., :3], pictures['shade'][..., :3].mean(2), pictures['normal'][..., :3] * 2 - 1


# ---------- Bark: thick ropes of it, twisting up the trunk ----------


def bark(size):
    s = Shapes(5)
    r = s.random
    span = 2.0
    s.grid(np.stack(np.meshgrid(np.linspace(-0.5, 2.5, 4), np.linspace(-0.5, 2.5, 4)), -1).repeat(1, 2)[..., [0, 1, 1]] * [1, 1, 0] + [0, 0, -0.1], srgb('#2c1a10'))
    y = np.linspace(-0.25, 2.25, 120)
    for layer, count, thick, low in ((0, 15, 0.095, -0.08), (1, 11, 0.075, 0.0), (2, 7, 0.05, 0.07)):
        for k in range(count):
            a, b, p, q = 0.05 + 0.05 * r.random(), 0.03 * r.random(), r.random() * TAU, r.random() * TAU
            x = (k + 0.5 * r.random()) / count * span + a * np.sin(y * np.pi + p) + b * np.sin(y * np.pi * 3 + q)
            z = low + 0.035 * np.sin(y * np.pi * 2 + q + k)
            grooves, lean, start = r.integers(4, 7), r.integers(-2, 3), r.random() * TAU

            def wobble(u, turn, grooves=grooves, lean=lean, start=start):
                cut = np.abs(np.sin((turn * grooves + lean * u * 2.5 * np.pi + start) / 2))
                return (0.78 + 0.3 * cut**0.6) * (1 + 0.07 * np.sin(u * 2.5 * np.pi * 6 + turn * 2 + start))

            tone = mix(srgb('#69452e'), srgb('#b08058'), r.random() * 0.8 + 0.1 * layer)
            wide = thick * (0.75 + 0.5 * r.random()) * (1 + 0.22 * np.sin(y * np.pi * 2 + p))
            s.tube(np.stack([x, y, z], -1), wide, tone, sides=36, flat=0.72, wobble=wobble)
    color, shade, normal = from_shapes(s, span, size, 0.35)
    # Long fibres, drawn out up the trunk.
    fibre = value_noise(size, 64, 3, 3)
    fibre = blur_along(fibre, 14)
    fibre = (fibre - fibre.mean()) / fibre.std()
    color = color * (1 + 0.13 * fibre[..., None])
    normal = together(normal, slopes(fibre, 0.35))
    out = shaded(color, shade, deep=(0.15, 0.14, 0.2), curve=1.5)
    # Pale blue-green lichen in patches, on what stands proud.
    patch = step(0.56, 0.74, value_noise(size, 6, 8, 6)) * step(0.45, 0.75, shade)
    out = mix(out, srgb('#93a596') * (0.75 + 0.35 * shade[..., None]), patch[..., None] * 0.36)
    return out, normal


def blur_along(a, n):
    f = np.fft.fftfreq(a.shape[0])[:, None] ** 2
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * n) ** 2 * f)).real


# ---------- Moss: cushions of feathery sprigs ----------


def moss(size):
    s = Shapes(11)
    r = s.random
    span = 2.4
    deep, middle, tip = srgb('#3f6418'), srgb('#7fa529'), srgb('#cfdb58')
    s.grid(np.stack(np.meshgrid(np.linspace(-0.5, 2.9, 4), np.linspace(-0.5, 2.9, 4)), -1)[..., [0, 1, 1]] * [1, 1, 0] + [0, 0, -0.02], deep * 0.5)
    places = []
    for wanted, count in ((0.2, 26), (0.14, 60), (0.085, 190)):
        for _ in range(count):
            for _ in range(20):
                p = r.random(2) * span
                if all(np.hypot(*((p - q[:2] + span / 2) % span - span / 2)) > (wanted + q[2]) * 0.62 for q in places):
                    places.append((p[0], p[1], wanted * (0.85 + 0.3 * r.random()), r.random()))
                    break
    for x, y, wide, hue in places:
        high = wide * 0.5
        s.ball([x, y, 0], wide * 0.92, mix(deep, middle, 0.25), squash=0.42, rows=7, cols=12)
        count = int(700 * wide * wide * 12)
        for k in range(count):
            f = np.sqrt((k + 0.5) / count)
            a = k * 2.39996 + hue
            d = wide * f
            z = high * np.sqrt(max(0, 1 - f * f * 0.96))
            light = np.clip(0.88 - 0.7 * f**1.7 + (r.random() - 0.5) * 0.42 + (hue - 0.5) * 0.5, 0, 1)
            tone = mix(deep, middle, light * 2) if light < 0.5 else mix(middle, tip, light * 2 - 1)
            s.leaf([x + np.cos(a) * d * 0.9, y + np.sin(a) * d * 0.9, z], a + (r.random() - 0.5) * 2.6, 0.06 * (0.8 + 0.5 * r.random()), 0.032, tone * 0.72, tone, lift=0.3 - 0.35 * f, droop=0.1, fold=0.4, steps=5)
    color, shade, normal = from_shapes(s, span, size, 0.3, sun=0.3)
    normal = normal * [0.75, 0.75, 1]
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    return shaded(color, shade, deep=(0.4, 0.46, 0.42), curve=1.0), normal


# ---------- Roots and earth, under a bank ----------


def lumpy_stone(s, at, wide, tone):
    s.ball(at, wide, tone, squash=0.55 + 0.2 * s.random.random(), rows=12, cols=18, lumps=0.1)


def roots(size):
    s = Shapes(23)
    r = s.random
    span = 4.0
    n = 260
    earth = value_noise(n, 7, 2, 5)
    grid = np.stack(np.meshgrid(np.linspace(0, span, n), np.linspace(0, span, n)), -1)
    ground = np.concatenate([grid, (earth[..., None] - 0.5) * 0.5 - 0.1], -1)
    tone = mix(srgb('#3a2416'), srgb('#6a4528'), earth[..., None])
    s.grid(ground, tone)
    for _ in range(70):
        p = r.random(2) * span
        lumpy_stone(s, [p[0], p[1], -0.05], 0.05 + 0.12 * r.random() ** 2, mix(srgb('#4f4640'), srgb('#857a6c'), r.random()))
    for _ in range(7):
        p = r.random(2) * span
        lumpy_stone(s, [p[0], p[1], -0.08], 0.24 + 0.14 * r.random(), mix(srgb('#62605e'), srgb('#8e8778'), r.random()))
    for layer, count, thick in ((0, 26, 0.04), (1, 13, 0.085), (2, 6, 0.13)):
        for k in range(count):
            long = span * (0.55 + 0.5 * r.random())
            t = np.linspace(0, 1, 60)
            heading = -np.pi / 2 + (r.random() - 0.5) * 1.6 + np.cumsum(r.normal(0, 0.09, 60)) + 0.5 * np.sin(t * 6 + r.random() * 6)
            x = r.random() * span + np.cumsum(np.cos(heading)) * long / 60
            y = r.random() * span + np.cumsum(np.sin(heading)) * long / 60
            z = -0.02 + 0.07 * layer + 0.05 * np.sin(t * 9 + r.random() * 6) - 0.5 * step(0.2, 0, t)
            start = r.random() * TAU

            def wobble(u, turn, start=start):
                return 0.84 + 0.24 * np.abs(np.sin(turn * 2.5 + u * 9 + start)) ** 0.6

            s.tube(np.stack([x, y, z], -1), thick * (1 - 0.72 * t) * (0.8 + 0.4 * r.random()) * (0.35 + 0.65 * step(0, 0.2, t)), mix(srgb('#6d4729'), srgb('#ad7c50'), r.random()), sides=20, flat=0.9, wobble=wobble)
    greens = (srgb('#345c1c'), srgb('#6d9a2c'), srgb('#b7cc4c'))
    for _ in range(46):
        p = r.random(2) * span
        a0 = r.random() * TAU
        light = r.random()
        for f in range(5):
            s.leaf([p[0], p[1], 0.2], a0 + f * TAU / 5, 0.1 + 0.06 * r.random(), 0.065, mix(greens[0], greens[1], light), mix(greens[1], greens[2], light), lift=0.2)
    color, shade, normal = from_shapes(s, span, size, 1.2)
    return shaded(color, shade, deep=(0.18, 0.17, 0.22), curve=1.25), normal


# ---------- Rock: a crag of worn blocks, split along level beds ----------


def block(s, at, size, turn, lean, tone):
    """One block of stone with rounded corners, a little askew."""
    r = s.random
    rows, cols = 26, 40
    v = np.linspace(0, np.pi, rows)[:, None]
    u = np.linspace(0, TAU, cols + 1)[None, :]

    def square(x, sharp=0.17):
        return np.sign(x) * np.abs(x) ** sharp

    x = square(np.sin(v)) * square(np.cos(u))
    y = square(np.sin(v)) * square(np.sin(u))
    z = square(np.cos(v)) * np.ones_like(u)
    # Each corner pulled its own way, so no two blocks match.
    pull = r.normal(0, 0.2, (3, 3))
    bend = r.normal(0, 0.1, 3)
    p = np.stack([x + pull[0, 1] * y + pull[0, 2] * z + bend[0] * y * z, y + pull[1, 0] * x + pull[1, 2] * z + bend[1] * x * z, z + pull[2, 0] * x + pull[2, 1] * y + bend[2] * x * y], -1) * np.asarray(size)
    c, d = np.cos(turn), np.sin(turn)
    p = np.stack([p[..., 0] * c - p[..., 1] * d, p[..., 0] * d + p[..., 1] * c, p[..., 2] + p[..., 0] * lean[0] + p[..., 1] * lean[1]], -1)
    s.grid(p + np.asarray(at), tone)


def rock(size):
    s = Shapes(41)
    r = s.random
    span = 4.0
    s.grid(np.stack(np.meshgrid(np.linspace(-1, 5, 4), np.linspace(-1, 5, 4)), -1)[..., [0, 1, 1]] * [1, 1, 0] + [0, 0, -0.55], srgb('#33383f'))
    # Tall split slabs, as a cliff breaks: the big ones deep, slivers and broken ends in front.
    for low, count, wide, tall in ((-0.42, 30, 0.6, 1.5), (-0.24, 22, 0.46, 1.25), (-0.06, 16, 0.34, 0.95), (0.08, 12, 0.24, 0.6), (0.12, 9, 0.4, 0.22)):
        for _ in range(count):
            p = r.random(2) * span
            w = wide * (0.65 + 0.7 * r.random())
            tone = mix(mix(srgb('#66717d'), srgb('#a39c8c'), r.random()), srgb('#7d8b78'), 0.35 * r.random())
            block(s, [p[0], p[1], low], [w, tall * (0.6 + 0.6 * r.random()), 0.26 * (0.8 + 0.5 * r.random())], r.normal(0, 0.09), r.normal(0, 0.24, 2) * [0.5, 1.3], tone)
    color, shade, normal = from_shapes(s, span, size, 1.4, sun=0.25)
    fine = value_noise(size, 20, 5, 5)
    layers = blur_across(value_noise(size, 40, 6, 3), 26)
    layers = (layers - layers.mean()) / layers.std()
    pits = step(0.35, 0.6, fine)
    color = color * (0.8 + 0.3 * pits[..., None]) * (1 + 0.055 * layers[..., None])
    normal = together(normal, slopes(fine * 0.9 + layers * 0.03, 1.6))
    out = shaded(color, shade, deep=(0.13, 0.15, 0.21), curve=1.35)
    # Worn, paler edges where the blocks stand proud.
    worn = np.clip((shade - blur(shade, size / 60)) * 5, 0, 1) * step(0.55, 0.9, shade)
    return mix(out, srgb('#d6cfbd'), worn[..., None] * 0.35), normal


def blur_across(a, n):
    f = np.fft.fftfreq(a.shape[1])[None, :] ** 2
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * n) ** 2 * f)).real


# ---------- The forest floor ----------


def floor(size):
    s = Shapes(31)
    r = s.random
    span = 5.0
    n = 260
    lie = value_noise(n, 6, 2, 5)
    grid = np.stack(np.meshgrid(np.linspace(0, span, n), np.linspace(0, span, n)), -1)
    green = step(0.42, 0.62, value_noise(n, 5, 14, 4))[..., None]
    tone = mix(mix(srgb('#4a3220'), srgb('#6e4c2e'), lie[..., None]), mix(srgb('#3c5c1c'), srgb('#6f9128'), lie[..., None]), green)
    s.grid(np.concatenate([grid, (lie[..., None] - 0.5) * 0.35 - 0.1], -1), tone)
    for _ in range(2600):
        p = r.random(2) * span
        a = r.random() * TAU
        long = 0.05 + 0.09 * r.random()
        s.tube(np.stack([p[0] + np.cos(a) * long * np.linspace(-1, 1, 3), p[1] + np.sin(a) * long * np.linspace(-1, 1, 3), [0.06, 0.09, 0.06]], -1), 0.0045, mix(srgb('#7a4a26'), srgb('#c08a4c'), r.random()), 4)
    for _ in range(90):
        p = r.random(2) * span
        lumpy_stone(s, [p[0], p[1], 0], 0.03 + 0.09 * r.random() ** 2, mix(srgb('#6b6c68'), srgb('#a19a89'), r.random()))
    greens = (srgb('#2f561b'), srgb('#6a962c'), srgb('#b2c84a'))
    for _ in range(520):
        p = r.random(2) * span
        if green[int(p[1] / span * n) % n, int(p[0] / span * n) % n, 0] < r.random():
            continue
        a0, light = r.random() * TAU, r.random()
        many = r.integers(3, 7)
        for f in range(many):
            s.leaf([p[0], p[1], 0.08 + 0.06 * r.random()], a0 + f * TAU / many, 0.09 + 0.09 * r.random(), 0.065, mix(greens[0], greens[1], light), mix(greens[1], greens[2], light), lift=0.25)
    for _ in range(170):
        p = r.random(2) * span
        a0 = r.random() * TAU
        tone = [srgb('#c98f2e'), srgb('#a8642a'), srgb('#d8b443'), srgb('#7c4a26')][r.integers(0, 4)]
        for f in range(-2, 3):
            s.leaf([p[0], p[1], 0.13], a0 + f * 0.55, 0.15 * (1 - 0.13 * abs(f)), 0.055, tone * 0.8, tone, lift=0.15, shape=0.62)
    for _ in range(26):
        p = r.random(2) * span
        a, long = r.random() * TAU, 0.2 + 0.4 * r.random()
        t = np.linspace(-1, 1, 10)
        s.tube(np.stack([p[0] + np.cos(a) * long * t + 0.03 * np.sin(t * 5), p[1] + np.sin(a) * long * t, 0.1 + 0 * t], -1), 0.022 * (1 - 0.3 * np.abs(t)), mix(srgb('#5d4028'), srgb('#8f6a48'), r.random()), 7)
    color, shade, normal = from_shapes(s, span, size, 0.7)
    return shaded(color, shade, deep=(0.3, 0.32, 0.36), curve=1.15), normal


# ---------- Weathered boards ----------


def wood(size):
    """One stretch of old board, its grain running up the picture. Boards are cut from it by the game."""
    r = np.random.default_rng(88)
    y, x = np.mgrid[0:size, 0:size] / size
    # The grain wanders, and goes round a few knots.
    drift = (value_noise(size, 3, 1, 3) - 0.5) * 0.05
    push, knots = np.zeros((size, size)), np.zeros((size, size))
    for _ in range(9):
        cx, cy, wide = r.random(), r.random(), 0.008 + 0.012 * r.random()
        dx, dy = (x - cx + 0.5) % 1 - 0.5, (y - cy + 0.5) % 1 - 0.5
        away = np.sqrt((dx / wide) ** 2 + (dy / (wide * 2.6)) ** 2)
        push += np.sign(dx) * wide * 1.5 * np.exp(-((away / 2.6) ** 2)) * np.minimum(np.abs(dx) / wide, 1)
        knots = np.maximum(knots, np.exp(-((away / 1.0) ** 2)))
    at = x + drift - push

    def lines(count, seed):
        table = np.random.default_rng(seed).random(count)
        u = (at % 1) * count
        i, f = np.floor(u).astype(int), u - np.floor(u)
        f = f * f * (3 - 2 * f)
        return table[i % count] * (1 - f) + table[(i + 1) % count] * f

    grain = 0.5 * lines(46, 2) + 0.32 * lines(120, 3) + 0.18 * lines(300, 4)
    along = blur_along(value_noise(size, 60, 5, 3), size / 14)
    along = (along - along.mean()) / along.std()
    # Cracks: thin dark lines along the grain, each open for part of its length.
    crack = np.zeros((size, size))
    for k in range(16):
        off = np.abs((at - (k + 0.7 * r.random()) / 16 + 0.5) % 1 - 0.5)
        middle, long = r.random(), 0.1 + 0.22 * r.random()
        wide = 0.0012 + 0.0034 * np.clip(1 - np.abs((y - middle + 0.5) % 1 - 0.5) / long, 0, 1)
        crack = np.maximum(crack, step(1.0, 0.35, off / wide) * step(long, long * 0.7, np.abs((y - middle + 0.5) % 1 - 0.5)))
    old = value_noise(size, 5, 12, 4)[..., None]
    color = mix(mix(srgb('#6d5640'), srgb('#c2a47c'), grain[..., None]), mix(srgb('#6f6f6c'), srgb('#bdb6a6'), grain[..., None]), 0.25 + 0.5 * step(0.35, 0.65, old))
    color = color * (1 + 0.07 * along[..., None])
    color = mix(color, srgb('#4a3121'), (knots * 0.8)[..., None])
    color = mix(color, srgb('#22180f'), (crack * 0.85)[..., None])
    return color, slopes(grain * 0.9 - crack * 1.6 - knots * 0.4, 1.9)


# ---------- A lake's bed ----------


def pebbles(size):
    """Pale sand with soft ripples, and pebbles washed into drifts on it. Rounded stones only, laid one by one."""
    r = np.random.default_rng(417)
    y, x = np.mgrid[0:size, 0:size] / size
    drift = value_noise(size, 4, 3, 3)
    bend = value_noise(size, 3, 8, 2)
    # Ripples left by waves, fading in and out. Whole ones to the tile, so it joins up.
    ripple = 0.5 + 0.5 * np.sin(TAU * (9 * y + 2 * x + 1.1 * bend))
    ripple = ripple**1.6 * step(0.65, 0.4, drift)
    grain = r.random((size, size))
    height = 0.010 * ripple + 0.0016 * blur(grain, 1.1) * 3
    color = mix(srgb('#a98f68'), srgb('#e6d3a8'), np.clip(0.25 + 0.55 * ripple + 0.5 * (value_noise(size, 30, 5, 3) - 0.5) + 0.25 * (grain - 0.5), 0, 1)[..., None])
    shade = np.ones((size, size))
    tones = [srgb(c) for c in ('#8d8f92', '#b9ab95', '#6e6a66', '#c9bfae', '#9a7a62', '#7f8a8c', '#d8cdb8', '#9a705a')]
    # Big ones first, so little ones lie against and over them.
    sizes = np.sort(0.006 + 0.030 * r.random(1500) ** 3.2)[::-1]
    for radius in sizes:
        cx, cy = r.random(2)
        if drift[int(cy * size) % size, int(cx * size) % size] < 0.42 + 0.2 * r.random():
            continue
        a, squash = r.random() * TAU, 0.62 + 0.35 * r.random()
        reach = int(radius * size * 1.6) + 2
        rows = (np.arange(-reach, reach + 1) + int(cy * size)) % size
        cols = (np.arange(-reach, reach + 1) + int(cx * size)) % size
        v, u = np.meshgrid(np.arange(-reach, reach + 1) / size, np.arange(-reach, reach + 1) / size, indexing='ij')
        p, q = (u * np.cos(a) + v * np.sin(a)) / radius, (-u * np.sin(a) + v * np.cos(a)) / (radius * squash)
        away = (np.abs(p) ** 2.3 + np.abs(q) ** 2.3) ** (1 / 2.3)
        on = step(1.0, 0.94, away)
        at = np.ix_(rows, cols)
        # The dark it lays on the sand round it.
        shade[at] *= 1 - 0.6 * step(1.45, 0.95, away) * (1 - on)
        dome = 0.55 * radius * np.sqrt(np.clip(1 - away**2.4, 0, 1))
        base = np.median(height[at])
        height[at] = height[at] * (1 - on) + (base + dome) * on
        tone = tones[r.integers(0, len(tones))] * (0.8 + 0.35 * r.random())
        band = 0.92 + 0.12 * np.sin((p * np.cos(1.1) + q * np.sin(1.1)) * (3 + 5 * r.random()) + r.random() * 6)
        color[at] = mix(color[at], np.clip(tone * band[..., None], 0, 1), on[..., None])
        shade[at] = shade[at] * (1 - on) + on * (0.62 + 0.38 * np.sqrt(np.clip(1 - away**2.4, 0, 1)))
    return shaded(color, shade, deep=(0.30, 0.32, 0.36), curve=1.0), slopes(height * size, 0.55)


ALL = {'lake_bed': pebbles, 'lake_wood': wood, 'grove_bark': bark, 'grove_moss': moss, 'grove_roots': roots, 'grove_rock': rock, 'grove_floor': floor}

if __name__ == '__main__':
    folder = sys.argv[1]
    names = sys.argv[2].split(',') if len(sys.argv) > 2 and sys.argv[2] != 'all' else list(ALL)
    size = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
    for name in names:
        color, normal = ALL[name](size)
        os.makedirs(f'{folder}/{name}', exist_ok=True)
        Image.fromarray((to_srgb(color) * 255 + 0.5).astype(np.uint8)).save(f'{folder}/{name}/{name}_diff_1k.jpg', quality=93)
        Image.fromarray((np.clip(normal * 0.5 + 0.5, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{folder}/{name}/{name}_nor_gl_1k.jpg', quality=94)
        print('drawn', name)
