import type { OntologyTier, TreeOrientation } from "../model/ontologyGraph";

export const CLICK_DRAG_THRESHOLD_PX = 4;

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface Quat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

export interface CameraPose {
  readonly target: Vec3;
  readonly distance: number;
  readonly azimuthRad: number;
  readonly polarRad: number;
  readonly tiltRad: number;
  readonly fovDeg: number;
}

export interface CameraBounds {
  readonly minDistance: number;
  readonly maxDistance: number;
  readonly minPolarRad: number;
  readonly maxPolarRad: number;
  readonly minTiltRad: number;
  readonly maxTiltRad: number;
}

export const DEFAULT_CAMERA_BOUNDS: CameraBounds = {
  minDistance: 40,
  maxDistance: 3000,
  minPolarRad: 0,
  maxPolarRad: Math.PI * 2,
  minTiltRad: -Math.PI,
  maxTiltRad: Math.PI,
};

export type CameraPreset =
  | "isometric"
  | "top-plate"
  | "side-tree"
  | "crown-up"
  | "roots-up"
  | "focus-selection";

export interface WorldCameraTransform {
  readonly position: Vec3;
  readonly target: Vec3;
  readonly up: Vec3;
}

export type HitResult =
  | { readonly kind: "node"; readonly nodeId: string; readonly distance: number }
  | { readonly kind: "plate"; readonly tier: OntologyTier; readonly distance: number }
  | { readonly kind: "none" };

export interface SelectionState {
  readonly selectedNodeId: string | null;
  readonly hoveredNodeId: string | null;
  readonly visibleTiers: Readonly<Record<OntologyTier, boolean>>;
  readonly visibleGraphIds: readonly string[] | "all";
  readonly orientation: TreeOrientation;
  /** Search mode: when either list is non-null, exactly these IDs stay lit. */
  readonly highlightedNodeIds?: readonly string[] | null;
  readonly highlightedEdgeIds?: readonly string[] | null;
}

const TWO_PI = Math.PI * 2;
const AXIS_X: Vec3 = { x: 1, y: 0, z: 0 };
const AXIS_Y: Vec3 = { x: 0, y: 1, z: 0 };
const AXIS_Z: Vec3 = { x: 0, y: 0, z: 1 };
const DEFAULT_TARGET: Vec3 = { x: 0, y: 0, z: 0 };
const DEFAULT_POSE: CameraPose = {
  target: DEFAULT_TARGET,
  distance: 520,
  azimuthRad: Math.PI / 4,
  polarRad: Math.PI / 3,
  tiltRad: 0,
  fovDeg: 45,
};

function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

function wrapAngleRad(angle: number): number {
  const wrapped = ((angle % TWO_PI) + TWO_PI) % TWO_PI;
  return wrapped === TWO_PI ? 0 : wrapped;
}

