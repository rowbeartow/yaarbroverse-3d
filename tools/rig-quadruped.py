# Gives a four-legged character a skeleton and its animation clips, in Blender,
# with no window. For characters Meshy cannot rig (see docs/decisions.md).
#
#   blender -b -P tools/rig-quadruped.py -- <source.glb> <rigged.glb> <guide.json>
#
#   source.glb   the model as it came from Meshy
#   rigged.glb   where to save the rigged, animated model. It is as big as the
#                source: run tools/compress-hero.mjs on it next, and commit
#                only what that makes.
#   guide.json   where this character's joints are (see tools/caputo.rig.json)
#
# Needs Blender 4 with its glTF add-on and numpy. On Ubuntu:
#   apt-get install -y blender python3-numpy
#
# What it does:
#   1. Opens the model, turns it to face straight ahead and stands it on the
#      ground.
#   2. Merges the doubled points along the seams of the model's picture.
#      Meshy splits the skin into hundreds of loose patches there, and weights
#      cannot spread across loose patches. If the guide gives "triangles",
#      the mesh is then thinned to about that many.
#   3. Builds the skeleton from the guide: hips, spine, chest, neck, head, four
#      legs (upper, lower, paw) and a tail, plus shoulder blades and ears when
#      the guide gives them. If the file already has a skeleton it is kept,
#      and only the bones it lacks are added.
#   4. Skins the model to the skeleton with Blender's automatic weights, then
#      checks every point got some. Small loose parts (a fang, a claw) take the
#      weights of the nearest part of the body. If the automatic weights fail
#      on the mesh as it is, a clean copy of it is weighted and the weights
#      are carried across.
#   5. Writes the clips: idle, walk, trot, run, jump, falling, landing, pounce,
#      and those added since (swimming, rope, fishing, Claw Slash).
#      They are a cat's (see the Quadruped class). Paws are placed by working the
#      leg joints back from where the toes should be, so a paw on the ground
#      stays where it is put, and the script stops if a clip asks a planted
#      paw to reach further than its leg is long. The walk, the trot and the
#      run (a gallop) share one clock, so the game can change gait in mid
#      stride. The script prints the speed each covers ground at and when
#      each paw lands: the game needs the three speeds (walkSpeed, trotSpeed
#      and runSpeed in src/view/hero-model.ts, times the size he is drawn
#      at, which tools/preview/measure.mjs prints).
#   6. Saves the result as a GLB with one animation per clip.

import json
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.kdtree import KDTree

FPS = 60
TAU = math.pi * 2


# ---------- Small helpers ----------

def say(text):
    print(f"[rig] {text}", flush=True)


def to_blender(point):
    """A guide point (across, up, forward) as Blender's (x, y, z): up is z, forward is -y."""
    across, up, forward = point
    return Vector((across, -forward, up))


def pitch(angle):
    """Nose up by `angle` degrees."""
    return Quaternion((1, 0, 0), -math.radians(angle))


def yaw(angle):
    """Turn to the character's left by `angle` degrees."""
    return Quaternion((0, 0, 1), math.radians(angle))


def roll(angle):
    """Lean the left side down by `angle` degrees."""
    return Quaternion((0, 1, 0), math.radians(angle))


def wave(phase, peak=0.0):
    """A smooth swing between -1 and 1, once per cycle, highest at `peak`."""
    return math.cos(TAU * (phase - peak))


def smoothstep(value):
    value = min(1.0, max(0.0, value))
    return value * value * (3 - 2 * value)


def smootherstep(value):
    """Like smoothstep, but it also starts and ends with no change of speed."""
    value = min(1.0, max(0.0, value))
    return value * value * value * (value * (value * 6 - 15) + 10)


def flowing(keys, time):
    """
    The number at `time` from a list of (time, number) keys, on one smooth
    curve through them all: it passes each key without stopping there, and is
    level at the first and last. (`keyed` eases to a stop at every key, which
    suits a held pose and not a paw in the middle of a step.)
    """
    if time <= keys[0][0]:
        return keys[0][1]
    if time >= keys[-1][0]:
        return keys[-1][1]
    slopes = [0.0]
    for (t0, v0), (t1, v1), (t2, v2) in zip(keys, keys[1:], keys[2:]):
        before, after = (v1 - v0) / (t1 - t0), (v2 - v1) / (t2 - t1)
        # Level at a key that is a peak or a dip, so the curve never goes past it.
        slopes.append(0.0 if before * after <= 0 else (before * (t2 - t1) + after * (t1 - t0)) / (t2 - t0))
    slopes.append(0.0)
    for i, ((t0, v0), (t1, v1)) in enumerate(zip(keys, keys[1:])):
        if time <= t1:
            span = t1 - t0
            x = (time - t0) / span
            return ((2 * x ** 3 - 3 * x ** 2 + 1) * v0 + (x ** 3 - 2 * x ** 2 + x) * span * slopes[i]
                    + (-2 * x ** 3 + 3 * x ** 2) * v1 + (x ** 3 - x ** 2) * span * slopes[i + 1])


def bump(time, start, end, ease):
    """0 before `start` and after `end`, 1 between, easing over `ease` at each side."""
    return smoothstep((time - start) / ease) * (1 - smoothstep((time - (end - ease)) / ease))


def flick(time, start, length):
    """A quick there-and-back, from 0 to 1 to 0, starting at `start` and lasting `length`."""
    share = (time - start) / length
    return math.sin(math.pi * share) ** 2 if 0 < share < 1 else 0.0


def keyed(keys, time):
    """
    The value at `time` from a list of (time, value) keys, eased from each key
    to the next. A value is a number, a list of numbers, or a dict of those.
    """
    def mix(a, b, share):
        if isinstance(a, dict):
            return {name: mix(a[name], b[name], share) for name in a}
        if isinstance(a, (tuple, list)):
            return tuple(mix(x, y, share) for x, y in zip(a, b))
        return a + (b - a) * share
    if time <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if time <= t1:
            return mix(v0, v1, smoothstep((time - t0) / (t1 - t0)))
    return keys[-1][1]


# ---------- 1 and 2: open the model and tidy its mesh ----------

def open_model(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=path)
    # The model's own meshes have a material. (When a file has a skeleton,
    # Blender also adds a small bare mesh that it draws the bones with.)
    every = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    meshes = [o for o in every if len(o.data.materials) > 0] or every
    armatures = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
    if not meshes:
        raise SystemExit('No mesh in the file')
    # One mesh is simpler to skin than several.
    if len(meshes) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for mesh in meshes:
            mesh.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
    return meshes[0], (armatures[0] if armatures else None)


def straighten(mesh, armature, turned_left, shift_across=0.0):
    """Turns the model to face straight ahead, stands it on the ground, and moves it `shift_across` metres to its left."""
    fix = Matrix.Translation((shift_across, 0, 0)) @ Matrix.Rotation(-math.radians(turned_left), 4, 'Z')
    # Work on the mesh by itself; skin() ties it back to the skeleton.
    world = mesh.matrix_world.copy()
    mesh.parent = None
    mesh.matrix_world = Matrix.Identity(4)
    mesh.data.transform(fix @ world)
    ground = min(v.co.z for v in mesh.data.vertices)
    drop = Matrix.Translation((0, 0, -ground))
    mesh.data.transform(drop)
    if armature:
        armature.data.transform(drop @ fix @ armature.matrix_world)
        armature.matrix_world = Matrix.Identity(4)
        # Any clips the file came with are written afresh below.
        armature.animation_data_clear()
        for action in list(bpy.data.actions):
            bpy.data.actions.remove(action)
    mesh.data.update()


def islands(mesh):
    """How many separate pieces the mesh is in, and how many points the biggest has."""
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    seen = set()
    sizes = []
    for vert in bm.verts:
        if vert.index in seen:
            continue
        stack = [vert]
        seen.add(vert.index)
        size = 0
        while stack:
            at = stack.pop()
            size += 1
            for edge in at.link_edges:
                other = edge.other_vert(at)
                if other.index not in seen:
                    seen.add(other.index)
                    stack.append(other)
        sizes.append(size)
    bm.free()
    return len(sizes), max(sizes)


def merge_seams(mesh):
    """Merges points that sit in the same place, which joins the loose patches into one skin."""
    before = len(mesh.data.vertices)
    pieces_before, _ = islands(mesh)
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(mesh.data)
    bm.free()
    mesh.data.update()
    pieces, biggest = islands(mesh)
    say(f"merged seam points: {before} points in {pieces_before} pieces -> {len(mesh.data.vertices)} points in {pieces} pieces (the body has {biggest})")


def thin(mesh, triangles):
    """
    Brings the mesh down to about `triangles` triangles, keeping its shape and
    its picture. Meshy's models have far more than a small enemy on screen
    needs, and every one of them is moved by the skeleton on every frame.
    """
    mesh.data.calc_loop_triangles()
    before = len(mesh.data.loop_triangles)
    if not triangles or before <= triangles:
        return
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    modifier = mesh.modifiers.new('Thin', 'DECIMATE')
    modifier.decimate_type = 'COLLAPSE'
    modifier.ratio = triangles / before
    modifier.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='Thin')
    # Thinning can leave the odd face with no area, or normals that no longer
    # fit, and the saver drops a mesh it finds faulty: put it right first.
    mesh.data.validate(clean_customdata=True)
    mesh.data.update()
    mesh.data.calc_loop_triangles()
    if mesh.data.validate():
        raise SystemExit('The mesh is still faulty after thinning. Try a different number of triangles in the guide.')
    say(f"thinned the mesh: {before} triangles -> {len(mesh.data.loop_triangles)}")


# ---------- 3: the skeleton ----------

def skeleton_plan(guide):
    """Every bone the character should have: name, head, tail, parent, and whether it bends the skin."""
    joints = guide['joints']
    plan = []
    spine = [to_blender(p) for p in joints['spine']]
    if len(spine) < 4:
        raise SystemExit('The guide needs at least four spine points: hips, one or more spine joints, the chest, and the base of the neck')
    plan.append(('root', Vector((spine[0].x, spine[0].y, 0)), Vector((spine[0].x, spine[0].y - 0.25, 0)), None, False))
    names = ['hips'] + [f'spine{i}' for i in range(1, len(spine) - 2)] + ['chest']
    if len(names) == 3:
        names[1] = 'spine'
    for i, name in enumerate(names):
        plan.append((name, spine[i], spine[i + 1], names[i - 1] if i else 'root', True))
    head = to_blender(joints['head'])
    plan.append(('neck', spine[-1], head, 'chest', True))
    plan.append(('head', head, to_blender(joints['head_end']), 'neck', True))
    tail = [to_blender(p) for p in joints['tail']]
    if len(tail) < 6:
        raise SystemExit('The guide needs at least six tail points, for five tail bones')
    for i in range(len(tail) - 1):
        plan.append((f'tail{i + 1}', tail[i], tail[i + 1], 'hips' if i == 0 else f'tail{i}', True))
    for leg, parent in (('front', 'chest'), ('hind', 'hips')):
        for side, letter in (('left', 'l'), ('right', 'r')):
            points = [to_blender(p) for p in joints[f'{leg}_{side}']]
            parts = ['upper', 'lower', 'paw']
            for i, part in enumerate(parts):
                name = f'{leg}_{part}_{letter}'
                plan.append((name, points[i], points[i + 1], parent if i == 0 else f'{leg}_{parts[i - 1]}_{letter}', True))
    # Extras a guide may give: shoulder blades, which ride on the chest and
    # show above the back as a cat walks, and ears.
    for name, parent in (('blade', 'chest'), ('ear', 'head')):
        for side, letter in (('left', 'l'), ('right', 'r')):
            if f'{name}_{side}' in joints:
                low, high = [to_blender(p) for p in joints[f'{name}_{side}']]
                plan.append((f'{name}_{letter}', low, high, parent, True))
    # A jaw that opens, for a character that bites: from its hinge to the tip of the chin.
    if 'jaw' in joints:
        hinge, chin = [to_blender(p) for p in joints['jaw']]
        plan.append(('jaw', hinge, chin, 'head', True))
    return plan


def build_skeleton(guide, armature):
    """Builds the skeleton, or adds the missing bones to the one the file came with. Returns it and the names added."""
    plan = skeleton_plan(guide)
    # A file's own bones may go by other names: the guide can say which is which.
    known_as = guide.get('bones', {})
    if armature is None:
        data = bpy.data.armatures.new('Skeleton')
        armature = bpy.data.objects.new('Skeleton', data)
        bpy.context.scene.collection.objects.link(armature)
    bpy.ops.object.select_all(action='DESELECT')
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode='EDIT')
    bones = armature.data.edit_bones
    added = []
    for name, head, tail, parent, bends in plan:
        actual = known_as.get(name, name)
        if actual in bones:
            continue
        bone = bones.new(actual)
        bone.head = head
        bone.tail = tail
        bone.use_deform = bends
        if parent:
            bone.parent = bones[known_as.get(parent, parent)]
            bone.use_connect = (bone.parent.tail - head).length < 1e-4
        # Keep each bone's side axis level, so the skeleton is easy to read in Blender.
        bone.align_roll(Vector((0, 0, 1)) if abs((tail - head).normalized().z) < 0.9 else Vector((0, -1, 0)))
        added.append(actual)
    bpy.ops.object.mode_set(mode='OBJECT')
    return armature, added


# ---------- 4: skinning ----------

def weights_of(mesh):
    """Each point's weights as {bone name: weight}."""
    names = {group.index: group.name for group in mesh.vertex_groups}
    return [{names[g.group]: g.weight for g in vert.groups if g.weight > 0} for vert in mesh.data.vertices]


def write_weights(mesh, weights):
    for group in list(mesh.vertex_groups):
        mesh.vertex_groups.remove(group)
    groups = {}
    for index, own in enumerate(weights):
        for name, weight in own.items():
            if name not in groups:
                groups[name] = mesh.vertex_groups.new(name=name)
            groups[name].add([index], weight, 'REPLACE')


def heat_weights(mesh, armature):
    """Blender's automatic weights for `mesh` on `armature`. Returns each point's weights."""
    for modifier in list(mesh.modifiers):
        if modifier.type == 'ARMATURE':
            mesh.modifiers.remove(modifier)
    for group in list(mesh.vertex_groups):
        mesh.vertex_groups.remove(group)
    mesh.parent = None
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    return weights_of(mesh)


