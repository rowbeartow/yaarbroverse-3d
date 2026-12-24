"""Shared by the scripts here: small shapes gathered into one mesh, then drawn
flat-on in Blender (Cycles, no window, no graphics card) as a picture's colour,
soft shade, bumps and see-through edges.

Needs Blender as a Python package:  pip install bpy numpy pillow
"""

import os
import tempfile

import bpy
import numpy as np


class Shapes:
    """Points, faces and point colours, added a piece at a time."""

    def __init__(self, seed=1):
        self.points, self.faces, self.colors = [], [], []
        self.count = 0
        self.random = np.random.default_rng(seed)

    def grid(self, points, colors):
        """A sheet of points shaped (rows, cols, 3), with a colour for each."""
        rows, cols = points.shape[:2]
        at = np.arange(rows * cols).reshape(rows, cols) + self.count
        faces = np.stack([at[:-1, :-1], at[:-1, 1:], at[1:, 1:], at[1:, :-1]], -1).reshape(-1, 4)
        self.points.append(points.reshape(-1, 3))
        self.colors.append(np.broadcast_to(colors, points.shape).reshape(-1, 3))
        self.faces.append(faces)
        self.count += rows * cols

    def merge(self, other, offset=(0, 0, 0)):
        for points in other.points:
            self.points.append(points + np.asarray(offset))
        self.colors += other.colors
        self.faces += [faces + self.count for faces in other.faces]
        self.count += other.count

    def tube(self, path, radius, color, sides=8, flat=1.0, wobble=None):
        """A tube along `path` (n, 3). `flat` squashes it toward the page. `color` is (3,), (n, 3) or (n, sides, 3)."""
        path = np.asarray(path, float)
        n = len(path)
        radius = np.broadcast_to(np.asarray(radius, float), (n,))
        ahead = np.gradient(path, axis=0)
        ahead /= np.linalg.norm(ahead, axis=1, keepdims=True) + 1e-9
        side = np.cross(ahead, [0, 0, 1.0])
        side /= np.linalg.norm(side, axis=1, keepdims=True) + 1e-9
        up = np.cross(side, ahead)
        turn = np.linspace(0, 2 * np.pi, sides + 1)
        r = radius[:, None] * np.ones(sides + 1)
        if wobble is not None:
            r = r * wobble(np.linspace(0, 1, n)[:, None], turn[None, :])
        ring = path[:, None] + side[:, None] * (np.cos(turn)[None, :, None] * r[..., None]) + up[:, None] * (np.sin(turn)[None, :, None] * r[..., None] * flat)
        c = np.asarray(color, float)
        if c.ndim == 2:
            c = c[:, None]
        self.grid(ring, c)

    def leaf(self, base, turn, length, width, color, tip=None, lift=0.15, droop=0.0, fold=0.25, shape=0.8, steps=6, point=1.0):
        """A leaf lying near the page: from `base` toward `turn` (radians, 0 is +x)."""
        t = np.linspace(0, 1, steps)
        # Rounded at the stem, pointed at the tip.
        half = width * 0.5 * np.sin(np.pi * t**shape) ** point
        half[0] = width * 0.06
        half[-1] = 0.0
        fx, fy = np.cos(turn), np.sin(turn)
        sx, sy = -fy, fx
        rows = []
        for side in (-1, -0.5, 0, 0.5, 1):
            x = base[0] + fx * length * t + sx * half * side
            y = base[1] + fy * length * t + sy * half * side
            z = base[2] + length * (lift * np.sin(np.pi * t * 0.7) - droop * t * t) + half * abs(side) * fold
            rows.append(np.stack([x, y, z], -1))
        points = np.stack(rows, 1)
        a = np.asarray(color, float)
        b = a if tip is None else np.asarray(tip, float)
        shade = a + (b - a) * t[:, None]
        c = np.repeat(shade[:, None], 5, 1).copy()
        c[:, 2] *= 0.86
        self.grid(points, c)

    def ball(self, at, radius, color, squash=1.0, rows=7, cols=10, lumps=0.0):
        v = np.linspace(0, np.pi, rows)[:, None]
        u = np.linspace(0, 2 * np.pi, cols + 1)[None, :]
        r = np.ones((rows, cols + 1)) * radius
        if lumps:
            bump = 1 + lumps * (self.random.random((rows, cols + 1)) - 0.5)
            bump[:, -1] = bump[:, 0]
            bump[0] = bump[0, 0]
            bump[-1] = bump[-1, 0]
            r = r * bump
        p = np.stack([np.sin(v) * np.cos(u) * r, np.sin(v) * np.sin(u) * r, np.cos(v) * np.ones_like(u) * r * squash], -1) + np.asarray(at)
        self.grid(p, np.asarray(color, float))

    def arrays(self):
        return np.concatenate(self.points), np.concatenate(self.faces), np.concatenate(self.colors)


