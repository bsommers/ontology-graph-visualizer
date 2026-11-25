import { describe, expect, it } from "vitest";
import {
  CLICK_DRAG_THRESHOLD_PX,
  CameraController,
  DEFAULT_CAMERA_BOUNDS,
  isPointerClick,
  type CameraPreset,
  type SelectionState,
} from "../../src/scene/cameraContract";

const SAMPLE_BOUNDS = {
  min: { x: -160, y: -180, z: -120 },
  max: { x: 160, y: 180, z: 120 },
};

function vecLength(v: { readonly x: number; readonly y: number; readonly z: number }): number {
  return Math.hypot(v.x, v.y, v.z);
}

function dot(
  a: { readonly x: number; readonly y: number; readonly z: number },
  b: { readonly x: number; readonly y: number; readonly z: number },
): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

describe("pointer click vs drag disambiguation (TC-08)", () => {
  it("uses 4px default threshold and classifies 3.9, 4.0, 4.1 accurately", () => {
    expect(CLICK_DRAG_THRESHOLD_PX).toBe(4);
    expect(isPointerClick(100, 200, 103.9, 200)).toBe(true);
    expect(isPointerClick(100, 200, 104.0, 200)).toBe(true);
    expect(isPointerClick(100, 200, 104.1, 200)).toBe(false);
    // Diagonal travel: hypot(3, 4) = 5 > 4
    expect(isPointerClick(10, 10, 13, 14)).toBe(false);
    // Diagonal travel: hypot(2.8, 2.8) ≈ 3.96 <= 4
    expect(isPointerClick(10, 10, 12.8, 12.8)).toBe(true);
  });

  it("supports custom threshold and rejects non-finite coordinates", () => {
    expect(isPointerClick(0, 0, 6, 0, 6)).toBe(true);
    expect(isPointerClick(0, 0, 6.01, 0, 6)).toBe(false);
    expect(isPointerClick(Number.NaN, 0, 0, 0)).toBe(false);
    expect(isPointerClick(0, Number.POSITIVE_INFINITY, 0, 0)).toBe(false);
    expect(isPointerClick(0, 0, 0, Number.NEGATIVE_INFINITY)).toBe(false);
    expect(isPointerClick(0, 0, 0, 0, Number.NaN)).toBe(false);
    expect(isPointerClick(0, 0, 0, 0, -1)).toBe(false);
  });
});