def clean_copy(mesh):
    """
    A copy of the mesh rebuilt as one closed, even skin, with none of the
    faults the original has (edges shared by three faces, loose parts, gaps).
    It is only for working out weights and is never saved.
    """
    tall = max(v.co.z for v in mesh.data.vertices) - min(v.co.z for v in mesh.data.vertices)
    rough = mesh.copy()
    rough.data = mesh.data.copy()
    bpy.context.scene.collection.objects.link(rough)
    for modifier in list(rough.modifiers):
        rough.modifiers.remove(modifier)
    rough.parent = None
    remesh = rough.modifiers.new('Rebuild', 'REMESH')
    remesh.mode = 'VOXEL'
    remesh.voxel_size = tall * 0.012
    bpy.context.view_layer.update()
    rebuilt = bpy.data.meshes.new_from_object(rough.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(rough)
    clean = bpy.data.objects.new('Clean copy', rebuilt)
    bpy.context.scene.collection.objects.link(clean)
    return clean


def carry_across(clean, clean_weights, mesh):
    """Gives each point of the mesh the weights of the clean copy next to it."""
    tree = KDTree(len(clean.data.vertices))
    for vertex in clean.data.vertices:
        tree.insert(vertex.co, vertex.index)
    tree.balance()
    weights = []
    for vertex in mesh.data.vertices:
        mixed = {}
        total = 0.0
        for _, index, distance in tree.find_n(vertex.co, 4):
            near = 1.0 / (distance * distance + 1e-8)
            total += near
            for name, weight in clean_weights[index].items():
                mixed[name] = mixed.get(name, 0.0) + weight * near
        weights.append({name: weight / total for name, weight in mixed.items() if weight / total > 1e-4})
    return weights


def automatic_weights(mesh, armature):
    """
    Automatic weights for the mesh. Blender works them out by letting warmth
    spread from each bone across the skin, which needs a sound skin to spread
    over. If it fails on the mesh as it is, the cause is fixed and not
    papered over: a clean copy of the mesh is weighted, and its weights are
    carried across to the real one.
    """
    weights = heat_weights(mesh, armature)
    if sum(1 for own in weights if own) >= len(weights) / 2:
        return weights
    say('automatic weights failed on the mesh as it is; weighting a clean copy of it and carrying the weights across')
    clean = clean_copy(mesh)
    clean_weights = heat_weights(clean, armature)
    if sum(1 for own in clean_weights if own) < len(clean_weights) / 2:
        raise SystemExit('Automatic weights failed on a clean copy of the mesh too. Check the guide: the bones may lie outside the model.')
    weights = carry_across(clean, clean_weights, mesh)
    bpy.data.objects.remove(clean)
    # The failed try left the mesh tied to the skeleton with no weights; skin() fills them in.
    return weights


def fill_unweighted(mesh, weights):
    """Points the automatic weights missed take the weights of the nearest point that has some."""
    have = [i for i, own in enumerate(weights) if own]
    missed = [i for i, own in enumerate(weights) if not own]
    if not have:
        raise SystemExit('Automatic weights gave no weights at all. Check the guide: the bones may lie outside the model.')
    if missed:
        tree = KDTree(len(have))
        for i in have:
            tree.insert(mesh.data.vertices[i].co, i)
        tree.balance()
        for i in missed:
            _, nearest, _ = tree.find(mesh.data.vertices[i].co)
            weights[i] = dict(weights[nearest])
    return len(missed)


def tidy_weights(weights, most=4):
    """At most four bones a point (what the game's renderer reads), adding up to one."""
    for i, own in enumerate(weights):
        kept = sorted(own.items(), key=lambda item: -item[1])[:most]
        total = sum(weight for _, weight in kept)
        weights[i] = {name: weight / total for name, weight in kept}


def skin(mesh, armature, added, had_skeleton):
    deforming = {bone.name for bone in armature.data.bones if bone.use_deform}
    if had_skeleton and not added:
        say('the file already has every bone: its own weights are kept')
        weights = weights_of(mesh)
    elif had_skeleton:
        # Keep the file's weights, and make room in them for the new bones.
        old = weights_of(mesh)
        # A bone the file gives no weights to (a root, an end marker) moves
        # nothing, so it takes no part in weighting the new ones.
        weighted = {name for own in old for name in own}
        for bone in armature.data.bones:
            if bone.name not in weighted and bone.name not in added:
                bone.use_deform = False
        deforming = {bone.name for bone in armature.data.bones if bone.use_deform}
        copy = mesh.copy()
        copy.data = mesh.data.copy()
        bpy.context.scene.collection.objects.link(copy)
        fresh = automatic_weights(copy, armature)
        fill_unweighted(copy, fresh)
        bpy.data.objects.remove(copy)
        weights = []
        for own, new in zip(old, fresh):
            extra = {name: weight for name, weight in new.items() if name in added}
            share = sum(extra.values())
            mixed = {name: weight * (1 - share) for name, weight in own.items()}
            mixed.update(extra)
            weights.append(mixed)
        say(f"added bones {', '.join(added)} to the file's own skeleton and weighted them")
    else:
        weights = automatic_weights(mesh, armature)
    missed = fill_unweighted(mesh, weights)
    tidy_weights(weights)
    write_weights(mesh, weights)
    # Make sure the mesh follows the skeleton (it already does after automatic weights).
    if not any(m.type == 'ARMATURE' for m in mesh.modifiers):
        mesh.modifiers.new('Skeleton', 'ARMATURE').object = armature
    mesh.parent = armature
    used = {name for own in weights for name in own}
    # Every bone this script made has to move some of the model. A file's own
    # skeleton may hold bones that move nothing, and that is its business.
    unused = sorted((set(added) & deforming if had_skeleton else deforming) - used)
    say(f"skinned {len(weights)} points; {missed} loose points took the weights of the body next to them")
    if unused:
        raise SystemExit(f"These bones move no part of the model, so the automatic weights failed for them: {', '.join(unused)}. Check their places in the guide.")


def weigh_jaw(mesh, armature, guide):
    """
    Gives the lower jaw to the jaw bone, and the rest of the head to the head
    bone, along the line of the mouth in the guide ("mouth": two points,
    [across, up, forward], at the back of the mouth and at the front). The
    automatic weights cannot tell the two jaws apart, since the mouth is shut.
    Just behind the hinge the two blend, so the skin there stretches.
    """
    joints = guide['joints']
    back, front = [to_blender(p) for p in joints['mouth']]
    hinge = to_blender(joints['jaw'][0])
    groups = {g.name: g for g in mesh.vertex_groups}
    for name in ('jaw', 'head'):
        if name not in groups:
            groups[name] = mesh.vertex_groups.new(name=name)
    head_ward = {name for name in groups if name in ('head', 'neck', 'jaw')}
    moved = 0
    # "jaw_keeps_weights": only the head bone's share of a point below the mouth goes to the jaw, and
    # every other weight is left as it was, so the head and neck move in every other clip as before (Caputo).
    keeps = guide.get('jaw_keeps_weights', False)
    for v in mesh.data.vertices:
        ahead = -v.co.y
        if ahead < -hinge.y - 0.08:
            continue
        # Only points that belong to the head now.
        mine = {mesh.vertex_groups[g.group].name: g.weight for g in v.groups}
        if keeps:
            share = min(1.0, max(0.0, (ahead - back.y * -1) / (front.y * -1 - back.y * -1)))
            line = back.z + (front.z - back.z) * share
            head_share = mine.get('head', 0.0)
            if v.co.z >= line or head_share <= 0.0:
                continue
            jaw = head_share * smoothstep((ahead - (-hinge.y - 0.08)) / 0.08)
            if jaw <= 0.0:
                continue
            groups['head'].add([v.index], head_share - jaw, 'REPLACE')
            groups['jaw'].add([v.index], jaw, 'REPLACE')
            moved += 1
            continue
        if sum(w for n, w in mine.items() if n in head_ward) < 0.5 * max(1e-6, sum(mine.values())):
            continue
        share = min(1.0, max(0.0, (ahead - back.y * -1) / (front.y * -1 - back.y * -1)))
        line = back.z + (front.z - back.z) * share
        below = v.co.z < line
        # Behind the hinge the jaw lets go over 8 cm.
        reach = smoothstep((ahead - (-hinge.y - 0.08)) / 0.08)
        jaw = reach if below else 0.0
        for g in list(v.groups):
            mesh.vertex_groups[g.group].remove([v.index])
        groups['jaw'].add([v.index], jaw, 'REPLACE') if jaw > 0 else None
        if jaw < 1.0:
            groups['head'].add([v.index], 1.0 - jaw, 'REPLACE')
        moved += 1
    say(f"jaw: {moved} points of the head shared between the head and the jaw along the mouth")


def straighten_tail(mesh, armature, droop):
    """
    Lays a curled tail out straight behind the body, dropping `droop` metres a
    metre, and makes that the tail's resting shape: the skin is moved with the
    bones, and the bent pose becomes the skeleton's new rest.
    """
    tail = sorted((b.name for b in armature.data.bones if b.name.startswith('tail')), key=lambda n: int(n[4:]))
    bpy.ops.object.select_all(action='DESELECT')
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode='POSE')
    along = Vector((0, 1, -droop)).normalized()
    side = Vector((1, 0, 0))
    up = side.cross(along).normalized()
    facing = Matrix((side, along, up)).transposed()
    for name in tail:
        bpy.context.view_layer.update()
        bone = armature.pose.bones[name]
        placed = facing.to_4x4()
        placed.translation = bone.head.copy()
        bone.matrix = placed
    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode='OBJECT')
    modifier = next(m for m in mesh.modifiers if m.type == 'ARMATURE')
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.ops.object.select_all(action='DESELECT')
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    mesh.modifiers.new('Skeleton', 'ARMATURE').object = armature
    ends = armature.data.bones[tail[-1]].tail_local
    say(f"tail laid out straight: its tip now {ends.y:.2f} m behind the middle, {ends.z:.2f} m up")


# ---------- 5: clips ----------

def curves_of(action):
    """Every curve of an action. Blender 5 keeps them a level further down than Blender 4 did."""
    if hasattr(action, 'fcurves'):
        return list(action.fcurves)
    return [curve for layer in action.layers for strip in layer.strips for bag in strip.channelbags for curve in bag.fcurves]


class Poser:
    """
    Works out a pose one bone at a time, parents first, in the skeleton's own
    space, then turns it into what Blender stores for each bone.
    """

    def __init__(self, armature, known_as, movable=()):
        self.armature = armature
        self.known_as = known_as
        self.rest = {bone.name: bone.matrix_local.copy() for bone in armature.data.bones}
        self.rest_tail = {bone.name: bone.tail_local.copy() for bone in armature.data.bones}
        # Bones that are moved as well as turned: the root, the hips, and any named.
        self.movable = set(movable) | {bone.name for bone in armature.data.bones if bone.parent is None or bone.parent.parent is None}
        # The furthest any paw has been asked to go past the length of its leg.
        self.short = 0.0
        self.short_where = ''
        self.frame = 0
        self.parent = {bone.name: (bone.parent.name if bone.parent else None) for bone in armature.data.bones}
        self.order = []
        todo = [bone for bone in armature.data.bones if bone.parent is None]
        while todo:
            bone = todo.pop(0)
            self.order.append(bone.name)
            todo.extend(bone.children)
        self.posed = {}
        self.local = {}

    def name(self, bone):
        return self.known_as.get(bone, bone)

    def begin(self):
        self.posed = {}
        self.local = {}

    def carried(self, bone):
        """Where the bone would be if only its parents had moved."""
        parent = self.parent[bone]
        if parent is None:
            return self.rest[bone].copy()
        if parent not in self.posed:
            self.place(parent)
        return self.posed[parent] @ (self.rest[parent].inverted() @ self.rest[bone])

    def place(self, bone, turn=None, move=None, aim=None, hold=None):
        """
        Poses one bone. `aim` points it along a direction, `turn` then turns it
        (see pitch, yaw and roll), and `move` shifts it. All in the skeleton's
        space. `hold` gives the bone a facing of its own (a 3 by 3 matrix)
        whatever its parents have done, for a head that stays level.
        """
        at = self.carried(bone)
        rotation = at.to_3x3() if hold is None else hold.copy()
        if aim is not None:
            along = (rotation @ Vector((0, 1, 0))).normalized()
            rotation = along.rotation_difference(aim.normalized()).to_matrix() @ rotation
        if turn is not None:
            rotation = turn.to_matrix() @ rotation
        head = at.to_translation() + (move if move is not None else Vector())
        posed = Matrix.Translation(head) @ rotation.to_4x4()
        self.posed[bone] = posed
        self.local[bone] = at.inverted() @ posed

    def head(self, bone):
        return self.carried(bone).to_translation()

    def rest_head(self, bone):
        return self.rest[bone].to_translation()

    def reach(self, upper, lower, paw, toe, tipped=0.0, planted=True, soft=False):
        """
        Bends a leg so the paw's toes are at `toe`: the two leg bones are
        worked back from there. The knee bends the way it does in the model as
        it came. The paw lies as it does at rest, tipped about its toes by
        `tipped` degrees (below zero the heel comes up, above zero the toes).
        A paw in the air (`planted` false) may ask for more than the leg's
        length: the leg just stretches right out. With `soft`, a leg in the
        air nears its full length gently and never quite gets there: in a
        stride, a leg pulled dead straight snaps at the knee as it gets there.
        """
        paw_line = pitch(tipped).to_matrix() @ (self.rest_tail[paw] - self.rest_head(paw))
        ankle = toe - paw_line
        top = self.head(upper)
        first = (self.rest_head(lower) - self.rest_head(upper)).length
        second = (self.rest_head(paw) - self.rest_head(lower)).length
        line = ankle - top
        if planted and line.length - (first + second) > self.short:
            self.short = line.length - (first + second)
            self.short_where = f'{paw} at frame {self.frame}'
        distance = min(max(line.length, abs(first - second) + 1e-4), first + second - 1e-4)
        full = first + second
        eases_from = 0.955 * full
        if soft and not planted and line.length > eases_from:
            room = 0.995 * full - eases_from
            distance = eases_from + room * (1 - math.exp(-(line.length - eases_from) / room))
        along = line.normalized()
        # The side the knee is on at rest, carried round with the body.
        carried = self.carried(upper).to_3x3() @ self.rest[upper].to_3x3().inverted()
        rest_line = (self.rest_head(paw) - self.rest_head(upper)).normalized()
        rest_knee = self.rest_head(lower) - self.rest_head(upper)
        bend = rest_knee - rest_knee.dot(rest_line) * rest_line
        if bend.length < 1e-4:
            bend = Vector((0, 1, 0))
        bend = carried @ bend
        bend = bend - bend.dot(along) * along
        bend.normalize()
        near = (first * first + distance * distance - second * second) / (2 * first * distance)
        knee = top + first * (near * along + math.sqrt(max(0.0, 1 - near * near)) * bend)
        self.place(upper, aim=knee - top)
        self.place(lower, aim=top + along * distance - knee)
        self.place(paw, aim=paw_line)

    def key(self, frame):
        """Stores the pose at `frame`. Bones not placed keep their resting place."""
        for bone in self.order:
            if bone not in self.local:
                self.place(bone)
            location, rotation, _ = self.local[bone].decompose()
            pose_bone = self.armature.pose.bones[bone]
            pose_bone.rotation_mode = 'QUATERNION'
            pose_bone.location = location
            pose_bone.rotation_quaternion = rotation
            pose_bone.keyframe_insert('rotation_quaternion', frame=frame)
            # Most bones only turn.
            if bone in self.movable:
                pose_bone.keyframe_insert('location', frame=frame)


