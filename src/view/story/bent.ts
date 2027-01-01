// Puts what is built for a hill's straightened trail where it lies on the
// mountain (src/game/bend.ts): shapes corner by corner, copies one by one.

import { Matrix4, Quaternion, Vector3, type BufferGeometry, type InstancedMesh } from 'three';
import type { AbilityState } from '../../game/ability';
import type { Bend, Placed } from '../../game/bend';

const UP = new Vector3(0, 1, 0);

/** Where a place on the straightened hill is drawn. */
export const laid = (bend: Bend | undefined, x: number, z: number): Placed => (bend ? bend.to(x, z) : { x, z, turn: 0 });

/** The new button's flight (ability.ts) as it is drawn on a hill whose trail turns. */
export const sentOver = (state: AbilityState, bend: Bend | undefined): AbilityState => {
  if (!bend) return state;
  const { x, z, turn } = bend.to(state.x, state.z);
  const { heading: way } = state;
  return { ...state, x, z, heading: { x: way.x * Math.cos(turn) + way.z * Math.sin(turn), y: way.y, z: way.z * Math.cos(turn) - way.x * Math.sin(turn) } };
};

/** Moves every corner of a shape, in place, and turns its normals with it. */
export const bendShape = <T extends BufferGeometry>(shape: T, bend: Bend | undefined): T => {
  if (!bend) return shape;
  const at = shape.getAttribute('position');
  const faces = shape.getAttribute('normal');
  for (let i = 0; i < at.count; i += 1) {
    const { x, z, turn } = bend.to(at.getX(i), at.getZ(i));
    at.setX(i, x);
    at.setZ(i, z);
    if (!faces) continue;
    const [nx, nz] = [faces.getX(i), faces.getZ(i)];
    faces.setX(i, nx * Math.cos(turn) + nz * Math.sin(turn));
    faces.setZ(i, nz * Math.cos(turn) - nx * Math.sin(turn));
  }
  shape.boundingSphere = null;
  shape.boundingBox = null;
  return shape;
};

/** Moves and turns every copy of an instanced mesh, in place. */
export const bendCopies = (mesh: InstancedMesh, bend: Bend | undefined): void => {
  if (bend) {
    const matrix = new Matrix4();
    const at = new Vector3();
    const facing = new Quaternion();
    const size = new Vector3();
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      matrix.decompose(at, facing, size);
      const { x, z, turn } = bend.to(at.x, at.z);
      facing.premultiply(new Quaternion().setFromAxisAngle(UP, turn));
      mesh.setMatrixAt(i, matrix.compose(at.set(x, at.y, z), facing, size));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  mesh.computeBoundingSphere();
};
