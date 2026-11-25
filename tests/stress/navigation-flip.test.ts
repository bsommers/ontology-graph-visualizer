import { describe, expect, it } from "vitest";
import {
  CameraController,
  DEFAULT_CAMERA_BOUNDS,
  type CameraPreset,
} from "../../src/scene/cameraContract";

const WORLD_BOUNDS = {
  min: { x: -320, y: -180, z: -240 },
  max: { x: 320, y: 180, z: 240 },
};

describe("Camera navigation & flip stress suite (TC-15)", () => {
  it("survives 100 rapid flip/preset transitions and 500 interleaved camera operations", () => {
    const cam = new CameraController();
    const presets: readonly CameraPreset[] = [
      "isometric",
      "top-plate",
      "side-tree",
      "crown-up",
      "roots-up",
      "focus-selection",
    ];

    for (let flip = 0; flip < 100; flip += 1) {
      const orientation = flip % 2 === 0 ? "tier4-crown" : "tier4-roots";
      const preset = presets[flip % presets.length];
      cam.applyPreset(preset, WORLD_BOUNDS, orientation);

      for (let step = 0; step < 5; step += 1) {
        const idx = flip * 5 + step;
        cam.rotate((idx % 7) * 0.37 - 1.1, ((idx % 5) - 2) * 0.25);
        cam.zoom(idx % 2 === 0 ? 0.92 : 1.09);
        cam.pan(((idx % 9) - 4) * 3.5, ((idx % 11) - 5) * 2.25);
        cam.tilt(((idx % 3) - 1) * 0.18);
      }

      const pose = cam.getPose();
      expect(pose.distance).toBeGreaterThanOrEqual(DEFAULT_CAMERA_BOUNDS.minDistance);
      expect(pose.distance).toBeLessThanOrEqual(DEFAULT_CAMERA_BOUNDS.maxDistance);
      expect(pose.polarRad).toBeGreaterThanOrEqual(DEFAULT_CAMERA_BOUNDS.minPolarRad);
      expect(pose.polarRad).toBeLessThanOrEqual(DEFAULT_CAMERA_BOUNDS.maxPolarRad);
      expect(pose.tiltRad).toBeGreaterThanOrEqual(DEFAULT_CAMERA_BOUNDS.minTiltRad);
      expect(pose.tiltRad).toBeLessThanOrEqual(DEFAULT_CAMERA_BOUNDS.maxTiltRad);

      const world = cam.toWorldTransform();
      const scalars = [
        pose.target.x,
        pose.target.y,
        pose.target.z,
        pose.distance,
        pose.azimuthRad,
        pose.polarRad,
        pose.tiltRad,
        pose.fovDeg,
        world.position.x,
        world.position.y,
        world.position.z,
        world.target.x,
        world.target.y,
        world.target.z,
        world.up.x,
        world.up.y,
        world.up.z,
      ];
      for (const value of scalars) {
        expect(Number.isFinite(value)).toBe(true);
      }
      const upLength = Math.hypot(world.up.x, world.up.y, world.up.z);
      expect(upLength).toBeCloseTo(1, 5);
    }
  });
});