class Quadruped:
    """
    The clips, written against the bones this script builds. They are a cat's:
    a four-beat walk in which each hind paw lands where the front paw on its
    side just was, a trot in diagonal pairs, a rotary gallop in which each paw
    lands by itself, a standing idle that is never still, and a jump, a fall
    and a landing.
    """

    def __init__(self, armature, guide):
        known_as = guide.get('bones', {})
        self.n = lambda bone: known_as.get(bone, bone)
        self.armature = armature
        names = {bone.name for bone in armature.data.bones}
        self.spine = [self.n(b) for b in ['spine', 'spine1', 'spine2', 'spine3'] if self.n(b) in names]
        self.tail = []
        while self.n(f'tail{len(self.tail) + 1}') in names:
            self.tail.append(self.n(f'tail{len(self.tail) + 1}'))
        self.legs = {}
        for leg in ('front', 'hind'):
            for side in ('l', 'r'):
                self.legs[f'{leg}_{side}'] = [self.n(f'{leg}_{part}_{side}') for part in ('upper', 'lower', 'paw')]
        # Shoulder blades and ears are extras: a character without them still gets every clip.
        self.blades = {side: self.n(f'blade_{side}') for side in ('l', 'r') if self.n(f'blade_{side}') in names}
        self.ears = {side: self.n(f'ear_{side}') for side in ('l', 'r') if self.n(f'ear_{side}') in names}
        self.poser = Poser(armature, known_as, movable=set(self.blades.values()))
        self.settings = guide.get('clips', {})
        # Where each paw's toes rest, and how far forward that is.
        self.toe = {leg: self.poser.rest_tail[bones[2]].copy() for leg, bones in self.legs.items()}

    def setting(self, clip, name, default):
        return self.settings.get(clip, {}).get(name, default)

    # ----- The parts of a pose -----

    def trunk(self, rise=0.0, sway=0.0, forward=0.0, lean=0.0, arch=0.0, hips_yaw=0.0, hips_roll=0.0, chest_yaw=0.0, chest_roll=0.0):
        """
        Places the hips, spine and chest. `rise`, `sway` and `forward` move the
        whole body (metres up, to its left and ahead). `lean` tips it nose up
        and `arch` rounds the back upward (degrees; a negative arch hollows
        it). The hips and the chest can each turn to the left (`yaw`) and drop
        their left side (`roll`); the spine between them bends to join the two.
        """
        p = self.poser
        p.place(self.n('root'))
        p.place(self.n('hips'), turn=roll(hips_roll) @ yaw(hips_yaw) @ pitch(lean + arch * 0.4), move=Vector((sway, -forward, rise)))
        # The spine undoes the hips' share of the arch and adds its own, so the chest tips the other way.
        joints = len(self.spine) + 1
        each = roll((chest_roll - hips_roll) / joints) @ yaw((chest_yaw - hips_yaw) / joints) @ pitch(-arch * 0.8 / joints)
        for bone in self.spine:
            p.place(bone, turn=each)
        p.place(self.n('chest'), turn=each)

    def head(self, follow=0.0, turn=None, neck_turn=None, shift=None):
        """
        Holds the head steady while the body moves under it, as a cat does. It
        stays where and how it is at rest, and takes only the `follow` share
        (0 to 1) of the chest's movement. `turn` then turns the head, and
        `neck_turn` the neck; `shift` moves the head (metres).
        """
        p = self.poser
        neck, head = self.n('neck'), self.n('head')
        neck_at = p.carried(neck)
        carried = neck_at @ (p.rest[neck].inverted() @ p.rest[head])
        rest_place = p.rest[head].to_translation()
        place = rest_place.lerp(carried.to_translation(), follow) + (shift if shift is not None else Vector())
        p.place(neck, aim=place - neck_at.to_translation(), turn=neck_turn)
        facing = p.rest[head].to_quaternion().slerp(carried.to_quaternion(), follow)
        if turn is not None:
            facing = turn @ facing
        p.place(head, hold=facing.to_matrix())

    def paw(self, leg, at=None, forward=0.0, lift=0.0, out=0.0, toes=0.0, soft=False):
        """
        Puts a paw's toes `forward`, `lift` and `out` (away from the body)
        metres from where they rest, or with `at` that far forward along the
        body whichever side the paw is on. `toes` tips the paw about its toes:
        below zero the heel comes up and the paw hangs, above zero the toes lift.
        """
        upper, lower, paw = self.legs[leg]
        toe = self.toe[leg] + Vector((out if leg.endswith('_l') else -out, -forward, lift))
        if at is not None:
            toe.y = -at
        self.poser.reach(upper, lower, paw, toe, toes, planted=lift <= 0.005, soft=soft)

    def blade(self, side, rise=0.0, tip=0.0):
        """Slides a shoulder blade up along the ribs by `rise` metres and tips it by `tip` degrees."""
        if side in self.blades:
            self.poser.place(self.blades[side], turn=pitch(tip), move=Vector((0, 0, rise)))

    def ear(self, side, flick=0.0):
        """Flicks an ear back and out by `flick` degrees."""
        if side in self.ears:
            self.poser.place(self.ears[side], turn=pitch(flick) @ yaw(flick * (0.6 if side == 'l' else -0.6)))

    def tail_curve(self, time, sway, lift, lag, tip=None):
        """
        Poses the tail as a curve that follows the body late. `sway` and
        `lift` say how far the whole tail swings to the side and how far it
        curls up (degrees, for a moment in time; a lift below zero uncurls it
        and lets it stream out behind). Each bone reads them `lag` later than
        the one before, so a movement runs down the tail like a wave along a
        rope, and the end swings widest. `tip` is an extra flick of the last
        two bones.
        """
        count = len(self.tail)
        side = Vector((1, 0, 0))
        for i, bone in enumerate(self.tail):
            share = (i + 1) / count
            then = time - i * lag
            # Turn about whichever line swings this bone's far end sideways:
            # upright for a bone that points back, lengthways for one that
            # points up, as the end of a curled tail does.
            along = (self.poser.carried(bone).to_3x3() @ Vector((0, 1, 0))).normalized()
            axis = along.cross(side)
            axis = axis.normalized() if axis.length > 0.2 else Vector((0, 0, -1))
            swing = sway(then) * (0.35 + 0.65 * share)
            if tip is not None and i >= count - 2:
                swing += tip(time) * (1.0 if i == count - 1 else 0.5)
            # A tail points backward, so tipping it "nose down" raises it.
            turn = pitch(-lift(then) / count) @ Quaternion(axis, -math.radians(swing))
            self.poser.place(bone, turn=turn)

    @staticmethod
    def step(phase, on_ground, front, back, lift, heel, curl, toes_up, follow=0.4, heel_from=0.6, early=0.35):
        """
        One paw through one cycle. Returns how far forward along the body its
        toes are, how high, how the paw is tipped (see `paw`), and how much
        weight is on it (0 to 1).

        For the first `on_ground` share of the cycle the toes are planted and
        move back at the ground's speed from `front` to `back`, and the heel
        rolls up by `heel` degrees as the paw is about to leave. Then the paw
        swings forward: it curls back by `curl` degrees as it lifts, reaches
        forward with the toes up by `toes_up`, and sets down.

        The whole path is one continuous movement. The paw leaves the ground
        still moving back with it and comes down already moving back with it,
        so it neither skids nor stabs, and its speed never changes in a jump:
        it eases off the ground, and eases onto it. `follow` is the share of
        the swing over which it lets go of the ground's speed at one end and
        picks it up at the other. `early` says when in the swing the paw is
        highest: above zero in the first half, below zero in the second.
        """
        phase %= 1.0
        stride = front - back
        # How the paw is tipped, as one curve round the whole cycle: flat for
        # most of its time on the ground, heel up as it leaves, curled as it
        # lifts, toes up as it reaches, flat again as it lands.
        air = 1 - on_ground
        tipped = flowing([
            (0.0, 0.0),
            (on_ground * heel_from, 0.0),
            (on_ground, -heel),
            (on_ground + air * 0.3, -curl),
            (on_ground + air * 0.8, toes_up),
            (1.0, 0.0),
        ], phase)
        if phase < on_ground:
            share = phase / on_ground
            return front - stride * share, 0.0, tipped, math.sin(math.pi * share) ** 1.5
        swing = (phase - on_ground) / air
        # The ground's speed, in metres for the whole swing.
        speed = -stride * air / on_ground
        # Across from back to front with no speed at either end, plus the
        # ground's speed fading out after the paw leaves and in before it lands.
        leaving = 1 - smootherstep(swing / follow)
        arriving = smootherstep((swing - (1 - follow)) / follow)
        ahead = back + stride * smootherstep(swing) + speed * swing * leaving + speed * (swing - 1) * arriving
        # No upward speed at the moment it leaves or lands.
        height = lift * math.sin(math.pi * swing * (1 + early * (1 - swing))) ** 2
        return ahead, height, tipped, 0.0

    # ----- The clips. Each is a function from a share of the clip (0 to 1) to a pose. -----

    def idle(self, phase):
        seconds = self.setting('idle', 'seconds', 8.0)
        t = phase * seconds
        beat = lambda at, rate, peak=0.0: wave(at / seconds * rate, peak)
        breath = beat(t, 2, 0.15)            # two slow breaths
        weight = beat(t, 1, 0.2)             # weight eases onto the left paws, then the right
        # Twice he looks round: to his left for a while, later a shorter look to his right.
        look = 30 * bump(t, 1.3, 3.7, 0.7) - 22 * bump(t, 5.0, 6.7, 0.6)
        nod = 5 * bump(t, 1.3, 3.7, 0.7) - 3 * bump(t, 5.0, 6.7, 0.6)
        self.trunk(
            rise=0.008 * breath - 0.006 * weight * weight,
            sway=0.024 * weight,
            lean=0.5 * breath,
            arch=-1.8 * breath,
            hips_roll=1.4 * weight,
            hips_yaw=0.8 * weight,
            chest_roll=-0.9 * weight,
        )
        # The blade on the side that holds the weight stands a little higher.
        self.blade('l', rise=0.006 * breath + 0.012 * weight)
        self.blade('r', rise=0.006 * breath - 0.012 * weight)
        self.head(follow=0.35, turn=yaw(look * 0.65) @ pitch(nod + 0.8 * breath), neck_turn=yaw(look * 0.35))
        self.ear('r', 26 * flick(t, 0.85, 0.2))
        self.ear('l', 24 * flick(t, 4.3, 0.2) + 20 * flick(t, 7.05, 0.16) + 22 * flick(t, 7.3, 0.16))
        self.tail_curve(
            t,
            sway=lambda at: 9 * beat(at, 1, 0.45) + 4 * beat(at, 2, 0.1),
            lift=lambda at: 6 * beat(at, 2, 0.3),
            lag=0.16,
            tip=lambda at: 34 * flick(at, 2.2, 0.24) - 28 * flick(at, 2.5, 0.22) + 30 * flick(at, 5.9, 0.24) - 20 * flick(at, 6.2, 0.2),
        )
        for leg in self.legs:
            self.paw(leg)

    def walk_plan(self):
        """
        Where the paws go in a walk. The four take turns a quarter of a cycle
        apart: left hind, left front, right hind, right front. So a hind paw
        lands three quarters of a cycle after the front paw on its side, and
        to land in that paw's print it must land that much ground behind it.
        """
        on_ground = self.setting('walk', 'on_ground', 0.64)
        stride = self.setting('walk', 'stride', 0.62)
        front_middle = self.setting('walk', 'front_middle', 0.5)
        travel = stride / on_ground                    # ground covered in one cycle
        hind_middle = front_middle - 0.75 * travel
        return on_ground, stride, front_middle, hind_middle, travel

    def walk(self, phase):
        on_ground, stride, front_middle, hind_middle, _ = self.walk_plan()
        starts = {'hind_l': 0.0, 'front_l': 0.25, 'hind_r': 0.5, 'front_r': 0.75}
        paws = {}
        for leg, start in starts.items():
            front = leg.startswith('front')
            middle = front_middle if front else hind_middle
            paws[leg] = self.step(
                phase - start, on_ground, middle + stride / 2, middle - stride / 2,
                lift=self.setting('walk', 'lift', 0.13) * (1.0 if front else 0.75),
                # The front paw peels off the ground early and far: without that
                # his short front leg would be pulled straight as the paw leaves,
                # and the elbow would snap.
                heel=40 if front else 34,
                heel_from=0.5 if front else 0.6,
                curl=78 if front else 42,
                toes_up=14 if front else 6,
            )
        # The hips turn toward the hind paw that is forward and the shoulders
        # toward the front one, so the spine bends a little from side to side.
        hips_yaw = -5.0 * wave(phase, 0.0)
        chest_yaw = -4.0 * wave(phase, 0.25)
        self.trunk(
            rise=-0.035 - 0.006 * wave(phase * 2, 0.2),
            sway=0.014 * wave(phase, 0.45),
            hips_yaw=hips_yaw,
            chest_yaw=chest_yaw,
            # A hip drops as its leg swings forward.
            hips_roll=2.4 * wave(phase, 0.82),
            chest_roll=-1.0 * wave(phase, 0.07),
        )
        # Each shoulder blade stands up above the back while its leg carries
        # weight and sinks as that leg swings: one, then the other.
        for side in ('l', 'r'):
            ahead, _, _, weight = paws[f'front_{side}']
            self.blade(side, rise=0.06 * weight - 0.016, tip=-14 * (ahead - front_middle) / stride)
        self.head(follow=0.1, shift=Vector((0, 0, 0.004 * wave(phase * 2, 0.3))))
        self.tail_curve(phase, sway=lambda at: 11 * wave(at, 0.12), lift=lambda at: 4 * wave(at * 2, 0.3), lag=0.07)
        for leg, (ahead, height, tipped, _) in paws.items():
            self.paw(leg, at=ahead, lift=height, toes=tipped, soft=True)

    # The three gaits share one clock, so the game can switch between them in
    # mid stride. A paw's place in its own step is set by the middle of its
    # time on the ground, when it is under the body. The walk fixes those
    # moments; the trot and the gallop are timed to sit as near them as their
    # own orders allow: every paw of the trot is an eighth of a cycle from the
    # walk's, and every paw of the gallop under a third from the trot's.
    def walk_middles(self):
        """When each paw is in the middle of its time on the ground in the walk (shares of the cycle)."""
        on_ground = self.walk_plan()[0]
        return {leg: (start + on_ground / 2) % 1 for leg, start in (('hind_l', 0.0), ('front_l', 0.25), ('hind_r', 0.5), ('front_r', 0.75))}

    def trot_plan(self):
        """Where and when the paws go in a trot: diagonal pairs, left hind with right front, then right hind with left front."""
        on_ground = self.setting('trot', 'on_ground', 0.44)
        stride = self.setting('trot', 'stride', 0.48)
        # The left hind paw is an eighth of a cycle earlier than in the walk,
        # and the left front an eighth later, which brings each diagonal pair together.
        first = self.walk_middles()['hind_l'] - 0.125 - on_ground / 2
        starts = {'hind_l': first % 1, 'front_r': first % 1, 'hind_r': (first + 0.5) % 1, 'front_l': (first + 0.5) % 1}
        return on_ground, stride, stride / on_ground, starts

    def trot(self, phase):
        on_ground, stride, _, starts = self.trot_plan()
        front_middle = self.setting('trot', 'front_middle', 0.46)
        hind_middle = self.setting('trot', 'hind_middle', -0.34)
        paws = {}
        for leg, start in starts.items():
            front = leg.startswith('front')
            middle = front_middle if front else hind_middle
            paws[leg] = self.step(
                phase - start, on_ground, middle + stride / 2, middle - stride / 2,
                lift=self.setting('trot', 'lift', 0.12) * (1.0 if front else 0.8),
                heel=36 if front else 34,
                curl=64 if front else 44,
                toes_up=10 if front else 4,
                heel_from=0.5 if front else 0.6,
            )
        # Time from the moment the first pair (left hind, right front) lands.
        beat = phase - starts['hind_l']
        # The back stays level. The body dips a little as each pair takes the
        # weight and floats between pairs: two small bobs a cycle.
        self.trunk(
            rise=-0.035 + 0.011 * wave(beat * 2, 0.94),
            # The hips turn toward the hind paw that is forward and the
            # shoulders toward the front one. In a trot those are opposite
            # sides, so the spine bends one way, then the other.
            hips_yaw=-3.0 * wave(beat, 0.0),
            chest_yaw=2.5 * wave(beat, 0.0),
            hips_roll=1.4 * wave(beat, 0.72),
            chest_roll=0.8 * wave(beat, 0.22),
        )
        for side in ('l', 'r'):
            ahead, _, _, weight = paws[f'front_{side}']
            self.blade(side, rise=0.05 * weight - 0.012, tip=-12 * (ahead - front_middle) / stride)
        # The head is held where it is and does not bob with the body.
        self.head(follow=0.08)
        # Tail up, with a small sway and a bounce on each beat.
        self.tail_curve(phase, sway=lambda at: 6 * wave(at - starts['hind_l'], 0.15), lift=lambda at: 14 + 4 * wave((at - starts['hind_l']) * 2, 0.1), lag=0.06)
        for leg, (ahead, height, tipped, _) in paws.items():
            self.paw(leg, at=ahead, lift=height, toes=tipped, soft=True)

    def run_plan(self):
        """
        Where and when the paws go in the run: a big cat's gallop, long and
        springy. Each paw lands by itself (the owner's rule), going round the
        body: left hind, right hind, right front, left front. He flies
        stretched out after the hind paws have driven, and flies again
        gathered up after the front ones, hind paws swinging through past
        them. He is in the air for a third of it.
        """
        on_ground = self.setting('run', 'on_ground', 0.2)
        stride = self.setting('run', 'stride', 0.6)
        between = self.setting('run', 'between', 0.13)        # from one paw of a pair landing to the other
        to_front = self.setting('run', 'to_front', 0.5)       # from the first hind paw landing to the first front paw
        after = {'hind_l': 0.0, 'hind_r': between, 'front_r': to_front, 'front_l': to_front + between}
        # When the first hind paw lands: wherever puts the paws nearest their
        # places in the trot (see `walk_middles`), counting the paw furthest from its own.
        trot_on_ground, _, _, trot_starts = self.trot_plan()
        def furthest(first):
            return max(abs(((first + after[leg] + on_ground / 2) - (trot_starts[leg] + trot_on_ground / 2) + 0.5) % 1 - 0.5) for leg in after)
        first = min((i / 200 for i in range(200)), key=furthest)
        return on_ground, stride, stride / on_ground, {leg: (first + wait) % 1 for leg, wait in after.items()}

    def run(self, phase):
        on_ground, stride, _, starts = self.run_plan()
        front_middle = self.setting('run', 'front_middle', 0.5)
        hind_middle = self.setting('run', 'hind_middle', -0.2)
        between = self.setting('run', 'between', 0.13)
        to_front = self.setting('run', 'to_front', 0.5)
        # The second paw of each pair to land is the leading one: it reaches a little further.
        lead = self.setting('run', 'lead', 0.05)
        # Time from the moment the first hind paw lands.
        beat = phase - starts['hind_l']
        paws = {}
        for leg, start in starts.items():
            front = leg.startswith('front')
            middle = (front_middle if front else hind_middle) + (lead if leg in ('hind_r', 'front_l') else 0.0)
            ahead, height, tipped, weight = self.step(
                phase - start, on_ground, middle + stride / 2, middle - stride / 2,
                lift=self.setting('run', 'front_lift' if front else 'hind_lift', 0.34 if front else 0.3),
                heel=34 if front else 48,
                curl=95 if front else 62,
                toes_up=20 if front else 6,
                follow=0.3,
                heel_from=0.4,
                early=-0.3 if front else -0.05,
            )
            # In the long flight the front paws reach out past where they will land, and the hind paws trail
            # behind where they pushed off, before each comes back for the ground: that is what stretches him.
            swing = ((phase - start) % 1 - on_ground) / (1 - on_ground)
            if swing > 0 and front:
                out = flick(swing, 0.42, 0.56)
                ahead += self.setting('run', 'reach', 0.55) * out
                height += self.setting('run', 'reach_up', 0.3) * out
                tipped += 14 * out
            elif swing > 0:
                back = flick(swing, 0.0, 0.42)
                ahead -= self.setting('run', 'trail', 0.3) * back
                height += self.setting('run', 'trail_up', 0.12) * back
            paws[leg] = (ahead, height, tipped, weight)
        # The spine is a spring: curled tight as the legs gather under him,
        # stretched long in the air after the hind legs push.
        stretched = (on_ground + between + to_front) / 2
        curl = wave(beat, stretched + 0.5)
        # He is highest in the middle of each flight, higher in the long one, and lowest over each pair of paws.
        self.trunk(
            rise=self.setting('run', 'rise', -0.062) + self.setting('run', 'bob', 0.075) * wave(beat * 2, stretched * 2) + self.setting('run', 'bound', 0.03) * wave(beat, stretched),
            # He rocks like a see-saw: nose up as the hind legs drive him off, nose down onto his front paws.
            lean=self.setting('run', 'lean', 11.0) * wave(beat, stretched - 0.17),
            arch=self.setting('run', 'round', 3.0) + self.setting('run', 'arch', 27.0) * curl,
            forward=self.setting('run', 'surge', 0.05) * wave(beat, stretched),
            # The body rolls a little onto each paw that lands first: the
            # left hind, then the right front.
            hips_roll=2.4 * wave(beat, 0.08),
            chest_roll=-2.4 * wave(beat, to_front + 0.08),
        )
        for side in ('l', 'r'):
            self.blade(side, rise=0.06 * paws[f'front_{side}'][3] - 0.012)
        # His head goes with his chest a good deal more than in the slower gaits, and his eyes stay ahead.
        self.head(follow=self.setting('run', 'follow', 0.5))
        # The tail streams out behind and whips up and down after his hips.
        self.tail_curve(phase, sway=lambda at: 5 * wave(at - starts['hind_l'], 0.3), lift=lambda at: self.setting('run', 'tail', -88.0) - 30 * wave(at - starts['hind_l'], stretched - 0.05), lag=0.05)
        for leg, (ahead, height, tipped, _) in paws.items():
            self.paw(leg, at=ahead, lift=height, toes=tipped, soft=True)

    @staticmethod
    def footfalls(on_ground, starts):
        """The order the paws land in, and the shares of a cycle with no paw on the ground."""
        order = sorted(starts.items(), key=lambda item: item[1])
        marks = sorted({round(edge % 1, 6) for start in starts.values() for edge in (start, start + on_ground)})
        air = 0.0
        for a, b in zip(marks, marks[1:] + [marks[0] + 1]):
            middle = (a + b) / 2
            if not any((middle - start) % 1 < on_ground for start in starts.values()):
                air += b - a
        return order, air

    def shape(self, s, time=0.0, lag=0.0, tail=None):
        """Poses the whole cat from a few numbers, for the jump, the fall and the landing."""
        self.trunk(rise=s['rise'], lean=s['lean'], arch=s['arch'])
        self.blade('l', rise=s.get('blades', 0.0))
        self.blade('r', rise=s.get('blades', 0.0))
        self.head(follow=s.get('follow', 0.5), turn=pitch(s.get('look', 0.0)))
        for leg in self.legs:
            forward, lift, toes, out = s['front'] if leg.startswith('front') else s['hind']
            self.paw(leg, forward=forward, lift=lift, toes=toes, out=out)
        self.tail_curve(time, sway=lambda at: 0.0, lift=tail if tail else (lambda at: s.get('tail', 0.0)), lag=lag)

    # The jump is one movement from a crouch to the top of the leap and over.
    # The game plays its first part (to JUMP_PUSH) once, quickly, as he leaves
    # the ground, and holds the rest as a pose moved along by his upward speed.
    JUMP_PUSH = 0.2
    JUMP = [
        # Crouched low, hind legs gathered under him, looking where he is going.
        (0.0, dict(rise=-0.25, lean=-2, arch=15, follow=0.6, look=8, front=(0.03, 0, 0, 0), hind=(0.17, 0, 0, 0), tail=-8)),
        (0.09, dict(rise=-0.22, lean=7, arch=12, follow=0.6, look=8, front=(0.05, 0.03, -20, 0), hind=(0.15, 0, 0, 0), tail=-4)),
        # The hind legs drive straight; the front paws are already reaching.
        (0.2, dict(rise=0.07, lean=26, arch=-6, follow=0.6, look=-8, front=(0.2, 0.32, -25, 0), hind=(-0.3, -0.03, -52, 0), tail=-30)),
        # Fully stretched: front paws ahead, hind legs trailing, back long.
        (0.42, dict(rise=0.05, lean=11, arch=-15, follow=0.55, look=-4, front=(0.3, 0.36, 12, 0), hind=(-0.48, 0.12, -66, 0), tail=-115)),
        (0.62, dict(rise=0.04, lean=3, arch=-12, follow=0.55, look=0, front=(0.3, 0.3, 12, 0), hind=(-0.44, 0.14, -60, 0), tail=-120)),
        # Over the top: the front paws start down, the hind legs come under.
        (1.0, dict(rise=0.0, lean=-9, arch=4, follow=0.5, look=5, front=(0.2, 0.08, 10, 0.03), hind=(-0.2, 0.1, -34, 0.04), tail=-90)),
    ]

    def jump(self, phase):
        seconds = 0.6
        self.shape(keyed(self.JUMP, phase), time=phase * seconds, lag=0.035, tail=lambda at: keyed(self.JUMP, max(0.0, at) / seconds)['tail'])

    # The pounce is one movement from the push to the ground, and nothing like
    # the jump: he drops into a crouch with his haunches bunched under him,
    # drives off and flies stretched right out, front legs spread wide with
    # the claws out and his mouth open, then tips over nose down to come down
    # on whatever is under his paws. The game holds it as a pose that follows
    # how far through the leap he is (`pounceShare` in src/view/cat-pose.ts),
    # so the clip's length does not matter.
    POUNCE = [
        (0.0, dict(rise=-0.26, lean=-5, arch=20, follow=0.7, look=10, front=(0.1, 0, 0, 0.03), hind=(0.2, 0, 0, 0.03), tail=10, blades=0.05, jaw=0)),
        (0.1, dict(rise=-0.22, lean=9, arch=16, follow=0.7, look=6, front=(0.18, 0.12, -10, 0.06), hind=(0.16, 0, 0, 0.03), tail=0, blades=0.03, jaw=8)),
        # The hind legs drive straight and the front legs are thrown up and out.
        (0.24, dict(rise=0.06, lean=27, arch=-10, follow=0.6, look=-8, front=(0.5, 0.75, 20, 0.2), hind=(-0.42, -0.02, -55, 0.04), tail=-60, blades=0.0, jaw=26)),
        # Stretched right out, claws spread.
        (0.46, dict(rise=0.06, lean=9, arch=-24, follow=0.6, look=2, front=(0.62, 0.66, 42, 0.3), hind=(-0.68, 0.24, -74, 0.1), tail=-122, blades=0.0, jaw=30)),
        (0.66, dict(rise=0.05, lean=-8, arch=-18, follow=0.6, look=6, front=(0.6, 0.48, 46, 0.28), hind=(-0.62, 0.36, -76, 0.12), tail=-130, blades=0.0, jaw=30)),
        # Over and down: front paws first, haunches high behind.
        (1.0, dict(rise=0.02, lean=-27, arch=-4, follow=0.6, look=16, front=(0.46, 0.12, 34, 0.18), hind=(-0.42, 0.46, -60, 0.1), tail=-70, blades=0.0, jaw=22)),
    ]

    def pounce(self, phase):
        seconds = 0.6
        now = keyed(self.POUNCE, phase)
        self.shape(now, time=phase * seconds, lag=0.03, tail=lambda at: keyed(self.POUNCE, max(0.0, at) / seconds)['tail'])
        self.jaw(now['jaw'])

    # Coming down from a pounce, played once: a heavy landing. The front paws
    # slam down and he sinks right down onto them, his haunches come in after,
    # and he gathers himself up again.
    POUNCE_LAND_SECONDS = 0.55
    POUNCE_LAND = [
        (0.0, dict(rise=-0.08, lean=-20, arch=0, follow=0.6, look=14, front=(0.22, 0, 6, 0.12), hind=(-0.2, 0.34, -50, 0.08), tail=-40, blades=0.05, jaw=20)),
        (0.17, dict(rise=-0.3, lean=-11, arch=8, follow=0.7, look=8, front=(0.22, 0, 0, 0.12), hind=(0.1, 0.12, -20, 0.08), tail=10, blades=0.09, jaw=12)),
        (0.34, dict(rise=-0.34, lean=0, arch=14, follow=0.7, look=4, front=(0.2, 0, 0, 0.1), hind=(0.18, 0, 0, 0.08), tail=36, blades=0.09, jaw=0)),
        (0.55, dict(rise=-0.24, lean=2, arch=10, follow=0.6, look=0, front=(0.12, 0, 0, 0.06), hind=(0.14, 0, 0, 0.05), tail=8, blades=0.05, jaw=0)),
        (1.0, dict(rise=0.0, lean=0, arch=0, follow=0.35, look=0, front=(0.0, 0, 0, 0.0), hind=(0.05, 0, 0, 0.0), tail=0, blades=0.0, jaw=0)),
    ]

    def pounce_land(self, phase):
        seconds = self.POUNCE_LAND_SECONDS
        now = keyed(self.POUNCE_LAND, phase)
        self.shape(now, time=phase * seconds, lag=0.035, tail=lambda at: keyed(self.POUNCE_LAND, max(0.0, at) / seconds)['tail'])
        self.jaw(now['jaw'])

    def falling(self, phase):
        # Dropping: legs reaching down and spread to meet the ground, back a
        # little rounded, tail out behind and working for balance.
        paddle = lambda peak: wave(phase, peak)
        self.trunk(rise=0.0, lean=-6.0 + 1.0 * paddle(0.0), arch=9.0 + 1.5 * paddle(0.25))
        self.blade('l', rise=0.01)
        self.blade('r', rise=0.01)
        self.head(follow=0.45, turn=pitch(4.0))
        self.paw('front_l', forward=0.1 + 0.025 * paddle(0.0), lift=-0.01, toes=12, out=0.07)
        self.paw('front_r', forward=0.1 + 0.025 * paddle(0.5), lift=-0.01, toes=12, out=0.07)
        self.paw('hind_l', forward=-0.14 + 0.03 * paddle(0.3), lift=-0.035, toes=-28, out=0.09)
        self.paw('hind_r', forward=-0.14 + 0.03 * paddle(0.8), lift=-0.035, toes=-28, out=0.09)
        self.tail_curve(phase, sway=lambda at: 12 * wave(at, 0.0), lift=lambda at: -92 + 12 * wave(at, 0.25), lag=0.09)

    # The landing, played once as he touches down.
    LANDING_SECONDS = 0.6
    LANDING = [
        # Front paws take the ground first, hind paws still in the air.
        (0.0, dict(rise=-0.025, lean=-13, arch=6, follow=0.5, look=6, front=(0.0, 0, 6, 0.0), hind=(0.02, 0.14, -26, 0.0), tail=-44, blades=0.02)),
        # Hind paws down.
        (0.15, dict(rise=-0.06, lean=-7, arch=8, follow=0.5, look=4, front=(0.0, 0, 0, 0.0), hind=(0.05, 0, 0, 0.0), tail=-30, blades=0.045)),
        # The body sinks between the shoulders to take the drop.
        (0.36, dict(rise=-0.25, lean=-2, arch=11, follow=0.45, look=0, front=(0.0, 0, 0, 0.0), hind=(0.05, 0, 0, 0.0), tail=14, blades=0.06)),
        # And stands again.
        (0.72, dict(rise=-0.02, lean=0.5, arch=2, follow=0.4, look=0, front=(0.0, 0, 0, 0.0), hind=(0.05, 0, 0, 0.0), tail=-6, blades=0.0)),
        (1.0, dict(rise=0.0, lean=0, arch=0, follow=0.35, look=0, front=(0.0, 0, 0, 0.0), hind=(0.05, 0, 0, 0.0), tail=0, blades=0.0)),
    ]

    def landing(self, phase):
        seconds = self.LANDING_SECONDS
        self.shape(keyed(self.LANDING, phase), time=phase * seconds, lag=0.04, tail=lambda at: keyed(self.LANDING, max(0.0, at) / seconds)['tail'])

    # ----- Swimming (milestone eight) -----

    def paddle(self, phase):
        """
        The dog-paddle, at the surface. The body is tipped nose up with the
        head held high out of the water. The front paws work in turn in tight
        circles under the chest, reaching forward high and pulling down and
        back, and the hind legs kick back in turn, slower and lower. The tail
        streams out behind and swings a little to steady him.
        """
        bob = wave(phase * 2, 0.0)
        self.trunk(rise=0.015 * bob, lean=16 + 1.5 * bob, arch=-4, hips_roll=2 * wave(phase, 0.0), chest_roll=-2 * wave(phase, 0.0))
        self.blade('l', rise=0.03 * max(0.0, wave(phase, 0.0)))
        self.blade('r', rise=0.03 * max(0.0, wave(phase, 0.5)))
        self.head(follow=0.2, turn=pitch(-14 + 2 * bob), shift=Vector((0, 0, 0.04)))
        for leg, offset in (('front_l', 0.0), ('front_r', 0.5)):
            a = (phase + offset) * 2 * math.pi
            # A circle: forward and up, then down and back under the chest.
            self.paw(leg, forward=0.24 + 0.17 * math.cos(a), lift=0.26 + 0.13 * math.sin(a), toes=-25 + 35 * math.sin(a), out=0.03)
        for leg, offset in (('hind_l', 0.25), ('hind_r', 0.75)):
            a = (phase + offset) * 2 * math.pi
            self.paw(leg, forward=-0.16 + 0.1 * math.cos(a), lift=0.08 + 0.05 * math.sin(a), toes=-40 + 15 * math.cos(a), out=0.05)
        self.tail_curve(phase, sway=lambda at: 14 * wave(at, 0.0), lift=lambda at: -105 + 6 * wave(at * 2, 0.25), lag=0.06)

    def underwater(self, phase):
        """
        Swimming underwater: long and level, head forward along the body. The
        front legs reach ahead together and sweep back along his sides, the
        hind legs kick back together half a stroke later, and the body flexes
        with each push while the tail waves behind like a rudder.
        """
        a = phase * 2 * math.pi
        sweep = math.cos(a)
        kick = math.cos(a - math.pi * 0.6)
        self.trunk(rise=0.01 * math.sin(a), lean=-2 + 3 * math.sin(a), arch=-10 + 6 * kick)
        self.blade('l', rise=0.03 * max(0.0, sweep))
        self.blade('r', rise=0.03 * max(0.0, sweep))
        self.head(follow=0.55, turn=pitch(-6))
        for leg in ('front_l', 'front_r'):
            self.paw(leg, forward=0.14 + 0.16 * sweep, lift=0.12 + 0.06 * math.sin(a), toes=-30 + 25 * sweep, out=0.04 + 0.04 * max(0.0, -sweep))
        for leg in ('hind_l', 'hind_r'):
            self.paw(leg, forward=-0.3 + 0.14 * kick, lift=0.12 + 0.03 * math.sin(a), toes=-60 + 20 * kick, out=0.05)
        self.tail_curve(phase, sway=lambda at: 22 * wave(at, 0.0), lift=lambda at: -120 + 4 * wave(at, 0.3), lag=0.08)

    SHAKE_SECONDS = 1.3

    def shake(self, phase):
        """
        The shake-off, after climbing out. Standing with his paws planted and
        a little lower, he twists fast about his own length, about seven times
        a second: it starts at the head, runs back over the shoulders to the
        hips and down the tail, and dies away. His ears flap with it.
        """
        t = phase * self.SHAKE_SECONDS
        rate = 7.0
        envelope = lambda start: bump(t, start, start + 0.85, 0.25)
        twist = lambda start, peak: peak * envelope(start) * math.sin(2 * math.pi * rate * (t - start))
        head_roll = twist(0.0, 26)
        chest = twist(0.08, 18)
        hips = twist(0.18, 12)
        self.trunk(rise=-0.06 * bump(t, 0.0, 1.05, 0.25), lean=-1, arch=4 * bump(t, 0.0, 1.05, 0.3), chest_roll=chest, hips_roll=hips, chest_yaw=chest * 0.3, hips_yaw=-hips * 0.3)
        self.head(follow=0.6, turn=roll(head_roll) @ pitch(6 * envelope(0.0)))
        for leg in self.legs:
            self.paw(leg, forward=0.03 if leg.startswith('hind') else 0.0, out=0.03)
        self.ear('l', flick=30 * abs(math.sin(2 * math.pi * rate * t)) * envelope(0.0))
        self.ear('r', flick=30 * abs(math.cos(2 * math.pi * rate * t)) * envelope(0.0))
        self.tail_curve(t, sway=lambda at: 35 * envelope(0.3) * math.sin(2 * math.pi * rate * (at - 0.3)), lift=lambda at: -20, lag=0.025)

    def jaw(self, open_degrees):
        """Opens the lower jaw by `open_degrees`, for a character whose guide gives it one."""
        if 'jaw' in {b.name for b in self.armature.data.bones}:
            self.poser.place('jaw', turn=pitch(-open_degrees))

    # ----- Rope swings (milestone nine) -----
    #
    # He catches a rope in his teeth and hangs from it. The game turns his
    # whole body nose up by ROPE_TILT degrees while he hangs (src/view/ropes.ts
    # has the same number), and puts the tip of his jaw on the rope; these
    # clips pose him in his own body's frame, so "down" for a dangling leg is
    # mostly back toward his tail.

    ROPE_TILT = 70.0

    def hanging_down(self, tilt):
        """Which way is down, in the body's own frame, when it is turned nose up by `tilt` degrees."""
        a = math.radians(tilt)
        return Vector((0.0, math.sin(a), -math.cos(a)))

    def dangle(self, leg, down, reach=0.9, ahead=0.0, toes=-35.0):
        """Lets a leg hang toward `down` at `reach` of its length, its paw `ahead` metres toward the belly side of that line."""
        upper, lower, paw = self.legs[leg]
        p = self.poser
        top = p.head(upper)
        length = (p.rest_head(lower) - p.rest_head(upper)).length + (p.rest_head(paw) - p.rest_head(lower)).length
        belly = Vector((0.0, -1.0, 0.0)) - down * down.dot(Vector((0.0, -1.0, 0.0)))
        if belly.length > 1e-4:
            belly.normalize()
        p.reach(upper, lower, paw, top + down * length * reach + belly * ahead, toes, planted=False, soft=True)

    def hang_pose(self, time, swing=0.0, kick=0.0, bite=0.0, look=22.0):
        """
        Hanging from his teeth. `swing` (-1 to 1) is where the swing is: his
        legs and tail trail a little behind it. `kick` draws the hind legs up,
        `bite` opens the jaw by that many degrees, `look` tips his head up so
        his jaw meets the rope.
        """
        down = self.hanging_down(self.ROPE_TILT)
        self.trunk(arch=-4 + 3 * swing, lean=0.0)
        self.blade('l', rise=0.04)
        self.blade('r', rise=0.04)
        self.head(follow=1.0, turn=pitch(look))
        self.jaw(bite)
        self.ear('l', flick=10)
        self.ear('r', flick=10)
        for leg in ('front_l', 'front_r'):
            self.dangle(leg, down, reach=0.86, ahead=0.06 + 0.05 * swing, toes=-30)
        for side, leg in ((1, 'hind_l'), (-1, 'hind_r')):
            self.dangle(leg, down, reach=0.9 - 0.25 * kick, ahead=0.04 + 0.06 * swing + 0.12 * kick, toes=-45)
        self.tail_curve(time, sway=lambda at: 10 * math.sin(TAU * at / 1.6), lift=lambda at: -100 - 10 * swing, lag=0.08)

    REACH_SECONDS = 0.4

    def rope_reach(self, phase):
        """
        Reaching for a rope in mid-air: stretched long, head up and jaws wide,
        front paws reaching up beside his head. The game plays it once as a
        rope comes near and holds its last pose.
        """
        e = smoothstep(phase)
        self.trunk(rise=0.04 * e, lean=18 * e, arch=-10 * e)
        self.blade('l', rise=0.05 * e)
        self.blade('r', rise=0.05 * e)
        self.head(follow=0.8, turn=pitch(30 * e))
        self.jaw(34 * e)
        self.ear('l', flick=20 * e)
        self.ear('r', flick=20 * e)
        for leg in ('front_l', 'front_r'):
            self.paw(leg, forward=0.32 * e, lift=0.45 * e, toes=20 * e, out=0.04)
        for leg in ('hind_l', 'hind_r'):
            self.paw(leg, forward=-0.35 * e, lift=0.12 * e, toes=-55 * e, out=0.03)
        self.tail_curve(phase * self.REACH_SECONDS, sway=lambda at: 0.0, lift=lambda at: -110 * smoothstep(max(0.0, at) / self.REACH_SECONDS), lag=0.04)

    CATCH_SECONDS = 0.45

    def rope_catch(self, phase):
        """
        The catch: his jaws snap shut on the rope in the first fifth of the
        clip, his head jerks with the weight, and his body swings in under
        it to hang. It starts from the reach and ends on the hang.
        """
        t = phase * self.CATCH_SECONDS
        bite = keyed([(0.0, 34.0), (0.18, 0.0), (1.0, 0.0)], phase)
        jolt = keyed([(0.0, 0.0), (0.2, 1.0), (0.55, -0.4), (1.0, 0.0)], phase)
        settle = smoothstep(phase / 0.8)
        down = self.hanging_down(self.ROPE_TILT * (0.4 + 0.6 * settle))
        self.trunk(arch=-10 + 6 * settle + 6 * jolt, lean=18 * (1 - settle))
        self.blade('l', rise=0.05)
        self.blade('r', rise=0.05)
        self.head(follow=1.0, turn=pitch(30 - 8 * settle + 6 * jolt))
        self.jaw(bite)
        self.ear('l', flick=20 - 10 * settle)
        self.ear('r', flick=20 - 10 * settle)
        for leg in ('front_l', 'front_r'):
            self.dangle(leg, down, reach=0.86, ahead=0.06 + 0.12 * (1 - settle) + 0.08 * jolt, toes=-30)
        for leg in ('hind_l', 'hind_r'):
            self.dangle(leg, down, reach=0.9, ahead=0.04 - 0.1 * jolt, toes=-45)
        self.tail_curve(t, sway=lambda at: 0.0, lift=lambda at: -110 + 20 * keyed([(0.0, 0.0), (0.25, 1.0), (1.0, 0.0)], min(1.0, max(0.0, at / self.CATCH_SECONDS))), lag=0.05)

    HANG_SECONDS = 1.6

    def rope_hang(self, phase):
        """Hanging on: a slow breath of movement in the legs and tail, so he is never a stuffed toy. The game swings him."""
        a = TAU * phase
        self.hang_pose(phase * self.HANG_SECONDS, swing=0.3 * math.sin(a), kick=0.15 * (1 + math.sin(a + 1.2)) / 2)

    RELEASE_SECONDS = 0.5

    def rope_release(self, phase):
        """
        Letting go: his jaws open in the first tenth, he flings his head and
        front paws forward and up and kicks off with his hind legs, ending
        stretched out the way his jump is over the top.
        """
        t = phase * self.RELEASE_SECONDS
        open_ = keyed([(0.0, 0.0), (0.12, 30.0), (0.5, 12.0), (1.0, 0.0)], phase)
        e = smoothstep(phase / 0.7)
        down = self.hanging_down(self.ROPE_TILT * (1 - e))
        self.trunk(rise=0.03 * e, lean=12 * e, arch=-12 * e)
        self.blade('l', rise=0.04)
        self.blade('r', rise=0.04)
        self.head(follow=1.0 - 0.4 * e, turn=pitch(22 - 18 * e))
        self.jaw(open_)
        if e < 0.5:
            for leg in ('front_l', 'front_r'):
                self.dangle(leg, down, reach=0.86, ahead=0.06 + 0.3 * e, toes=-30)
            for leg in ('hind_l', 'hind_r'):
                self.dangle(leg, down, reach=0.9 - 0.4 * e, ahead=0.04 + 0.2 * e, toes=-45)
        else:
            k = (e - 0.5) / 0.5
            for leg in ('front_l', 'front_r'):
                self.paw(leg, forward=0.3 * k, lift=0.36 * k, toes=12 * k, out=0.03)
            for leg in ('hind_l', 'hind_r'):
                self.paw(leg, forward=-0.48 * k, lift=0.12 * k, toes=-66 * k, out=0.03)
        self.tail_curve(t, sway=lambda at: 0.0, lift=lambda at: -105 - 10 * smoothstep(max(0.0, at) / self.RELEASE_SECONDS), lag=0.05)

    # ----- Fishing (milestone eleven) -----
    #
    # He holds the rod in his jaws: its butt is clamped in his mouth and it
    # points out ahead of him and up (the game and the preview page draw it
    # from his jaw, `grips` in the guide). So he fishes with his head and his
    # whole body: a toss of the head to cast, a braced tug of war to reel, and
    # a fling that lands the fish on the boards in front of him.

    def fishing_pose(self, s, time, lash=0.0, lash_rate=1.0):
        """Poses the whole cat from a few numbers, for the fishing clips. His paws stay where they stand; `lash` swings his tail."""
        self.trunk(rise=s['rise'], forward=s['forward'], lean=s['lean'], arch=s['arch'], chest_yaw=s.get('chest', 0.0), hips_yaw=-0.4 * s.get('chest', 0.0))
        self.blade('l', rise=s.get('blades', 0.0))
        self.blade('r', rise=s.get('blades', 0.0))
        self.head(follow=s.get('follow', 0.85), turn=yaw(s.get('turn', 0.0)) @ pitch(s['look']), neck_turn=yaw(0.4 * s.get('turn', 0.0)))
        self.jaw(s['jaw'])
        self.ear('l', flick=s.get('ears', 0.0))
        self.ear('r', flick=s.get('ears', 0.0))
        for leg in self.legs:
            self.paw(leg, forward=s['front'] if leg.startswith('front') else s['hind'], out=s.get('out', 0.0))
        self.tail_curve(time, sway=lambda at: lash * math.sin(TAU * at * lash_rate), lift=lambda at: s['tail'], lag=0.07)

    # The jaws are held this far open on the rod.
    ROD_BITE = 9.0

    # The cast: he draws his head up and back over his right shoulder, sinking
    # onto his haunches, then whips it forward and down, and settles with the
    # rod pointing out over the water.
    FISH_CAST_SECONDS = 1.4
    FISH_CAST = [
        (0.0, dict(rise=0.0, forward=0.0, lean=0, arch=0, look=6, turn=0, chest=0, jaw=ROD_BITE, tail=10, front=0.0, hind=0.0, ears=0)),
        (0.36, dict(rise=-0.1, forward=-0.03, lean=5, arch=6, look=40, turn=-26, chest=-8, jaw=ROD_BITE, tail=-10, front=0.0, hind=0.0, ears=14)),
        (0.44, dict(rise=-0.1, forward=-0.03, lean=5, arch=6, look=42, turn=-26, chest=-8, jaw=ROD_BITE, tail=-10, front=0.0, hind=0.0, ears=14)),
        (0.6, dict(rise=-0.1, forward=0.06, lean=-5, arch=-2, look=-18, turn=4, chest=3, jaw=ROD_BITE, tail=40, front=0.0, hind=0.0, ears=24)),
        (0.78, dict(rise=-0.05, forward=0.03, lean=-3, arch=0, look=-4, turn=0, chest=0, jaw=ROD_BITE, tail=25, front=0.0, hind=0.0, ears=6)),
        (1.0, dict(rise=0.0, forward=0.0, lean=0, arch=0, look=8, turn=0, chest=0, jaw=ROD_BITE, tail=12, front=0.0, hind=0.0, ears=0)),
    ]

    def fish_cast(self, phase):
        self.fishing_pose(keyed(self.FISH_CAST, phase), phase * self.FISH_CAST_SECONDS)

    # Reeling: a tug of war. He is braced low, and the fish hauls his head down and to each side while he heaves
    # it back up, twice a loop. His tail lashes the whole time.
    FISH_REEL_SECONDS = 2.4

    def fish_reel(self, phase):
        pull = 0.5 - 0.5 * math.cos(TAU * phase * 2)      # the fish hauls, twice a loop
        swing = math.sin(TAU * phase)                    # and drags to one side, then the other
        self.fishing_pose(
            dict(
                rise=-0.16 - 0.03 * pull, forward=-0.05 + 0.05 * pull, lean=3 - 5 * pull, arch=8 - 5 * pull,
                look=14 - 20 * pull, turn=13 * swing, chest=6 * swing, jaw=self.ROD_BITE, tail=-25, blades=0.03 * pull,
                front=0.0, hind=0.0, out=0.03, ears=18 + 8 * pull,
            ),
            phase * self.FISH_REEL_SECONDS, lash=38, lash_rate=2 / self.FISH_REEL_SECONDS,
        )

    # Landed: one great heave of his head flings the fish out of the water and
    # onto the boards in front of him. He lets the rod fall, watches the fish
    # land, then stands over it as tall as he can and roars.
    FISH_SHOW_SECONDS = 2.6
    FISH_SHOW = [
        (0.0, dict(rise=-0.16, forward=-0.05, lean=3, arch=8, look=14, turn=0, jaw=ROD_BITE, tail=-25, front=0.0, hind=0.0, out=0.03, ears=18)),
        (0.14, dict(rise=-0.13, forward=-0.05, lean=6, arch=-2, look=50, turn=0, jaw=ROD_BITE, tail=30, front=0.0, hind=0.0, out=0.03, ears=26)),
        # His jaws are wide open by the time the rod leaves them.
        (0.2, dict(rise=-0.13, forward=-0.05, lean=6, arch=-2, look=50, turn=0, jaw=34, tail=30, front=0.0, hind=0.0, out=0.03, ears=26)),
        (0.3, dict(rise=-0.06, forward=-0.03, lean=4, arch=0, look=20, turn=-8, jaw=30, tail=40, front=0.0, hind=0.0, out=0.02, ears=10)),
        (0.46, dict(rise=-0.08, forward=0.03, lean=-4, arch=3, look=-26, turn=0, jaw=4, tail=20, front=0.0, hind=0.0, out=0.0, ears=0)),
        (0.62, dict(rise=-0.03, forward=0.02, lean=1, arch=-5, look=14, turn=0, jaw=0, tail=60, front=0.0, hind=0.0, out=0.0, ears=0)),
        (0.76, dict(rise=-0.03, forward=0.02, lean=1, arch=-7, look=34, turn=0, jaw=34, tail=75, front=0.0, hind=0.0, out=0.0, ears=22)),
        (0.9, dict(rise=-0.03, forward=0.02, lean=1, arch=-7, look=32, turn=0, jaw=30, tail=75, front=0.0, hind=0.0, out=0.0, ears=22)),
        (1.0, dict(rise=-0.02, forward=0.01, lean=1, arch=-4, look=14, turn=0, jaw=0, tail=65, front=0.0, hind=0.0, out=0.0, ears=4)),
    ]

    def fish_show(self, phase):
        self.fishing_pose(keyed(self.FISH_SHOW, phase), phase * self.FISH_SHOW_SECONDS, lash=14 * smoothstep((phase - 0.5) / 0.2), lash_rate=1.2)

    # ----- Claw Slash (milestone eleven, part two) -----
    #
    # His new move: he rears a little off his front paws and swipes his right
    # forepaw across in front of him, from high on his right to low on his
    # left. The game's camera is behind and above him, so the paw goes up
    # beside his shoulder where it shows, and the whole chest swings with it.
    # The game sends the three claw marks off as the swipe crosses his middle.
    # It starts and ends in the idle clip's first pose, so it blends from
    # standing and back. The numbers a guide may change are in its "clips"
    # under "claw_slash": seconds; rear (degrees the chest comes up); raised,
    # across and low (the paw at the top of the wind-up, crossing his middle,
    # and at the end of the swipe, each [metres ahead, up, out to his right]
    # of where the paw stands); and wound, struck and down (seconds in: the
    # paw is drawn back, the swipe is done, he is back on four paws).
    CLAW_SLASH_SECONDS = 0.5

    def claw_slash(self, phase):
        seconds = self.setting('claw_slash', 'seconds', self.CLAW_SLASH_SECONDS)
        wound = self.setting('claw_slash', 'wound', 0.08) / seconds
        struck = self.setting('claw_slash', 'struck', 0.22) / seconds
        down = self.setting('claw_slash', 'down', 0.5) / seconds
        rear = self.setting('claw_slash', 'rear', 19.0)
        raised = self.setting('claw_slash', 'raised', [0.05, 0.75, 0.4])
        across = self.setting('claw_slash', 'across', [0.55, 0.62, -0.25])
        low = self.setting('claw_slash', 'low', [0.3, 0.32, -0.82])
        middle = (wound + struck) / 2
        # Standing still from `down` to the end, when the clip is longer than the move.
        rest = [(1.0, 0.0)] if down < 1.0 else []
        # Standing as the idle clip does at its start.
        idle_seconds = self.setting('idle', 'seconds', 8.0)
        beat = lambda at, rate, peak=0.0: wave(at / idle_seconds * rate, peak)
        breath, weight = beat(0.0, 2, 0.15), beat(0.0, 1, 0.2)
        # How far he is reared up: up with the wind-up, held through the swipe, and down after it.
        up = keyed([(0.0, 0.0), (wound, 0.85), (middle, 1.0), (struck, 0.9), (down, 0.0)] + rest, phase)
        # The chest swings to his right as the paw draws back, and through to his left with the swipe.
        swing = keyed([(0.0, 0.0), (wound, -1.0), (struck, 1.0), (down, 0.0)] + rest, phase)
        self.trunk(
            rise=0.008 * breath - 0.006 * weight * weight + 0.03 * up,
            sway=0.024 * weight,
            forward=0.05 * max(0.0, swing) * up,
            lean=0.5 * breath + rear * up,
            arch=-1.8 * breath - 6.0 * up,
            hips_roll=1.4 * weight,
            hips_yaw=0.8 * weight + 4.0 * swing,
            chest_roll=-0.9 * weight - 12.0 * swing,
            chest_yaw=26.0 * swing,
        )
        self.blade('l', rise=0.006 * breath + 0.012 * weight)
        self.blade('r', rise=0.006 * breath - 0.012 * weight + 0.04 * up)
        # He keeps his eyes on what he is striking, and snarls.
        self.head(follow=0.35 + 0.45 * up, turn=yaw(6.0 * swing) @ pitch(0.8 * breath - 10.0 * up))
        self.jaw(10.0 * bump(phase, wound * 0.5, struck + 0.15, 0.1))
        self.ear('l', 26 * up)
        self.ear('r', 26 * up)
        self.tail_curve(
            0.0,
            sway=lambda at: 9 * beat(at, 1, 0.45) + 4 * beat(at, 2, 0.1) - 30 * swing,
            lift=lambda at: 6 * beat(at, 2, 0.3) + 25 * up,
            lag=0.16,
            tip=lambda at: 0.0,
        )
        # The right forepaw: up beside his shoulder, across in front of him, down on his left, and home.
        path = [(0.0, [0.0, 0.0, 0.0]), (wound, raised), (middle, across), (struck, low), (down, [0.0, 0.0, 0.0])] + ([(1.0, [0.0, 0.0, 0.0])] if down < 1.0 else [])
        ahead, lift, out = (flowing([(time, place[i]) for time, place in path], phase) for i in range(3))
        toes = keyed([(0.0, 0.0), (wound, -50.0), (middle, 10.0), (struck, 25.0), (down, 0.0)] + rest, phase)
        self.paw('front_r', forward=ahead, lift=max(0.0, lift), out=out, toes=toes, soft=True)
        # The left forepaw comes just off the ground while he is up, and hangs.
        self.paw('front_l', forward=0.04 * up, lift=0.07 * up, toes=-18.0 * up, soft=True)
        for leg in ('hind_l', 'hind_r'):
            self.paw(leg)

    # Clips in which a paw on the ground may be asked for more than its leg's length.
    # In the water no paw is on the ground.
    stretched = ('jump', 'falling', 'pounce', 'paddle', 'underwater', 'rope_reach', 'rope_catch', 'rope_hang', 'rope_release', 'claw_slash')

    def clips(self):
        """Every clip: its name, the function that poses it, and how long it lasts in seconds."""
        return [
            ('idle', self.idle, self.setting('idle', 'seconds', 8.0)),
            ('walk', self.walk, self.setting('walk', 'seconds', 0.8)),
            ('trot', self.trot, self.setting('trot', 'seconds', 0.4)),
            ('run', self.run, self.setting('run', 'seconds', 0.55)),
            ('jump', self.jump, 0.6),
            ('falling', self.falling, 1.0),
            ('landing', self.landing, self.LANDING_SECONDS),
            ('pounce', self.pounce, 0.6),
            ('pounce_land', self.pounce_land, self.POUNCE_LAND_SECONDS),
            ('paddle', self.paddle, self.setting('paddle', 'seconds', 0.6)),
            ('underwater', self.underwater, self.setting('underwater', 'seconds', 0.9)),
            ('shake', self.shake, self.SHAKE_SECONDS),
            ('rope_reach', self.rope_reach, self.REACH_SECONDS),
            ('rope_catch', self.rope_catch, self.CATCH_SECONDS),
            ('rope_hang', self.rope_hang, self.HANG_SECONDS),
            ('rope_release', self.rope_release, self.RELEASE_SECONDS),
            ('fish_cast', self.fish_cast, self.FISH_CAST_SECONDS),
            ('fish_reel', self.fish_reel, self.FISH_REEL_SECONDS),
            ('fish_show', self.fish_show, self.FISH_SHOW_SECONDS),
            ('claw_slash', self.claw_slash, self.setting('claw_slash', 'seconds', self.CLAW_SLASH_SECONDS)),
        ]

    def report(self, lasts):
        """Prints what the game needs to know about the gaits: speeds, and when each paw lands."""
        on_ground, stride, front_middle, hind_middle, travel = self.walk_plan()
        say(f"walk: {travel:.2f} m of ground a cycle, {travel / lasts['walk']:.2f} m a second. Front paws work from {front_middle + stride / 2:.2f} to {front_middle - stride / 2:.2f} m ahead of the middle, hind paws from {hind_middle + stride / 2:.2f} to {hind_middle - stride / 2:.2f}: each hind paw lands in the print of the front paw on its side")
        names = {'hind_l': 'left hind', 'hind_r': 'right hind', 'front_l': 'left front', 'front_r': 'right front'}
        for name, plan in (('trot', self.trot_plan()), ('run', self.run_plan())):
            on_ground, _, travel, starts = plan
            seconds = lasts[name]
            order, air = self.footfalls(on_ground, starts)
            landings = ', '.join(f"{names[leg]} at {start:.2f}" for leg, start in order)
            say(f"{name}: {travel:.2f} m of ground a cycle, {travel / seconds:.2f} m a second. Paws land: {landings} of the cycle, each down for {on_ground:.2f} of it. No paw is down for {air:.2f} of it")

    def write(self):
        """Writes every clip into Blender, each on its own track so it is saved as its own animation."""
        armature = self.armature
        armature.animation_data_create()
        lasts = {}
        for name, pose, seconds in self.clips():
            action = bpy.data.actions.new(name)
            armature.animation_data.action = action
            frames = max(1, round(seconds * FPS))
            # A clip is a whole number of frames long.
            seconds = lasts[name] = frames / FPS
            self.poser.short = 0.0
            for frame in range(frames + 1):
                self.poser.frame = frame
                self.poser.begin()
                pose(frame / frames)
                self.poser.key(frame)
            for curve in curves_of(action):
                for point in curve.keyframe_points:
                    point.interpolation = 'LINEAR'
            armature.animation_data.action = None
            track = armature.animation_data.nla_tracks.new()
            track.name = name
            track.strips.new(name, 0, action)
            say(f"clip {name}: {seconds:.2f} s")
            # A paw on the ground asked to go further than its leg is long would not
            # be where the clip put it. (In the air a leg may stretch right out.)
            if name not in self.stretched and self.poser.short > 0.002:
                raise SystemExit(f"In the {name} clip a paw on the ground ({self.poser.short_where}) is asked to reach {self.poser.short * 100:.1f} cm further than its leg is long. Shorten the stride or move the paws' path (see the guide's \"clips\").")
        self.report(lasts)
        # Leave the skeleton at rest.
        for bone in armature.pose.bones:
            bone.location = (0, 0, 0)
            bone.rotation_quaternion = (1, 0, 0, 0)


