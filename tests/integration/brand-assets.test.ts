import { describe, expect, it } from "vitest";

interface FsModule {
  existsSync(path: string): boolean;
  readFileSync(path: string, encoding: "utf8"): string;
  readFileSync(path: string): Uint8Array;
  statSync(path: string): { readonly size: number };
}

interface PathModule {
  resolve(...paths: string[]): string;
}

interface ProcessModule {
  cwd(): string;
}

async function loadNodeModule<T>(specifier: string): Promise<T> {
  return (await import(/* @vite-ignore */ specifier)) as T;
}

const fsMod = await loadNodeModule<FsModule>("node:fs");
const pathMod = await loadNodeModule<PathModule>("node:path");
const processMod = await loadNodeModule<ProcessModule>("node:process");

const PNG_MAGIC = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const SVG_WITH_PNG_PAIRS = [
  "docs/assets/logo.svg",
  "assets/logo.svg",
  "assets/logo-monochrome.svg",
  "docs/assets/wallpapers/wallpaper-obsidian-space.svg",
  "docs/assets/wallpapers/wallpaper-sky-clouds.svg",
  "docs/assets/wallpapers/wallpaper-ultrawide-neon.svg",
  "docs/assets/stickers/sticker-hex-emblem-diecut.svg",
  "docs/assets/stickers/sticker-crown-roots-badge.svg",
  "docs/assets/stickers/sticker-vinyl-mono-cut.svg",
  "docs/assets/stickers/sticker-sheet-4up.svg",
  "docs/assets/media-kit/social-card-og.svg",
  "docs/assets/media-kit/twitter-x-banner.svg",
  "docs/assets/media-kit/avatar-square.svg",
  "docs/assets/media-kit/brand-palette-sheet.svg",
  "docs/assets/icons/icon-tier1-bfo.svg",
  "docs/assets/icons/icon-tier2-middle.svg",
  "docs/assets/icons/icon-tier3-domain.svg",
  "docs/assets/icons/icon-tier4-kg.svg",
  "docs/assets/icons/icon-flip-tree.svg",
  "docs/assets/icons/icon-orbit-360.svg",
  "docs/assets/icons/icon-neon-filament.svg",
  "docs/assets/icons/icon-stack-compose.svg",
] as const;

const SVG_ONLY = ["docs/assets/icon.svg", "public/favicon.svg"] as const;

function repoPath(rel: string): string {
  return pathMod.resolve(processMod.cwd(), rel);
}

describe("brand kit SVG & PNG integrity", () => {
  it("validates every SVG is self-contained with xmlns, viewBox, and no external URLs", () => {
    for (const rel of [...SVG_WITH_PNG_PAIRS, ...SVG_ONLY]) {
      const fullPath = repoPath(rel);
      expect(fsMod.existsSync(fullPath)).toBe(true);
      const xml = fsMod.readFileSync(fullPath, "utf8");
      expect(xml).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(xml).toContain("viewBox=");
      expect(xml.trimEnd().endsWith("</svg>")).toBe(true);
      expect(xml).not.toMatch(/<image\b/i);
      expect(xml).not.toMatch(/@import/i);
    }
  });

  it("verifies every matching raster PNG exists and starts with valid PNG magic bytes", () => {
    for (const relSvg of SVG_WITH_PNG_PAIRS) {
      const relPng = relSvg.replace(/\.svg$/, ".png");
      const fullPng = repoPath(relPng);
      expect(fsMod.existsSync(fullPng)).toBe(true);
      expect(fsMod.statSync(fullPng).size).toBeGreaterThan(256);
      const bytes = fsMod.readFileSync(fullPng);
      expect(bytes.length).toBeGreaterThanOrEqual(8);
      for (let i = 0; i < PNG_MAGIC.length; i += 1) {
        expect(bytes[i]).toBe(PNG_MAGIC[i]);
      }
    }
  });

  it("ensures vinyl die-cut stickers include cutline paths and mono plotter file has no filters or gradients", () => {
    for (const rel of [
      "docs/assets/stickers/sticker-hex-emblem-diecut.svg",
      "docs/assets/stickers/sticker-crown-roots-badge.svg",
      "docs/assets/stickers/sticker-vinyl-mono-cut.svg",
    ]) {
      const xml = fsMod.readFileSync(repoPath(rel), "utf8");
      expect(xml).toContain('id="cutline"');
    }

    const monoCut = fsMod.readFileSync(
      repoPath("docs/assets/stickers/sticker-vinyl-mono-cut.svg"),
      "utf8",
    );
    expect(monoCut).not.toMatch(/<filter\b/i);
    expect(monoCut).not.toMatch(/<linearGradient\b/i);
    expect(monoCut).not.toMatch(/<radialGradient\b/i);
  });

  it("verifies multi-format architecture diagrams (ASCII, Mermaid, draw.io XML)", () => {
    const asciiPath = repoPath("docs/diagrams/ascii_architecture.txt");
    expect(fsMod.existsSync(asciiPath)).toBe(true);
    expect(fsMod.readFileSync(asciiPath, "utf8").trim().length).toBeGreaterThan(200);

    for (const mmdRel of [
      "docs/diagrams/architecture.mmd",
      "docs/diagrams/interaction_sequence.mmd",
      "docs/diagrams/renderer_lifecycle.mmd",
      "docs/diagrams/stack_schema.mmd",
    ]) {
      const mmdPath = repoPath(mmdRel);
      expect(fsMod.existsSync(mmdPath)).toBe(true);
      const text = fsMod.readFileSync(mmdPath, "utf8");
      expect(text.trim().length).toBeGreaterThan(50);
      expect(text).not.toContain("```");
    }

    for (const drawioRel of [
      "docs/diagrams/architecture.drawio",
      "docs/diagrams/four_tier_stack_flow.drawio",
      "docs/diagrams/renderer_and_ui_lifecycle.drawio",
    ]) {
      const drawioPath = repoPath(drawioRel);
      expect(fsMod.existsSync(drawioPath)).toBe(true);
      const xml = fsMod.readFileSync(drawioPath, "utf8");
      expect(xml).toContain("<mxfile");
      expect(xml).toContain("<mxGraphModel");
      expect(xml.trimEnd().endsWith("</mxfile>")).toBe(true);
    }
  });
});