def tiled(shapes, width, height, margin):
    """Copies of everything over the edges, so the picture joins up with itself."""
    points, faces, colors = shapes.arrays()
    middle = points[faces].mean(1)
    out = Shapes()
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            m = middle + [dx * width, dy * height, 0]
            keep = (m[:, 0] > -margin) & (m[:, 0] < width + margin) & (m[:, 1] > -margin) & (m[:, 1] < height + margin)
            if not keep.any():
                continue
            some = faces[keep]
            used, back = np.unique(some, return_inverse=True)
            out.points.append(points[used] + [dx * width, dy * height, 0])
            out.colors.append(colors[used])
            out.faces.append(back.reshape(some.shape) + out.count)
            out.count += len(used)
    return out


def srgb(hex_color):
    """A web colour as linear light."""
    value = int(hex_color.lstrip('#'), 16)
    c = np.array([(value >> 16) & 255, (value >> 8) & 255, value & 255]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def mix(a, b, t):
    return np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t


def _scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = False
    scene.view_settings.view_transform = 'Raw'
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '32'
    return scene


def draw(shapes, width, height, pixels, passes=('color', 'shade'), clear=False, reach=0.3, samples=48, light=(0.0, 0.5, 1.0), sun=0.0):
    """
    Looks straight down on `shapes` over 0..width by 0..height and returns a
    picture for each pass, as (rows, cols, 4) in linear light, top row first:
      color   the points' own colours
      shade   how much soft light reaches each place (with `sun` of it from `light`)
      normal  which way each place faces (0..1)
      height  how high each place is (z)
    `pixels` is the picture's width. `clear` leaves the gaps see-through.
    """
    scene = _scene()
    points, faces, colors = shapes.arrays()
    mesh = bpy.data.meshes.new('shapes')
    mesh.from_pydata([], [], [])
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set('co', points.astype(np.float32).ravel())
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set('vertex_index', faces.astype(np.int32).ravel())
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set('loop_start', np.arange(0, faces.size, 4, dtype=np.int32))
    mesh.update(calc_edges=True)
    mesh.polygons.foreach_set('use_smooth', np.ones(len(faces), dtype=bool))
    attribute = mesh.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    attribute.data.foreach_set('color', np.concatenate([colors, np.ones((len(colors), 1))], 1).astype(np.float32).ravel())
    thing = bpy.data.objects.new('shapes', mesh)
    scene.collection.objects.link(thing)
    material = bpy.data.materials.new('paint')
    material.use_nodes = True
    mesh.materials.append(material)
    nodes, links = material.node_tree.nodes, material.node_tree.links

    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = max(width, height)
    top = points[:, 2].max() + 1
    camera.location = (width / 2, height / 2, top + 1)
    camera.data.clip_end = top - points[:, 2].min() + 10
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_x = pixels
    scene.render.resolution_y = round(pixels * height / width)
    scene.render.film_transparent = True
    scene.render.use_persistent_data = True

    world = bpy.data.worlds.new('world')
    scene.world = world
    world.use_nodes = True
    lamp = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    lamp.data.angle = 0.5
    scene.collection.objects.link(lamp)
    from mathutils import Vector
    lamp.rotation_euler = Vector(light).to_track_quat('Z', 'Y').to_euler()

    pictures = {}
    for name in passes:
        nodes.clear()
        out = nodes.new('ShaderNodeOutputMaterial')
        background = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
        background.inputs['Color'].default_value = (1, 1, 1, 1)
        background.inputs['Strength'].default_value = (1 - sun) if name == 'shade' else 0
        lamp.data.energy = np.pi * sun if name == 'shade' else 0
        if name == 'shade':
            shader = nodes.new('ShaderNodeBsdfDiffuse')
            shader.inputs['Color'].default_value = (0.6, 0.6, 0.6, 1)
            scene.cycles.samples = samples
            scene.cycles.max_bounces = 2
        else:
            shader = nodes.new('ShaderNodeEmission')
            scene.cycles.samples = 12
            if name == 'color':
                source = nodes.new('ShaderNodeVertexColor')
                source.layer_name = 'Col'
                links.new(source.outputs['Color'], shader.inputs['Color'])
            else:
                geometry = nodes.new('ShaderNodeNewGeometry')
                if name == 'normal':
                    scale = nodes.new('ShaderNodeVectorMath')
                    scale.operation = 'MULTIPLY_ADD'
                    scale.inputs[1].default_value = (0.5, 0.5, 0.5)
                    scale.inputs[2].default_value = (0.5, 0.5, 0.5)
                    links.new(geometry.outputs['Normal'], scale.inputs[0])
                    links.new(scale.outputs[0], shader.inputs['Color'])
                else:
                    split = nodes.new('ShaderNodeSeparateXYZ')
                    links.new(geometry.outputs['Position'], split.inputs[0])
                    links.new(split.outputs['Z'], shader.inputs['Color'])
        links.new(shader.outputs[0], out.inputs['Surface'])
        path = os.path.join(tempfile.gettempdir(), f'kit-{os.getpid()}-{name}.exr')
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(path)
        data = np.empty(len(image.pixels), dtype=np.float32)
        image.pixels.foreach_get(data)
        data = data.reshape(image.size[1], image.size[0], 4)[::-1].copy()
        bpy.data.images.remove(image)
        os.remove(path)
        if name == 'shade':
            data[..., :3] /= 0.6
        pictures[name] = data
    return pictures