class MarmotScout(Quadruped):
    """
    The marmot scout's clips, one for each thing it does in the game (its
    behaviour is Caputo Mountain's): it watches on all fours, shuffles toward
    or away from a hero, rears up with an acorn as a warning, throws, stands
    winded after a throw, hops back out of the way, flinches when struck, and
    goes over on its back when beaten. A guide picks these with
    "character": "marmot". Its front legs are its arms.
    """

    stretched = ('hop',)

    # A whole-body pose in a few numbers. Each paw is (forward, lift, toes,
    # out), as `paw` takes them; fl is the front left paw, hr the hind right.
    DOWN = (0.0, 0.0, 0.0, 0.0)
    ALERT = dict(rise=0.0, lean=0.0, arch=0.0, roll=0.0, follow=0.4, look=0.0, drop=0.0, fl=DOWN, fr=DOWN, hl=DOWN, hr=DOWN, tail=0.0, ears=0.0)
    # Up on its hind legs, right arm back over the shoulder with the acorn,
    # left paw at its chest.
    REARED = dict(ALERT, rise=-0.05, lean=50.0, arch=-6.0, follow=1.0, look=-46.0, fl=(-0.44, 0.7, -30.0, -0.1), fr=(-0.86, 1.3, -25.0, 0.06), tail=-16.0, ears=10.0)
    # Head hung, back rounded, sagging over its front paws.
    WINDED = dict(ALERT, rise=-0.08, lean=-7.0, arch=9.0, follow=1.0, look=-20.0, drop=-0.05, tail=-22.0, ears=22.0)

    def stance(self, s, time=0.0, tail_sway=None, turn=0.0):
        """Poses the whole marmot from one of the dicts above."""
        self.trunk(rise=s['rise'], lean=s['lean'], arch=s['arch'], hips_roll=s['roll'], chest_roll=s['roll'])
        self.head(follow=s['follow'], turn=yaw(turn) @ pitch(s['look']), neck_turn=yaw(turn * 0.4), shift=Vector((0, 0, s['drop'])))
        self.ear('l', s['ears'])
        self.ear('r', s['ears'])
        for leg, key in (('front_l', 'fl'), ('front_r', 'fr'), ('hind_l', 'hl'), ('hind_r', 'hr')):
            forward, lift, toes, out = s[key]
            self.paw(leg, forward=forward, lift=lift, toes=toes, out=out)
        self.tail_curve(time, sway=tail_sway or (lambda at: 0.0), lift=lambda at: s['tail'], lag=0.05)

    def idle(self, phase):
        # On watch: breathing, sniffing the air, a look to each side, ears and tail twitching.
        seconds = 4.0
        t = phase * seconds
        breath = wave(phase * 3, 0.1)
        look = 26 * bump(t, 0.6, 1.7, 0.35) - 22 * bump(t, 2.3, 3.3, 0.35)
        sniff = 5 * flick(t, 0.2, 0.18) + 5 * flick(t, 0.42, 0.18) + 4 * flick(t, 1.9, 0.16) + 4 * flick(t, 2.1, 0.16)
        s = dict(self.ALERT, rise=0.008 * breath, arch=-1.5 * breath, look=sniff + 1.0 * breath, ears=18 * flick(t, 1.2, 0.18) + 16 * flick(t, 3.5, 0.18))
        self.stance(s, t, tail_sway=lambda at: 10 * flick(at, 0.9, 0.3) - 9 * flick(at, 2.8, 0.3), turn=look)

    def walk_plan(self):
        on_ground = 0.62
        stride = self.setting('walk', 'stride', 0.16)
        return on_ground, stride, stride / on_ground

    def walk(self, phase):
        # A low shuffle in diagonal pairs, rocking from side to side.
        on_ground, stride, _ = self.walk_plan()
        starts = {'hind_l': 0.0, 'front_r': 0.06, 'hind_r': 0.5, 'front_l': 0.56}
        for leg, start in starts.items():
            front = leg.startswith('front')
            middle = -self.toe[leg].y - (0.09 if front else 0.0)
            ahead, height, tipped, _ = self.step(phase - start, on_ground, middle + stride / 2, middle - stride / 2,
                                                 lift=0.08 if front else 0.06, heel=24, curl=30, toes_up=8)
            self.paw(leg, at=ahead, lift=height, toes=tipped, soft=True)
        self.trunk(rise=-0.07 - 0.008 * wave(phase * 2, 0.25), sway=0.015 * wave(phase, 0.3),
                   hips_roll=4.0 * wave(phase, 0.3), chest_roll=-2.5 * wave(phase, 0.3),
                   hips_yaw=-4.0 * wave(phase, 0.0), chest_yaw=3.0 * wave(phase, 0.0))
        self.head(follow=0.3)
        self.ear('l')
        self.ear('r')
        self.tail_curve(phase, sway=lambda at: 12 * wave(at, 0.15), lift=lambda at: 0.0, lag=0.06)

    def warning(self, phase):
        # Rears up with the acorn, then holds it there, arm trembling, until the throw.
        s = keyed([(0.0, self.ALERT), (0.16, dict(self.ALERT, rise=-0.07, arch=8.0, look=6.0)), (0.5, self.REARED), (1.0, self.REARED)], phase)
        held = smoothstep((phase - 0.5) / 0.1)
        shake = 0.02 * held * wave(phase * 9)
        forward, lift, toes, out = s['fr']
        s = dict(s, fr=(forward - shake, lift + shake, toes, out), lean=s['lean'] + 1.2 * held * wave(phase * 4.5))
        self.stance(s, phase)

    def throw(self, phase):
        # The arm whips over and forward, the acorn leaves at the top, and it drops back onto all fours.
        s = keyed([
            (0.0, self.REARED),
            # The acorn leaves the paw here.
            (0.2, dict(self.REARED, lean=38.0, look=-28.0, fr=(-0.2, 1.0, 5.0, 0.0), fl=(-0.5, 0.5, -30.0, -0.06), tail=-6.0)),
            (0.42, dict(self.REARED, rise=-0.03, lean=20.0, look=-14.0, fr=(-0.02, 0.5, 10.0, 0.0), fl=(-0.3, 0.3, -20.0, -0.03), tail=6.0)),
            (0.75, dict(self.ALERT, rise=-0.06, lean=-3.0, arch=6.0, look=-6.0, follow=1.0)),
            (1.0, dict(self.ALERT, follow=1.0)),
        ], phase)
        self.stance(s, phase)

    def winded(self, phase):
        # Getting its breath back: heavy, quick breaths, head hung.
        pant = wave(phase * 4, 0.1)
        s = dict(self.WINDED, rise=self.WINDED['rise'] + 0.014 * pant, arch=self.WINDED['arch'] - 3.0 * pant, look=self.WINDED['look'] + 2.5 * pant)
        self.stance(s, phase * 2.0, tail_sway=lambda at: 3 * wave(at, 0.0))

    def hit(self, phase):
        # Struck: it rocks back off its front paws, then sags, winded.
        s = keyed([
            (0.0, self.ALERT),
            (0.3, dict(self.ALERT, rise=0.03, lean=16.0, look=14.0, follow=1.0, fl=(-0.08, 0.14, -20.0, 0.04), fr=(-0.08, 0.14, -20.0, 0.04), tail=14.0, ears=30.0)),
            (0.7, dict(self.WINDED, rise=-0.1)),
            (1.0, self.WINDED),
        ], phase)
        self.stance(s, phase)

    def hop(self, phase):
        # A hop out of the way. The game moves it; here it only crouches, tucks its legs and lands.
        tucked = (0.0, 0.13, -30.0, 0.0)
        s = keyed([
            (0.0, dict(self.ALERT, rise=-0.1, arch=10.0)),
            (0.25, dict(self.ALERT, lean=12.0, arch=-4.0, look=-8.0, follow=1.0, fl=(0.0, 0.16, -30.0, 0.0), fr=(0.0, 0.16, -30.0, 0.0), hl=tucked, hr=tucked, tail=20.0)),
            (0.7, dict(self.ALERT, lean=-8.0, arch=4.0, look=6.0, follow=1.0, fl=(0.04, 0.03, 10.0, 0.0), fr=(0.04, 0.03, 10.0, 0.0), hl=(0.0, 0.07, -15.0, 0.0), hr=(0.0, 0.07, -15.0, 0.0), tail=-10.0)),
            (0.86, dict(self.WINDED, rise=-0.12)),
            (1.0, self.WINDED),
        ], phase)
        self.stance(s, phase)

    def defeated(self, phase):
        # Beaten: it tips over sideways onto its back and lies there, paws in the air.
        over = keyed([(0.0, 0.0), (0.12, -8.0), (0.6, 186.0), (0.8, 176.0), (1.0, 180.0)], phase)
        on_back = smoothstep(over / 180.0)
        drop = self.setting('defeated', 'drop', 0.2)
        self.trunk(rise=0.05 * math.sin(math.pi * min(1.0, phase / 0.6)) - drop * on_back, lean=-self.setting('defeated', 'level', 8.0) * on_back,
                   arch=6.0 * on_back, hips_roll=over, chest_roll=over)
        self.head(follow=1.0, turn=pitch(-10.0 * on_back))
        self.ear('l', 25 * on_back)
        self.ear('r', 25 * on_back)
        # The legs go with the body, and the paws fold in a little.
        kick = wave(phase * 3) * (1 - on_back) * 10
        for leg, (upper, lower, paw) in self.legs.items():
            self.poser.place(upper)
            self.poser.place(lower, turn=pitch((-18.0 if leg.startswith('front') else 14.0) * on_back + kick))
            self.poser.place(paw)
        self.tail_curve(phase, sway=lambda at: 0.0, lift=lambda at: -14.0 * on_back, lag=0.04)

    def clips(self):
        return [
            ('idle', self.idle, 4.0),
            ('walk', self.walk, self.setting('walk', 'seconds', 0.6)),
            ('warning', self.warning, 0.8),
            ('throw', self.throw, 0.5),
            ('winded', self.winded, 2.0),
            ('hit', self.hit, 0.4),
            ('hop', self.hop, 0.5),
            ('defeated', self.defeated, 0.9),
        ]

    def report(self, lasts):
        _, _, travel = self.walk_plan()
        say(f"walk: {travel:.2f} m of ground a cycle, {travel / lasts['walk']:.2f} m a second, in the model's own size")
        say('throw: the acorn leaves the paw a fifth of the way through the clip')