function wrapSignedAngleRad(angle: number): number {
  const wrapped = ((((angle + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
  return wrapped === -Math.PI ? Math.PI : wrapped;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

function isFiniteVec3(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function sanitizeVec3(v: Partial<Vec3> | undefined, fallback: Vec3): Vec3 {
  if (!v) {
    return { ...fallback };
  }
  return {
    x: finiteOr(v.x, fallback.x),
    y: finiteOr(v.y, fallback.y),
    z: finiteOr(v.z, fallback.z),
  };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalize(v: Vec3, fallback: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(len) || len <= 1e-12) {
    return fallback;
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function normalizeQuat(q: Quat): Quat {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (!Number.isFinite(len) || len <= 1e-12) {
    return { x: 0, y: 0, z: 0, w: 1 };
  }
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
}

function quatFromAxisAngle(axis: Vec3, angleRad: number): Quat {
  const half = angleRad * 0.5;
  const s = Math.sin(half);
  return {
    x: axis.x * s,
    y: axis.y * s,
    z: axis.z * s,
    w: Math.cos(half),
  };
}

function mulQuat(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

function rotateVecByQuat(v: Vec3, q: Quat): Vec3 {
  const ux = q.y * v.z - q.z * v.y;
  const uy = q.z * v.x - q.x * v.z;
  const uz = q.x * v.y - q.y * v.x;

  const uux = q.y * uz - q.z * uy;
  const uuy = q.z * ux - q.x * uz;
  const uuz = q.x * uy - q.y * ux;

  return {
    x: v.x + 2 * (q.w * ux + uux),
    y: v.y + 2 * (q.w * uy + uuy),
    z: v.z + 2 * (q.w * uz + uuz),
  };
}

function quatFromSpherical(azimuthRad: number, polarRad: number, tiltRad: number): Quat {
  const qYaw = quatFromAxisAngle(AXIS_Y, azimuthRad);
  const qPitch = quatFromAxisAngle(AXIS_X, polarRad - Math.PI / 2);
  const qRoll = quatFromAxisAngle(AXIS_Z, -tiltRad);
  return normalizeQuat(mulQuat(mulQuat(qYaw, qPitch), qRoll));
}

function quatFromBasis(right: Vec3, up: Vec3, back: Vec3): Quat {
  const m00 = right.x;
  const m01 = up.x;
  const m02 = back.x;
  const m10 = right.y;
  const m11 = up.y;
  const m12 = back.y;
  const m20 = right.z;
  const m21 = up.z;
  const m22 = back.z;
  const trace = m00 + m11 + m22;

  if (trace > 0) {
    const s = Math.sqrt(trace + 1.0) * 2;
    return normalizeQuat({
      w: 0.25 * s,
      x: (m21 - m12) / s,
      y: (m02 - m20) / s,
      z: (m10 - m01) / s,
    });
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    return normalizeQuat({
      w: (m21 - m12) / s,
      x: 0.25 * s,
      y: (m01 + m10) / s,
      z: (m02 + m20) / s,
    });
  }
  if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    return normalizeQuat({
      w: (m02 - m20) / s,
      x: (m01 + m10) / s,
      y: 0.25 * s,
      z: (m12 + m21) / s,
    });
  }
  const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
  return normalizeQuat({
    w: (m10 - m01) / s,
    x: (m02 + m20) / s,
    y: (m12 + m21) / s,
    z: 0.25 * s,
  });
}

function sanitizeBounds(partial?: Partial<CameraBounds>): CameraBounds {
  const rawMinDist = Math.max(1e-3, finiteOr(partial?.minDistance, DEFAULT_CAMERA_BOUNDS.minDistance));
  const rawMaxDist = Math.max(rawMinDist, finiteOr(partial?.maxDistance, DEFAULT_CAMERA_BOUNDS.maxDistance));

  const rawMinPolar = clamp(
    finiteOr(partial?.minPolarRad, DEFAULT_CAMERA_BOUNDS.minPolarRad),
    0,
    TWO_PI,
  );
  const rawMaxPolar = clamp(
    finiteOr(partial?.maxPolarRad, DEFAULT_CAMERA_BOUNDS.maxPolarRad),
    rawMinPolar,
    TWO_PI,
  );

  const rawMinTilt = finiteOr(partial?.minTiltRad, DEFAULT_CAMERA_BOUNDS.minTiltRad);
  const rawMaxTilt = Math.max(rawMinTilt, finiteOr(partial?.maxTiltRad, DEFAULT_CAMERA_BOUNDS.maxTiltRad));

  return {
    minDistance: rawMinDist,
    maxDistance: rawMaxDist,
    minPolarRad: rawMinPolar,
    maxPolarRad: rawMaxPolar,
    minTiltRad: rawMinTilt,
    maxTiltRad: rawMaxTilt,
  };
}

/** Returns true when pointer travel is within the click threshold and all inputs are finite. */
export function isPointerClick(
  downX: number,
  downY: number,
  upX: number,
  upY: number,
  thresholdPx?: number,
): boolean {
  if (
    !Number.isFinite(downX) ||
    !Number.isFinite(downY) ||
    !Number.isFinite(upX) ||
    !Number.isFinite(upY)
  ) {
    return false;
  }
  const threshold = thresholdPx ?? CLICK_DRAG_THRESHOLD_PX;
  if (!Number.isFinite(threshold) || threshold < 0) {
    return false;
  }
  return Math.hypot(upX - downX, upY - downY) <= threshold;
}

/** Pure, DOM-free 3-space camera controller with quaternion 360-degree rotation, roll tilt, and basis pan. */
export class CameraController {
  private readonly bounds: CameraBounds;
  private pose: CameraPose;
  private orientationQuat: Quat;

  constructor(initialPose?: Partial<CameraPose>, bounds?: Partial<CameraBounds>) {
    this.bounds = sanitizeBounds(bounds);
    const rawFov = finiteOr(initialPose?.fovDeg, DEFAULT_POSE.fovDeg);
    const fovDeg = rawFov > 0 && rawFov < 180 ? rawFov : DEFAULT_POSE.fovDeg;

    const fullPolarRange =
      this.bounds.minPolarRad === 0 && this.bounds.maxPolarRad >= TWO_PI - 1e-6;
    const rawPolar = finiteOr(initialPose?.polarRad, DEFAULT_POSE.polarRad);
    const polarRad = fullPolarRange
      ? wrapAngleRad(rawPolar)
      : clamp(rawPolar, this.bounds.minPolarRad, this.bounds.maxPolarRad);

    const fullTiltRange =
      this.bounds.minTiltRad <= -Math.PI + 1e-6 && this.bounds.maxTiltRad >= Math.PI - 1e-6;
    const rawTilt = finiteOr(initialPose?.tiltRad, DEFAULT_POSE.tiltRad);
    const tiltRad = fullTiltRange
      ? wrapSignedAngleRad(rawTilt)
      : clamp(rawTilt, this.bounds.minTiltRad, this.bounds.maxTiltRad);

    this.pose = {
      target: sanitizeVec3(initialPose?.target, DEFAULT_POSE.target),
      distance: clamp(
        finiteOr(initialPose?.distance, DEFAULT_POSE.distance),
        this.bounds.minDistance,
        this.bounds.maxDistance,
      ),
      azimuthRad: wrapAngleRad(finiteOr(initialPose?.azimuthRad, DEFAULT_POSE.azimuthRad)),
      polarRad,
      tiltRad,
      fovDeg,
    };
    this.orientationQuat = quatFromSpherical(
      this.pose.azimuthRad,
      this.pose.polarRad,
      this.pose.tiltRad,
    );
  }

  private hasFullPolarFreedom(): boolean {
    return this.bounds.minPolarRad === 0 && this.bounds.maxPolarRad >= TWO_PI - 1e-6;
  }

  private hasFullTiltFreedom(): boolean {
    return (
      this.bounds.minTiltRad <= -Math.PI + 1e-6 &&
      this.bounds.maxTiltRad >= Math.PI - 1e-6
    );
  }

  getPose(): CameraPose {
    return {
      ...this.pose,
      target: { ...this.pose.target },
    };
  }

  rotate(deltaAzimuthRad: number, deltaPolarRad: number): CameraPose {
    const dAz = Number.isFinite(deltaAzimuthRad) ? deltaAzimuthRad : 0;
    const dPol = Number.isFinite(deltaPolarRad) ? deltaPolarRad : 0;
    if (dAz === 0 && dPol === 0) {
      return this.getPose();
    }

    if (this.hasFullPolarFreedom()) {
      // Compose local yaw and local pitch on the unit quaternion for gimbal-lock-free 360 orbit.
      const qStep = mulQuat(
        quatFromAxisAngle(AXIS_Y, dAz),
        quatFromAxisAngle(AXIS_X, dPol),
      );
      this.orientationQuat = normalizeQuat(mulQuat(this.orientationQuat, qStep));
      this.pose = {
        ...this.pose,
        azimuthRad: wrapAngleRad(this.pose.azimuthRad + dAz),
        polarRad: wrapAngleRad(this.pose.polarRad + dPol),
      };
      return this.getPose();
    }

    const nextAz = wrapAngleRad(this.pose.azimuthRad + dAz);
    const nextPol = clamp(
      this.pose.polarRad + dPol,
      this.bounds.minPolarRad,
      this.bounds.maxPolarRad,
    );
    this.pose = {
      ...this.pose,
      azimuthRad: nextAz,
      polarRad: nextPol,
    };
    this.orientationQuat = quatFromSpherical(nextAz, nextPol, this.pose.tiltRad);
    return this.getPose();
  }

  zoom(factor: number): CameraPose {
    if (!Number.isFinite(factor) || factor <= 0) {
      return this.getPose();
    }
    this.pose = {
      ...this.pose,
      distance: clamp(
        this.pose.distance * factor,
        this.bounds.minDistance,
        this.bounds.maxDistance,
      ),
    };
    return this.getPose();
  }

  pan(deltaRight: number, deltaUp: number): CameraPose {
    const dx = Number.isFinite(deltaRight) ? deltaRight : 0;
    const dy = Number.isFinite(deltaUp) ? deltaUp : 0;
    if (dx === 0 && dy === 0) {
      return this.getPose();
    }

    const right = normalize(rotateVecByQuat(AXIS_X, this.orientationQuat), AXIS_X);
    const up = normalize(rotateVecByQuat(AXIS_Y, this.orientationQuat), AXIS_Y);

    this.pose = {
      ...this.pose,
      target: {
        x: this.pose.target.x + right.x * dx + up.x * dy,
        y: this.pose.target.y + right.y * dx + up.y * dy,
        z: this.pose.target.z + right.z * dx + up.z * dy,
      },
    };
    return this.getPose();
  }

  tilt(deltaTiltRad: number): CameraPose {
    if (!Number.isFinite(deltaTiltRad) || deltaTiltRad === 0) {
      return this.getPose();
    }

    if (this.hasFullTiltFreedom()) {
      this.orientationQuat = normalizeQuat(
        mulQuat(this.orientationQuat, quatFromAxisAngle(AXIS_Z, -deltaTiltRad)),
      );
      this.pose = {
        ...this.pose,
        tiltRad: wrapSignedAngleRad(this.pose.tiltRad + deltaTiltRad),
      };
      return this.getPose();
    }

    const nextTilt = clamp(
      this.pose.tiltRad + deltaTiltRad,
      this.bounds.minTiltRad,
      this.bounds.maxTiltRad,
    );
    const appliedDelta = nextTilt - this.pose.tiltRad;
    this.orientationQuat = normalizeQuat(
      mulQuat(this.orientationQuat, quatFromAxisAngle(AXIS_Z, -appliedDelta)),
    );
    this.pose = {
      ...this.pose,
      tiltRad: nextTilt,
    };
    return this.getPose();
  }

  resetTilt(): CameraPose {
    const zeroTilt = clamp(0, this.bounds.minTiltRad, this.bounds.maxTiltRad);
    const back = normalize(rotateVecByQuat(AXIS_Z, this.orientationQuat), AXIS_Z);
    const prevRight = normalize(rotateVecByQuat(AXIS_X, this.orientationQuat), AXIS_X);
    const right = normalize(cross(AXIS_Y, back), prevRight);
    const up = normalize(cross(back, right), AXIS_Y);

    let quat = quatFromBasis(right, up, back);
    if (zeroTilt !== 0) {
      quat = normalizeQuat(mulQuat(quat, quatFromAxisAngle(AXIS_Z, -zeroTilt)));
    }
    this.orientationQuat = quat;
    this.pose = {
      ...this.pose,
      tiltRad: zeroTilt,
    };
    return this.getPose();
  }

  applyPreset(
    preset: CameraPreset,
    boundsBox: { readonly min: Vec3; readonly max: Vec3 },
    orientation: TreeOrientation,
  ): CameraPose {
    const rawMin = sanitizeVec3(boundsBox.min, DEFAULT_TARGET);
    const rawMax = sanitizeVec3(boundsBox.max, DEFAULT_TARGET);
    const minX = Math.min(rawMin.x, rawMax.x);
    const maxX = Math.max(rawMin.x, rawMax.x);
    const minY = Math.min(rawMin.y, rawMax.y);
    const maxY = Math.max(rawMin.y, rawMax.y);
    const minZ = Math.min(rawMin.z, rawMax.z);
    const maxZ = Math.max(rawMin.z, rawMax.z);

    const center: Vec3 = {
      x: (minX + maxX) * 0.5,
      y: (minY + maxY) * 0.5,
      z: (minZ + maxZ) * 0.5,
    };
    const span = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ);
    const fitDistance = clamp(
      Math.max(span * 1.35, 360),
      this.bounds.minDistance,
      this.bounds.maxDistance,
    );
    const zeroTilt = clamp(0, this.bounds.minTiltRad, this.bounds.maxTiltRad);

    switch (preset) {
      case "isometric": {
        const polar = orientation === "tier4-roots" ? Math.PI * 0.6 : Math.PI * 0.35;
        this.pose = {
          ...this.pose,
          target: center,
          distance: fitDistance,
          azimuthRad: Math.PI / 4,
          polarRad: this.hasFullPolarFreedom()
            ? wrapAngleRad(polar)
            : clamp(polar, this.bounds.minPolarRad, this.bounds.maxPolarRad),
          tiltRad: zeroTilt,
        };
        this.orientationQuat = quatFromSpherical(
          this.pose.azimuthRad,
          this.pose.polarRad,
          this.pose.tiltRad,
        );
        break;
      }
      case "top-plate": {
        const polar = 0.05;
        this.pose = {
          ...this.pose,
          target: center,
          distance: fitDistance,
          azimuthRad: 0,
          polarRad: this.hasFullPolarFreedom()
            ? polar
            : clamp(polar, this.bounds.minPolarRad, this.bounds.maxPolarRad),
          tiltRad: zeroTilt,
        };
        this.orientationQuat = quatFromSpherical(
          this.pose.azimuthRad,
          this.pose.polarRad,
          this.pose.tiltRad,
        );
        break;
      }
      case "side-tree": {
        const polar = Math.PI / 2;
        this.pose = {
          ...this.pose,
          target: center,
          distance: fitDistance,
          azimuthRad: 0,
          polarRad: this.hasFullPolarFreedom()
            ? polar
            : clamp(polar, this.bounds.minPolarRad, this.bounds.maxPolarRad),
          tiltRad: zeroTilt,
        };
        this.orientationQuat = quatFromSpherical(
          this.pose.azimuthRad,
          this.pose.polarRad,
          this.pose.tiltRad,
        );
        break;
      }
      case "crown-up": {
        const polar = Math.PI * 0.32;
        this.pose = {
          ...this.pose,
          target: center,
          distance: fitDistance,
          azimuthRad: Math.PI / 4,
          polarRad: this.hasFullPolarFreedom()
            ? polar
            : clamp(polar, this.bounds.minPolarRad, this.bounds.maxPolarRad),
          tiltRad: zeroTilt,
        };
        this.orientationQuat = quatFromSpherical(
          this.pose.azimuthRad,
          this.pose.polarRad,
          this.pose.tiltRad,
        );
        break;
      }
      case "roots-up": {
        const polar = orientation === "tier4-roots" ? Math.PI * 0.32 : Math.PI * 0.68;
        this.pose = {
          ...this.pose,
          target: center,
          distance: fitDistance,
          azimuthRad: Math.PI / 4,
          polarRad: this.hasFullPolarFreedom()
            ? polar
            : clamp(polar, this.bounds.minPolarRad, this.bounds.maxPolarRad),
          tiltRad: zeroTilt,
        };
        this.orientationQuat = quatFromSpherical(
          this.pose.azimuthRad,
          this.pose.polarRad,
          this.pose.tiltRad,
        );
        break;
      }
      case "focus-selection": {
        this.pose = {
          ...this.pose,
          distance: clamp(
            Math.min(this.pose.distance, fitDistance * 0.6),
            this.bounds.minDistance,
            this.bounds.maxDistance,
          ),
        };
        this.resetTilt();
        break;
      }
    }

    return this.getPose();
  }

  focusNode(position: Vec3, distance?: number): CameraPose {
    const nextTarget = isFiniteVec3(position)
      ? { x: position.x, y: position.y, z: position.z }
      : this.pose.target;
    const nextDistance =
      distance !== undefined && Number.isFinite(distance) && distance > 0
        ? clamp(distance, this.bounds.minDistance, this.bounds.maxDistance)
        : this.pose.distance;

    this.pose = {
      ...this.pose,
      target: nextTarget,
      distance: nextDistance,
    };
    return this.getPose();
  }

  toWorldTransform(): WorldCameraTransform {
    const { target, distance } = this.pose;
    const back = normalize(rotateVecByQuat(AXIS_Z, this.orientationQuat), AXIS_Z);
    const up = normalize(rotateVecByQuat(AXIS_Y, this.orientationQuat), AXIS_Y);

    return {
      position: {
        x: target.x + back.x * distance,
        y: target.y + back.y * distance,
        z: target.z + back.z * distance,
      },
      target: { ...target },
      up,
    };
  }
}
