import type { OntologyTier, TreeOrientation } from "../model/ontologyGraph";

export const CLICK_DRAG_THRESHOLD_PX = 4;

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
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
  minPolarRad: 0.05,
  maxPolarRad: Math.PI - 0.05,
  minTiltRad: -Math.PI / 2,
  maxTiltRad: Math.PI / 2,
};

export type CameraPreset =
  | "isometric"
  | "top-plate"
  | "side-tree"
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
}

const TWO_PI = Math.PI * 2;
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

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function normalize(v: Vec3, fallback: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(len) || len <= 1e-12) {
    return fallback;
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function sanitizeBounds(partial?: Partial<CameraBounds>): CameraBounds {
  const rawMinDist = Math.max(1e-3, finiteOr(partial?.minDistance, DEFAULT_CAMERA_BOUNDS.minDistance));
  const rawMaxDist = Math.max(rawMinDist, finiteOr(partial?.maxDistance, DEFAULT_CAMERA_BOUNDS.maxDistance));

  const rawMinPolar = clamp(
    finiteOr(partial?.minPolarRad, DEFAULT_CAMERA_BOUNDS.minPolarRad),
    1e-4,
    Math.PI - 1e-4,
  );
  const rawMaxPolar = clamp(
    finiteOr(partial?.maxPolarRad, DEFAULT_CAMERA_BOUNDS.maxPolarRad),
    rawMinPolar,
    Math.PI - 1e-4,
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

/** Pure, DOM-free 3-space camera controller with spherical orbit, Rodrigues tilt, and basis pan. */
export class CameraController {
  private readonly bounds: CameraBounds;
  private pose: CameraPose;

  constructor(initialPose?: Partial<CameraPose>, bounds?: Partial<CameraBounds>) {
    this.bounds = sanitizeBounds(bounds);
    const rawFov = finiteOr(initialPose?.fovDeg, DEFAULT_POSE.fovDeg);
    const fovDeg = rawFov > 0 && rawFov < 180 ? rawFov : DEFAULT_POSE.fovDeg;

    this.pose = {
      target: sanitizeVec3(initialPose?.target, DEFAULT_POSE.target),
      distance: clamp(
        finiteOr(initialPose?.distance, DEFAULT_POSE.distance),
        this.bounds.minDistance,
        this.bounds.maxDistance,
      ),
      azimuthRad: wrapAngleRad(finiteOr(initialPose?.azimuthRad, DEFAULT_POSE.azimuthRad)),
      polarRad: clamp(
        finiteOr(initialPose?.polarRad, DEFAULT_POSE.polarRad),
        this.bounds.minPolarRad,
        this.bounds.maxPolarRad,
      ),
      tiltRad: clamp(
        finiteOr(initialPose?.tiltRad, DEFAULT_POSE.tiltRad),
        this.bounds.minTiltRad,
        this.bounds.maxTiltRad,
      ),
      fovDeg,
    };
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
    this.pose = {
      ...this.pose,
      azimuthRad: wrapAngleRad(this.pose.azimuthRad + dAz),
      polarRad: clamp(
        this.pose.polarRad + dPol,
        this.bounds.minPolarRad,
        this.bounds.maxPolarRad,
      ),
    };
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

    const { position, target, up } = this.toWorldTransform();
    const forward = normalize(
      {
        x: target.x - position.x,
        y: target.y - position.y,
        z: target.z - position.z,
      },
      { x: 0, y: 0, z: -1 },
    );
    const tiltedRight = normalize(cross(forward, up), { x: 1, y: 0, z: 0 });

    this.pose = {
      ...this.pose,
      target: {
        x: this.pose.target.x + tiltedRight.x * dx + up.x * dy,
        y: this.pose.target.y + tiltedRight.y * dx + up.y * dy,
        z: this.pose.target.z + tiltedRight.z * dx + up.z * dy,
      },
    };
    return this.getPose();
  }

  tilt(deltaTiltRad: number): CameraPose {
    if (!Number.isFinite(deltaTiltRad)) {
      return this.getPose();
    }
    this.pose = {
      ...this.pose,
      tiltRad: clamp(
        this.pose.tiltRad + deltaTiltRad,
        this.bounds.minTiltRad,
        this.bounds.maxTiltRad,
      ),
    };
    return this.getPose();
  }

  resetTilt(): CameraPose {
    this.pose = {
      ...this.pose,
      tiltRad: clamp(0, this.bounds.minTiltRad, this.bounds.maxTiltRad),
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
          polarRad: clamp(polar, this.bounds.minPolarRad, this.bounds.maxPolarRad),
          tiltRad: zeroTilt,
        };
        break;
      }
      case "top-plate": {
        this.pose = {
          ...this.pose,
          target: center,
          distance: fitDistance,
          azimuthRad: 0,
          polarRad: this.bounds.minPolarRad,
          tiltRad: zeroTilt,
        };
        break;
      }
      case "side-tree": {
        this.pose = {
          ...this.pose,
          target: center,
          distance: fitDistance,
          azimuthRad: 0,
          polarRad: clamp(Math.PI / 2, this.bounds.minPolarRad, this.bounds.maxPolarRad),
          tiltRad: zeroTilt,
        };
        break;
      }
      case "roots-up": {
        const polar = orientation === "tier4-roots" ? Math.PI * 0.32 : Math.PI * 0.68;
        this.pose = {
          ...this.pose,
          target: center,
          distance: fitDistance,
          azimuthRad: Math.PI / 4,
          polarRad: clamp(polar, this.bounds.minPolarRad, this.bounds.maxPolarRad),
          tiltRad: zeroTilt,
        };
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
          tiltRad: zeroTilt,
        };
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
    const { target, distance, azimuthRad, polarRad, tiltRad } = this.pose;
    const sinPolar = Math.sin(polarRad);
    const cosPolar = Math.cos(polarRad);
    const sinAz = Math.sin(azimuthRad);
    const cosAz = Math.cos(azimuthRad);

    const position: Vec3 = {
      x: target.x + distance * sinPolar * sinAz,
      y: target.y + distance * cosPolar,
      z: target.z + distance * sinPolar * cosAz,
    };

    const forward = normalize(
      {
        x: target.x - position.x,
        y: target.y - position.y,
        z: target.z - position.z,
      },
      { x: 0, y: 0, z: -1 },
    );

    const baseRight = normalize(cross(forward, { x: 0, y: 1, z: 0 }), { x: 1, y: 0, z: 0 });
    const baseUp = normalize(cross(baseRight, forward), { x: 0, y: 1, z: 0 });

    // Rodrigues rotation of baseUp around unit axis `forward` by `tiltRad`.
    const cosT = Math.cos(tiltRad);
    const sinT = Math.sin(tiltRad);
    const kCrossU = cross(forward, baseUp);
    const kDotU = dot(forward, baseUp);

    const up = normalize(
      {
        x: baseUp.x * cosT + kCrossU.x * sinT + forward.x * kDotU * (1 - cosT),
        y: baseUp.y * cosT + kCrossU.y * sinT + forward.y * kDotU * (1 - cosT),
        z: baseUp.z * cosT + kCrossU.z * sinT + forward.z * kDotU * (1 - cosT),
      },
      baseUp,
    );

    return {
      position,
      target: { ...target },
      up,
    };
  }
}