class Crocodile(Quadruped):
    """
    The crocodile's clips (milestone eight, part three): it lives in the
    water. It lurks low and still, swims at the surface and underwater by
    sweeping its tail with its legs folded back along its sides, lunges with
    a snapping bite, flinches when struck, and when beaten rolls over and
    sinks away. The game sets how deep it floats; these clips only move the
    body. A guide picks these with "character": "crocodile", and gives it a
    jaw (see `weigh_jaw`).
    """

    # In the water no paw is on the ground.
    stretched = ('lurk', 'swim', 'dive', 'lunge', 'hit', 'defeated', 'float', 'turn_snap')

    def tuck(self, kick=0.0, splay=0.0):
        """Folds the legs back along the sides, as a crocodile does when it swims. `kick` paddles the hind feet a little."""
        for leg in ('front_l', 'front_r'):
            self.paw(leg, forward=-0.2, lift=0.1 + splay * 0.04, toes=-55, out=0.02 + splay * 0.05)
        for side, leg in ((1, 'hind_l'), (-1, 'hind_r')):
            self.paw(leg, forward=-0.22 + 0.04 * kick * side, lift=0.09, toes=-65, out=0.04 + splay * 0.05)

    def body_wave(self, phase, body, tail, lag, tail_lift=0.0, head_follow=0.35, head_pitch=0.0, rise=0.0, lean=0.0):
        """A swimming wave: the hips swing one way as the chest swings the other, and the tail sweeps after them."""
        a = TAU * phase
        self.trunk(rise=rise, lean=lean, hips_yaw=body * math.sin(a), chest_yaw=-body * 0.6 * math.sin(a), hips_roll=1.5 * math.sin(a))
        self.head(follow=head_follow, turn=yaw(body * 0.35 * math.sin(a - 0.6)) @ pitch(head_pitch))
        self.tail_curve(phase, sway=lambda at: tail * math.sin(TAU * at), lift=lambda at: tail_lift, lag=lag)

    def lurk(self, phase):
        # Waiting low in the water: almost still, a slow breath, the tail drifting.
        t = phase * 6.0
        drift = math.sin(TAU * phase)
        self.trunk(rise=0.006 * math.sin(TAU * phase * 3), hips_yaw=2.0 * drift, chest_yaw=-1.0 * drift)
        self.head(follow=0.2, turn=yaw(3.0 * math.sin(TAU * (phase - 0.2))) @ pitch(2.0))
        self.tuck(splay=0.6)
        self.jaw(0.0)
        self.tail_curve(t, sway=lambda at: 9 * math.sin(TAU * at / 6.0), lift=lambda at: 0.0, lag=0.25)

    def swim(self, phase):
        # At the surface: steady sweeps of the tail, the body following, legs folded back.
        self.body_wave(phase, body=6.0, tail=28.0, lag=0.07)
        self.tuck(kick=math.sin(TAU * phase))
        self.jaw(0.0)

    def dive(self, phase):
        # Underwater: longer, stronger sweeps, nose a little down.
        self.body_wave(phase, body=8.0, tail=36.0, lag=0.08, head_pitch=-4.0, lean=-3.0)
        self.tuck(kick=math.sin(TAU * phase))
        self.jaw(0.0)

    LUNGE_SECONDS = 0.75

    def lunge(self, phase):
        """
        Coils, throws itself forward with its jaws wide, and snaps them shut:
        the bite is at 0.45 of the clip. The game moves it forward; here the
        body only gathers, reaches and settles.
        """
        coil = keyed([(0.0, 0.0), (0.2, 1.0), (0.35, -0.6), (0.6, -0.2), (1.0, 0.0)], phase)
        reach = keyed([(0.0, 0.0), (0.2, -0.06), (0.4, 0.22), (0.6, 0.18), (1.0, 0.0)], phase)
        rearing = keyed([(0.0, 0.0), (0.25, 6.0), (0.42, 14.0), (0.6, 4.0), (1.0, 0.0)], phase)
        self.trunk(forward=reach, rise=0.04 * rearing / 14.0, lean=rearing * 0.5, hips_yaw=10 * coil, chest_yaw=-8 * coil)
        self.head(follow=1.0, turn=pitch(rearing))
        opened = keyed([(0.0, 0.0), (0.15, 6.0), (0.33, 42.0), (0.43, 44.0), (0.47, 0.0), (0.55, 4.0), (0.6, 0.0), (1.0, 0.0)], phase)
        self.jaw(opened)
        self.tuck(splay=1.0 - abs(coil))
        self.tail_curve(phase, sway=lambda at: -40 * keyed([(0.0, 0.0), (0.2, 1.0), (0.4, -0.8), (0.7, 0.2), (1.0, 0.0)], min(1.0, max(0.0, at))), lift=lambda at: 0.0, lag=0.05)

    def hit(self, phase):
        # Struck: the head jerks up and away, the body twists, the tail thrashes, then it steadies.
        jolt = keyed([(0.0, 0.0), (0.25, 1.0), (0.6, 0.35), (1.0, 0.0)], phase)
        self.trunk(rise=0.03 * jolt, lean=8 * jolt, hips_roll=-12 * jolt, chest_roll=14 * jolt, chest_yaw=-10 * jolt)
        self.head(follow=1.0, turn=pitch(20 * jolt) @ yaw(-14 * jolt))
        self.jaw(16 * jolt)
        self.tuck(splay=jolt)
        self.tail_curve(phase, sway=lambda at: 45 * jolt * math.sin(TAU * at * 2.5), lift=lambda at: 0.0, lag=0.04)

    DEFEATED_SECONDS = 1.8

    def defeated(self, phase):
        # Beaten: it rolls slowly over onto its side and sinks away, limp, mouth a little open.
        over = 110 * smootherstep(phase / 0.7)
        sink = self.setting('defeated', 'sink', 0.9) * smoothstep((phase - 0.1) / 0.9)
        self.trunk(rise=-sink, lean=-6 * smoothstep(phase), hips_roll=over, chest_roll=over)
        self.head(follow=1.0, turn=pitch(-8 * smoothstep(phase)))
        self.jaw(10 * smoothstep(phase / 0.5))
        self.tuck(splay=1.0)
        self.tail_curve(phase, sway=lambda at: 14 * (1 - smoothstep(at)) * math.sin(TAU * at * 2), lift=lambda at: 0.0, lag=0.06)

    # ----- Stepping stones (milestone nine) -----

    def float(self, phase):
        """
        Floating high at the surface as a stepping stone: long and straight,
        head lifted so its snout and eyes stand clear, tail laid out behind,
        legs spread a little to the sides as a basking crocodile's are. A
        slow breath and a lazy tail. The game sets how high it floats.
        """
        a = TAU * phase
        self.trunk(rise=0.008 * math.sin(a * 2), lean=1.5, hips_yaw=1.5 * math.sin(a), chest_yaw=-1.0 * math.sin(a))
        self.head(follow=0.3, turn=yaw(4.0 * math.sin(a - 0.8)) @ pitch(7.0 + 1.0 * math.sin(a * 2)))
        for side, leg in ((1, 'front_l'), (-1, 'front_r')):
            self.paw(leg, forward=-0.05, lift=0.06, toes=-30, out=0.12)
        for side, leg in ((1, 'hind_l'), (-1, 'hind_r')):
            self.paw(leg, forward=-0.12, lift=0.06, toes=-40, out=0.12)
        self.jaw(0.0)
        self.tail_curve(phase * 4.0, sway=lambda at: 8 * math.sin(TAU * at / 4.0), lift=lambda at: 0.0, lag=0.25)

    SNAP_SECONDS = 1.0

    def turn_snap(self, phase):
        """
        Stood on too long: it swings its head round to its left and up toward
        its own back, jaws wide, and snaps them shut half way through the
        clip, then straightens out again. The game plays this on Hard.
        """
        turn = keyed([(0.0, 0.0), (0.3, 1.0), (0.62, 1.0), (1.0, 0.0)], phase)
        opened = keyed([(0.0, 0.0), (0.18, 10.0), (0.38, 48.0), (0.47, 50.0), (0.52, 0.0), (0.6, 6.0), (0.66, 0.0), (1.0, 0.0)], phase)
        jerk = keyed([(0.0, 0.0), (0.47, 0.0), (0.52, 1.0), (0.7, 0.0), (1.0, 0.0)], phase)
        self.trunk(rise=0.02 * turn, hips_yaw=-8 * turn, chest_yaw=28 * turn, chest_roll=-6 * turn, lean=3 * turn)
        self.head(follow=1.0, turn=yaw(48 * turn + 6 * jerk) @ pitch(16 * turn - 6 * jerk))
        self.jaw(opened)
        self.tuck(splay=1.0 - 0.5 * turn)
        self.tail_curve(phase, sway=lambda at: -30 * keyed([(0.0, 0.0), (0.3, 1.0), (0.62, 1.0), (1.0, 0.0)], min(1.0, max(0.0, at))), lift=lambda at: 0.0, lag=0.05)

    def clips(self):
        return [
            ('lurk', self.lurk, 6.0),
            ('swim', self.swim, self.setting('swim', 'seconds', 1.2)),
            ('dive', self.dive, self.setting('dive', 'seconds', 1.0)),
            ('lunge', self.lunge, self.LUNGE_SECONDS),
            ('hit', self.hit, 0.45),
            ('defeated', self.defeated, self.DEFEATED_SECONDS),
            ('float', self.float, 4.0),
            ('turn_snap', self.turn_snap, self.SNAP_SECONDS),
        ]

    def report(self, lasts):
        say(f"lunge: the jaws snap shut {0.45 * lasts['lunge']:.2f} s into the clip")
        say(f"turn_snap: the jaws snap shut {0.5 * lasts['turn_snap']:.2f} s into the clip")