describe("CameraController navigation, 360-degree rotation, tilt, and NaN resilience (TC-05, TC-08)", () => {
  it("supports unrestricted 360-degree rotation and roll while clamping zoom distance", () => {
    const cam = new CameraController({
      target: { x: 0, y: 0, z: 0 },
      distance: 100,
      azimuthRad: 0,
      polarRad: Math.PI / 2,
      tiltRad: 0,
    });

    // Full 360-degree pitch over both poles returns cleanly without clamping or gimbal lock.
    const stepPitch = Math.PI / 4;
    for (let i = 0; i < 8; i += 1) {
      const pose = cam.rotate(0, stepPitch);
      const world = cam.toWorldTransform();
      const forward = {
        x: world.target.x - world.position.x,
        y: world.target.y - world.position.y,
        z: world.target.z - world.position.z,
      };
      expect(Number.isFinite(pose.polarRad)).toBe(true);
      expect(vecLength(world.up)).toBeCloseTo(1, 6);
      expect(dot(world.up, forward)).toBeCloseTo(0, 5);
    }
    const afterFullPitch = cam.toWorldTransform();
    expect(afterFullPitch.position.x).toBeCloseTo(0, 5);
    expect(afterFullPitch.position.y).toBeCloseTo(0, 5);
    expect(afterFullPitch.position.z).toBeCloseTo(100, 5);
    expect(afterFullPitch.up.y).toBeCloseTo(1, 5);

    // Full 360-degree yaw rotation.
    for (let i = 0; i < 8; i += 1) {
      cam.rotate(Math.PI / 4, 0);
    }
    expect(cam.toWorldTransform().position.z).toBeCloseTo(100, 5);

    // Full 360-degree roll tilt: PI inverts up, another PI restores +Y.
    cam.tilt(Math.PI);
    expect(cam.toWorldTransform().up.y).toBeCloseTo(-1, 5);
    cam.tilt(Math.PI);
    expect(cam.toWorldTransform().up.y).toBeCloseTo(1, 5);

    // Zoom distance still clamps strictly within CameraBounds.
    const zoomedIn = cam.zoom(1e-6);
    expect(zoomedIn.distance).toBe(DEFAULT_CAMERA_BOUNDS.minDistance);
    const zoomedOut = cam.zoom(1e6);
    expect(zoomedOut.distance).toBe(DEFAULT_CAMERA_BOUNDS.maxDistance);

    // Explicit custom bounds still clamp when configured.
    const boundedCam = new CameraController(undefined, {
      minPolarRad: 0.2,
      maxPolarRad: 2.8,
      minTiltRad: -0.5,
      maxTiltRad: 0.5,
    });
    expect(boundedCam.rotate(0, -10).polarRad).toBe(0.2);
    expect(boundedCam.rotate(0, 10).polarRad).toBe(2.8);
    expect(boundedCam.tilt(-5).tiltRad).toBe(-0.5);
    expect(boundedCam.tilt(5).tiltRad).toBe(0.5);
    expect(boundedCam.resetTilt().tiltRad).toBe(0);
  });

  it("rotates WorldCameraTransform.up via Rodrigues formula around view axis on tilt", () => {
    const cam = new CameraController({
      target: { x: 0, y: 0, z: 0 },
      distance: 100,
      azimuthRad: 0,
      polarRad: Math.PI / 2,
      tiltRad: 0,
      fovDeg: 45,
    });

    const flat = cam.toWorldTransform();
    expect(flat.position.x).toBeCloseTo(0, 6);
    expect(flat.position.y).toBeCloseTo(0, 6);
    expect(flat.position.z).toBeCloseTo(100, 6);
    expect(flat.up.x).toBeCloseTo(0, 6);
    expect(flat.up.y).toBeCloseTo(1, 6);
    expect(flat.up.z).toBeCloseTo(0, 6);

    cam.tilt(Math.PI / 2);
    const rolled = cam.toWorldTransform();
    const forward = {
      x: rolled.target.x - rolled.position.x,
      y: rolled.target.y - rolled.position.y,
      z: rolled.target.z - rolled.position.z,
    };
    expect(vecLength(rolled.up)).toBeCloseTo(1, 6);
    expect(dot(rolled.up, forward)).toBeCloseTo(0, 6);
    expect(Math.abs(rolled.up.x)).toBeCloseTo(1, 6);
    expect(rolled.up.y).toBeCloseTo(0, 6);
  });

  it("pans along tilted screen basis vectors so screen-right matches rolled orientation", () => {
    const cam = new CameraController({
      target: { x: 0, y: 0, z: 0 },
      distance: 200,
      azimuthRad: 0,
      polarRad: Math.PI / 2,
      tiltRad: Math.PI / 2,
      fovDeg: 45,
    });

    const before = cam.getPose().target;
    const after = cam.pan(25, 10).target;
    expect(after.x - before.x).toBeCloseTo(10, 5);
    expect(Math.abs(after.y - before.y)).toBeCloseTo(25, 5);
    expect(after.z - before.z).toBeCloseTo(0, 5);
  });

  it("supports presets and focusNode while preserving orientation and tilt on focus", () => {
    const cam = new CameraController();
    const presets: readonly CameraPreset[] = [
      "isometric",
      "top-plate",
      "side-tree",
      "crown-up",
      "roots-up",
      "focus-selection",
    ];
    for (const preset of presets) {
      const pose = cam.applyPreset(preset, SAMPLE_BOUNDS, "tier4-crown");
      expect(Number.isFinite(pose.distance)).toBe(true);
      expect(pose.distance).toBeGreaterThanOrEqual(DEFAULT_CAMERA_BOUNDS.minDistance);
      expect(pose.distance).toBeLessThanOrEqual(DEFAULT_CAMERA_BOUNDS.maxDistance);
      const world = cam.toWorldTransform();
      expect(Number.isFinite(world.position.x)).toBe(true);
      expect(Number.isFinite(world.up.y)).toBe(true);
    }

    cam.tilt(0.35);
    const beforeFocus = cam.getPose();
    const focused = cam.focusNode({ x: 42, y: -120, z: 18 }, 150);
    expect(focused.target).toEqual({ x: 42, y: -120, z: 18 });
    expect(focused.distance).toBe(150);
    expect(focused.azimuthRad).toBeCloseTo(beforeFocus.azimuthRad, 8);
    expect(focused.polarRad).toBeCloseTo(beforeFocus.polarRad, 8);
    expect(focused.tiltRad).toBeCloseTo(0.35, 8);
  });

  it("ignores NaN, Infinity, and non-positive zoom inputs without corrupting pose", () => {
    const cam = new CameraController({
      target: { x: 10, y: 20, z: 30 },
      distance: 400,
      azimuthRad: 0.5,
      polarRad: 1.0,
      tiltRad: 0.2,
    });
    const initial = cam.getPose();

    cam.rotate(Number.NaN, Number.POSITIVE_INFINITY);
    cam.zoom(0);
    cam.zoom(-2);
    cam.zoom(Number.NaN);
    cam.pan(Number.NaN, Number.NEGATIVE_INFINITY);
    cam.tilt(Number.NaN);
    cam.focusNode({ x: Number.NaN, y: 0, z: 0 }, Number.NaN);

    expect(cam.getPose()).toEqual(initial);
    const world = cam.toWorldTransform();
    for (const value of [
      world.position.x,
      world.position.y,
      world.position.z,
      world.target.x,
      world.target.y,
      world.target.z,
      world.up.x,
      world.up.y,
      world.up.z,
    ]) {
      expect(Number.isFinite(value)).toBe(true);
    }

    const selection: SelectionState = {
      selectedNodeId: null,
      hoveredNodeId: null,
      visibleTiers: { 1: true, 2: true, 3: true, 4: true },
      visibleGraphIds: "all",
      orientation: "tier4-crown",
    };
    expect(selection.orientation).toBe("tier4-crown");
  });
});
