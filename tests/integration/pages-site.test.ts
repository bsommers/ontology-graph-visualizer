import { describe, expect, it } from "vitest";
import {
  normalizeDocPath,
  resolveRelative,
  splitFrontMatter,
} from "../../site-src/md-viewer";

interface FsModule {
  existsSync(path: string): boolean;
  readFileSync(path: string, encoding: "utf8"): string;
}

interface PathModule {
  dirname(p: string): string;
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

function repoPath(rel: string): string {
  return pathMod.resolve(processMod.cwd(), rel);
}

describe("GitHub Pages showcase, User Manual & Markdown viewer integrity", () => {
  it("verifies docs/.nojekyll, docs/index.html, vendored CSS, and bundled md-viewer.js exist", () => {
    const requiredFiles = [
      "docs/.nojekyll",
      "docs/index.html",
      "docs/assets/js/md-viewer.js",
      "docs/assets/css/github-markdown-dark.css",
      "docs/assets/css/hljs.css",
      "docs/assets/css/katex.min.css",
      "docs/assets/icon.svg",
      "docs/assets/logo.svg",
      "docs/assets/logo.png",
    ];
    for (const rel of requiredFiles) {
      expect(fsMod.existsSync(repoPath(rel))).toBe(true);
    }
  });

  it("verifies every local src, href, data-zoom-src, and data-md in docs/index.html resolves inside docs/", () => {
    const indexPath = repoPath("docs/index.html");
    const docsDir = pathMod.dirname(indexPath);
    const html = fsMod.readFileSync(indexPath, "utf8");

    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="assets/icon.svg"');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('property="og:image" content="assets/logo.png"');
    expect(html).toContain('id="md-viewer"');
    expect(html).toContain('src="assets/js/md-viewer.js"');

    const attrRe = /(?:src|href|data-zoom-src|data-md)="([^"#?]+)"/g;
    let match: RegExpExecArray | null = attrRe.exec(html);
    let checked = 0;
    while (match) {
      const targetRel = match[1];
      if (!/^(?:https?:|mailto:|javascript:)/i.test(targetRel)) {
        const resolved = pathMod.resolve(docsDir, targetRel);
        expect(resolved.startsWith(docsDir)).toBe(true);
        expect(fsMod.existsSync(resolved)).toBe(true);
        checked += 1;
      }
      match = attrRe.exec(html);
    }
    expect(checked).toBeGreaterThan(25);
  });

  it("validates neon-grid SVG examples and multi-chapter docs/usermanual/", () => {
    const examples = [
      "docs/assets/examples/four-tier-saas-architecture.svg",
      "docs/assets/examples/editor-and-drag-workflow.svg",
      "docs/assets/examples/cli-export-and-verify-flow.svg",
    ];
    for (const rel of examples) {
      const fullPath = repoPath(rel);
      expect(fsMod.existsSync(fullPath)).toBe(true);
      const xml = fsMod.readFileSync(fullPath, "utf8");
      expect(xml).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(xml).toContain("viewBox=");
      expect(xml.trimEnd().endsWith("</svg>")).toBe(true);
      expect(xml).not.toMatch(/<image\b/i);
    }

    const manualChapters = [
      "docs/usermanual/README.md",
      "docs/usermanual/01-getting-started.md",
      "docs/usermanual/02-3d-navigation-and-themes.md",
      "docs/usermanual/03-stacks-and-bfo2020-ontologies.md",
      "docs/usermanual/04-interactive-editor-and-xz-drag.md",
      "docs/usermanual/05-cli-export-and-pipelines.md",
      "docs/usermanual/06-security-and-verification.md",
      "docs/usermanual/07-troubleshooting-and-faq.md",
    ];
    for (const rel of manualChapters) {
      const text = fsMod.readFileSync(repoPath(rel), "utf8");
      expect(text).toContain("## Table of Contents");
      expect(text).toContain("../../README.md");
    }

    const rootReadme = fsMod.readFileSync(repoPath("README.md"), "utf8");
    expect(rootReadme).toContain("docs/index.html");
    expect(rootReadme).toContain("docs/usermanual/README.md");
    expect(rootReadme).toContain("docs/assets/examples/four-tier-saas-architecture.svg");

    const docsReadme = fsMod.readFileSync(repoPath("docs/README.md"), "utf8");
    expect(docsReadme).toContain("index.html");
    expect(docsReadme).toContain("usermanual/README.md");
  });

  it("enforces safe path normalization, relative resolution, and front-matter splitting in md-viewer", () => {
    expect(normalizeDocPath("usermanual/01-getting-started.md")).toBe(
      "usermanual/01-getting-started.md",
    );
    expect(normalizeDocPath("docs/architecture.md", "docs/")).toBe("architecture.md");
    expect(normalizeDocPath("../../etc/passwd.md")).toBeNull();
    expect(normalizeDocPath("/etc/passwd.md")).toBeNull();
    expect(normalizeDocPath("https://evil.example/x.md")).toBeNull();
    expect(normalizeDocPath("assets/logo.svg")).toBeNull();

    expect(resolveRelative("usermanual/01-getting-started.md", "../assets/logo.svg")).toBe(
      "assets/logo.svg",
    );
    expect(resolveRelative("purpose.md", "../src/index.ts")).toBeNull();

    const split = splitFrontMatter("---\ntitle: Spec\nstatus: complete\n---\n# Heading\n");
    expect(split.meta).toEqual([
      ["title", "Spec"],
      ["status", "complete"],
    ]);
    expect(split.body).toBe("# Heading\n");
  });
});