# ---------- 6: save ----------

def say_mouth_grip(armature, guide):
    """
    Prints where a rod is held in the jaws, for a character whose guide gives
    its mouth: the middle of the line of the closed mouth, the way that line
    runs (the rod runs along it, out between the front teeth) and straight
    down (the side its reel hangs on), all in the head bone's own space. It is
    what goes in the guide as "grips", for the game and the preview page.
    """
    if 'mouth' not in guide['joints'] or 'head' not in armature.data.bones:
        return
    back, front = (to_blender(point) for point in guide['joints']['mouth'])
    head = armature.matrix_world @ armature.data.bones['head'].matrix_local
    turn = head.to_3x3().normalized().inverted()
    at = head.inverted() @ ((back + front) / 2)
    rod = turn @ (front - back).normalized()
    reel = turn @ Vector((0, 0, -1))
    say('grips: "jaws": ' + json.dumps({'bone': 'head', 'at': [round(v, 4) for v in at], 'rod': [round(v, 3) for v in rod], 'reel': [round(v, 3) for v in reel]}))


def save(path):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_force_sampling=True,
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=False,
        export_skins=True,
        export_def_bones=False,
        export_yup=True,
        export_apply=False,
        export_image_format='AUTO',
        export_tangents=False,
    )


CHARACTERS = {'cat': Quadruped, 'marmot': MarmotScout, 'crocodile': Crocodile}


def main():
    arguments = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if len(arguments) != 3:
        raise SystemExit('Usage: blender -b -P tools/rig-quadruped.py -- <source.glb> <rigged.glb> <guide.json>')
    source, out, guide_path = arguments
    with open(guide_path, encoding='utf8') as file:
        guide = json.load(file)

    mesh, armature = open_model(source)
    had_skeleton = armature is not None
    say(f"opened {source}: {len(mesh.data.vertices)} points, {'with' if had_skeleton else 'no'} skeleton")
    straighten(mesh, armature, guide.get('turned_left_degrees', 0), guide.get('shift_across', 0.0))
    merge_seams(mesh)
    thin(mesh, guide.get('triangles'))
    armature, added = build_skeleton(guide, armature)
    say(f"skeleton: {len(armature.data.bones)} bones" + (f", {len(added)} of them added" if had_skeleton else ''))
    skin(mesh, armature, added, had_skeleton)
    if 'jaw' in guide['joints']:
        weigh_jaw(mesh, armature, guide)
    if guide.get('straighten_tail'):
        straighten_tail(mesh, armature, guide['straighten_tail'])
    CHARACTERS[guide.get('character', 'cat')](armature, guide).write()
    say_mouth_grip(armature, guide)
    save(out)
    say(f"saved {out}")


if __name__ == '__main__':
    main()
