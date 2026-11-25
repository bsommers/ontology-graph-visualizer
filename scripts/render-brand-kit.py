#!/usr/bin/env python3
"""Deterministic SVG + PNG brand, icon, wallpaper, vinyl sticker, and media kit generator."""

from __future__ import annotations

import html
import math
import random
import shutil
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

FONT_SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
FONT_MONO = "ui-monospace, 'Cascadia Code', 'Fira Code', Menlo, Consolas, monospace"

PALETTE = {
    "obsidian": "#050714",
    "obsidian_mid": "#0a1128",
    "grid": "#132245",
    "cyan": "#00e5ff",
    "sky": "#38bdf8",
    "emerald": "#00ff9d",
    "tier1": "#4e9af7",
    "tier2": "#4dc4be",
    "tier3": "#00e5ff",
    "tier4": "#f5a442",
    "magenta": "#ff2a85",
    "cutline": "#ff00aa",
    "text_primary": "#f8fafc",
    "text_muted": "#94a3b8",
}


def hex_points(cx: float, cy: float, r: float, rotate_deg: float = -90.0) -> str:
    pts: list[str] = []
    for i in range(6):
        ang = math.radians(rotate_deg + i * 60.0)
        pts.append(f"{cx + r * math.cos(ang):.1f},{cy + r * math.sin(ang):.1f}")
    return " ".join(pts)


def iso_plate_points(cx: float, cy: float, rx: float, ry: float) -> str:
    return f"{cx:.1f},{cy - ry:.1f} {cx + rx:.1f},{cy:.1f} {cx:.1f},{cy + ry:.1f} {cx - rx:.1f},{cy:.1f}"


def svg_wrap(
    width: int,
    height: int,
    defs: str,
    body: str,
    *,
    responsive: bool = False,
) -> str:
    w_attr = "100%" if responsive else str(width)
    h_attr = "auto" if responsive else str(height)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{w_attr}" height="{h_attr}">\n'
        f"  <defs>\n{defs}\n  </defs>\n"
        f"{body}\n"
        "</svg>\n"
    )


def shared_glow_defs() -> str:
    return """    <filter id="neon-glow" x="-25%" y="-25%" width="150%" height="150%">
      <feGaussianBlur stdDeviation="4.5" result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
    <filter id="soft-glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="12" result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
    <linearGradient id="bg-obsidian" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#040612" />
      <stop offset="55%" stop-color="#091229" />
      <stop offset="100%" stop-color="#050816" />
    </linearGradient>
    <linearGradient id="accent-beam" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#4e9af7" />
      <stop offset="35%" stop-color="#00e5ff" />
      <stop offset="70%" stop-color="#00ff9d" />
      <stop offset="100%" stop-color="#f5a442" />
    </linearGradient>
    <pattern id="cyber-grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#14264d" stroke-width="1" />
    </pattern>"""


def render_4tier_emblem(
    cx: float,
    cy: float,
    scale: float = 1.0,
    *,
    monochrome: bool = False,
    mono_color: str = "#00e5ff",
    show_hex_shield: bool = True,
) -> str:
    s = scale
    tiers = [
        (-78 * s, PALETTE["tier4"] if not monochrome else mono_color),
        (-26 * s, PALETTE["tier3"] if not monochrome else mono_color),
        (26 * s, PALETTE["tier2"] if not monochrome else mono_color),
        (78 * s, PALETTE["tier1"] if not monochrome else mono_color),
    ]
    rx = 112 * s
    ry = 34 * s
    stroke_w = max(4.0, 12.0 * s)

    parts: list[str] = []
    if show_hex_shield:
        outer_r = 216 * s
        inner_r = 178 * s
        shield_color = mono_color if monochrome else PALETTE["cyan"]
        parts.append(
            f'  <polygon points="{hex_points(cx, cy, outer_r)}" '
            f'fill="{"none" if monochrome else "#070f24"}" '
            f'stroke="{shield_color}" stroke-width="{14 * s:.1f}" stroke-linejoin="round" />'
        )
        parts.append(
            f'  <polygon points="{hex_points(cx, cy, inner_r, -60.0)}" '
            f'fill="none" stroke="{mono_color if monochrome else PALETTE["sky"]}" '
            f'stroke-width="{4 * s:.1f}" stroke-dasharray="{10 * s:.1f} {8 * s:.1f}" opacity="0.55" />'
        )

    # Vertical tree trunk & cross-tier filaments connecting plates
    trunk_color = mono_color if monochrome else PALETTE["emerald"]
    parts.append(
        f'  <line x1="{cx:.1f}" y1="{cy - 86 * s:.1f}" x2="{cx:.1f}" y2="{cy + 86 * s:.1f}" '
        f'stroke="{trunk_color}" stroke-width="{max(4.0, 8 * s):.1f}" stroke-linecap="round" '
        f'{"filter=\"url(#neon-glow)\"" if not monochrome else ""} />'
    )
    for dx in (-46 * s, 46 * s):
        parts.append(
            f'  <path d="M {cx + dx * 0.7:.1f} {cy - 78 * s:.1f} '
            f'C {cx + dx * 1.2:.1f} {cy - 20 * s:.1f}, {cx - dx * 0.6:.1f} {cy + 20 * s:.1f}, '
            f'{cx + dx * 0.55:.1f} {cy + 78 * s:.1f}" '
            f'fill="none" stroke="{mono_color if monochrome else PALETTE["cyan"]}" '
            f'stroke-width="{max(3.0, 5.5 * s):.1f}" opacity="0.82" />'
        )

    # Stacked isometric tier plates
    for dy, color in tiers:
        py = cy + dy
        pts = iso_plate_points(cx, py, rx, ry)
        fill = "none" if monochrome else color
        fill_op = "0" if monochrome else "0.22"
        parts.append(
            f'  <polygon points="{pts}" fill="{fill}" fill-opacity="{fill_op}" '
            f'stroke="{color}" stroke-width="{stroke_w:.1f}" stroke-linejoin="round" '
            f'{"filter=\"url(#neon-glow)\"" if not monochrome else ""} />'
        )
        # Anchor nodes on each plate
        for nx, ny in ((cx - rx * 0.5, py), (cx, py), (cx + rx * 0.5, py)):
            parts.append(
                f'  <circle cx="{nx:.1f}" cy="{ny:.1f}" r="{max(4.0, 9.5 * s):.1f}" '
                f'fill="{color}" />'
            )

    return "\n".join(parts)


def make_square_icon(*, monochrome: bool = False) -> str:
    defs = shared_glow_defs()
    if monochrome:
        body = render_4tier_emblem(256, 256, 1.0, monochrome=True, mono_color="#0f172a")
    else:
        bg = (
            '  <rect width="512" height="512" rx="96" fill="url(#bg-obsidian)" />\n'
            '  <rect width="512" height="512" rx="96" fill="url(#cyber-grid)" opacity="0.55" />\n'
            '  <circle cx="256" cy="256" r="185" fill="#00e5ff" opacity="0.08" filter="url(#soft-glow)" />'
        )
        body = f"{bg}\n{render_4tier_emblem(256, 256, 0.96, monochrome=False)}"
    return svg_wrap(512, 512, defs, body)


def make_hero_banner(width: int = 1200, height: int = 360) -> str:
    defs = shared_glow_defs()
    emblem = render_4tier_emblem(205, height / 2, 0.62, monochrome=False)
    body = f"""  <rect width="{width}" height="{height}" rx="18" fill="url(#bg-obsidian)" />
  <rect width="{width}" height="{height}" rx="18" fill="url(#cyber-grid)" opacity="0.6" />
  <rect x="10" y="10" width="{width - 20}" height="{height - 20}" rx="14" fill="none" stroke="#1e3a6e" stroke-width="2" />
  <circle cx="205" cy="{height / 2:.1f}" r="135" fill="#00e5ff" opacity="0.09" filter="url(#soft-glow)" />
{emblem}
  <text x="380" y="128" fill="{PALETTE["text_primary"]}" font-family="{FONT_SANS}" font-size="44" font-weight="800" letter-spacing="2.2">ONTOLOGY GRAPH VISUALIZER</text>
  <rect x="380" y="148" width="690" height="4" rx="2" fill="url(#accent-beam)" filter="url(#neon-glow)" />
  <text x="380" y="186" fill="#cbd5e1" font-family="{FONT_SANS}" font-size="20" font-weight="500">Interactive 3D Multi-Graph Tree for 4-Tier Ontologies (BFO → Middle → Domain → KGs)</text>
  <g font-family="{FONT_MONO}" font-size="14" font-weight="700">
    <rect x="380" y="220" width="166" height="34" rx="8" fill="#0d1b38" stroke="{PALETTE["tier1"]}" stroke-width="1.5" />
    <text x="463" y="242" text-anchor="middle" fill="{PALETTE["tier1"]}">TIER 1 · BFO</text>
    <rect x="560" y="220" width="182" height="34" rx="8" fill="#0d1b38" stroke="{PALETTE["tier2"]}" stroke-width="1.5" />
    <text x="651" y="242" text-anchor="middle" fill="{PALETTE["tier2"]}">TIER 2 · MIDDLE</text>
    <rect x="756" y="220" width="184" height="34" rx="8" fill="#0d1b38" stroke="{PALETTE["tier3"]}" stroke-width="1.5" />
    <text x="848" y="242" text-anchor="middle" fill="{PALETTE["tier3"]}">TIER 3 · DOMAIN</text>
    <rect x="954" y="220" width="176" height="34" rx="8" fill="#0d1b38" stroke="{PALETTE["tier4"]}" stroke-width="1.5" />
    <text x="1042" y="242" text-anchor="middle" fill="{PALETTE["tier4"]}">TIER 4 · KGs</text>
  </g>
  <text x="380" y="294" fill="{PALETTE["emerald"]}" font-family="{FONT_MONO}" font-size="14" font-weight="600">360° QUATERNION ORBIT  ·  CROWN ↔ ROOTS FLIP  ·  NEON FILAMENTS  ·  REACT + LUMAGRID + THREE.JS</text>"""
    return svg_wrap(width, height, defs, body, responsive=True)


def make_category_icon(name: str, accent: str, glyph: str) -> str:
    defs = shared_glow_defs()
    body = f"""  <rect x="4" y="4" width="56" height="56" rx="12" fill="#070d1c" stroke="{accent}" stroke-width="2" />
  <path d="M 20 8 V 56 M 44 8 V 56 M 8 20 H 56 M 8 44 H 56" stroke="#14264d" stroke-width="0.9" opacity="0.7" />
  <g stroke="{accent}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none">
{glyph}
  </g>"""
    return svg_wrap(64, 64, defs, body)


def generate_icons() -> dict[str, str]:
    return {
        "icon-tier1-bfo": make_category_icon(
            "icon-tier1-bfo",
            PALETTE["tier1"],
            '    <polygon points="32,12 49,21 32,30 15,21" fill="#4e9af7" fill-opacity="0.22" />\n'
            '    <path d="M15 32 L32 41 L49 32 M15 43 L32 52 L49 43" />',
        ),
        "icon-tier2-middle": make_category_icon(
            "icon-tier2-middle",
            PALETTE["tier2"],
            '    <circle cx="18" cy="20" r="4.5" fill="#4dc4be" />\n'
            '    <circle cx="46" cy="20" r="4.5" fill="#4dc4be" />\n'
            '    <rect x="24" y="38" width="16" height="12" rx="3" />\n'
            '    <path d="M21 24 L29 38 M43 24 L35 38" />',
        ),
        "icon-tier3-domain": make_category_icon(
            "icon-tier3-domain",
            PALETTE["cyan"],
            '    <polygon points="32,13 48,22 48,42 32,51 16,42 16,22" fill="#00e5ff" fill-opacity="0.16" />\n'
            '    <circle cx="32" cy="32" r="5" fill="#00e5ff" />\n'
            '    <path d="M32 13 V27 M16 42 L27 35 M48 42 L37 35" />',
        ),
        "icon-tier4-kg": make_category_icon(
            "icon-tier4-kg",
            PALETTE["tier4"],
            '    <circle cx="20" cy="20" r="4" fill="#f5a442" />\n'
            '    <circle cx="44" cy="20" r="4" fill="#f5a442" />\n'
            '    <circle cx="20" cy="44" r="4" fill="#f5a442" />\n'
            '    <circle cx="44" cy="44" r="4" fill="#f5a442" />\n'
            '    <path d="M24 20 H40 M20 24 V40 M44 24 V40 M23 41 L41 23" />',
        ),
        "icon-flip-tree": make_category_icon(
            "icon-flip-tree",
            PALETTE["emerald"],
            '    <path d="M22 48 V16 M16 22 L22 16 L28 22" />\n'
            '    <path d="M42 16 V48 M36 42 L42 48 L48 42" />\n'
            '    <line x1="14" y1="32" x2="50" y2="32" stroke-dasharray="3 3" />',
        ),
        "icon-orbit-360": make_category_icon(
            "icon-orbit-360",
            PALETTE["sky"],
            '    <ellipse cx="32" cy="32" rx="18" ry="8" />\n'
            '    <ellipse cx="32" cy="32" rx="8" ry="18" />\n'
            '    <circle cx="32" cy="32" r="3.5" fill="#38bdf8" />',
        ),
        "icon-neon-filament": make_category_icon(
            "icon-neon-filament",
            PALETTE["magenta"],
            '    <path d="M14 44 C22 16, 42 48, 50 20" stroke-width="4" opacity="0.45" />\n'
            '    <path d="M14 44 C22 16, 42 48, 50 20" stroke="#ffffff" stroke-width="1.6" />\n'
            '    <circle cx="14" cy="44" r="3.5" fill="#ff2a85" />\n'
            '    <circle cx="50" cy="20" r="3.5" fill="#ff2a85" />',
        ),
        "icon-stack-compose": make_category_icon(
            "icon-stack-compose",
            PALETTE["cyan"],
            '    <rect x="14" y="13" width="36" height="7" rx="2" />\n'
            '    <rect x="14" y="24" width="36" height="7" rx="2" />\n'
            '    <rect x="14" y="35" width="36" height="7" rx="2" />\n'
            '    <rect x="14" y="46" width="36" height="7" rx="2" />',
        ),
    }


def make_wallpaper_space(width: int = 1920, height: int = 1080) -> str:
    rng = random.Random(20261124)
    defs = shared_glow_defs()
    stars = []
    for _ in range(560):
        sx = rng.uniform(0, width)
        sy = rng.uniform(0, height)
        sr = rng.uniform(0.35, 1.05)
        op = rng.uniform(0.18, 0.88)
        tint = "#e2e8f0" if rng.random() > 0.18 else "#bae6fd"
        stars.append(
            f'  <circle cx="{sx:.1f}" cy="{sy:.1f}" r="{sr:.2f}" fill="{tint}" opacity="{op:.2f}" />'
        )

    emblem = render_4tier_emblem(width * 0.5, height * 0.5, 1.35, monochrome=False)
    body = f"""  <rect width="{width}" height="{height}" fill="#000000" />
{chr(10).join(stars)}
{emblem}"""
    return svg_wrap(width, height, defs, body)


def make_wallpaper_sky(width: int = 1920, height: int = 1080) -> str:
    rng = random.Random(774411)
    defs = shared_glow_defs() + """
    <linearGradient id="sky-grad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1e78d6" />
      <stop offset="48%" stop-color="#4ca3ef" />
      <stop offset="86%" stop-color="#9fd0f8" />
      <stop offset="100%" stop-color="#cfe8fc" />
    </linearGradient>
    <radialGradient id="cloud-wisp" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.34" />
      <stop offset="40%" stop-color="#ffffff" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
    </radialGradient>"""
    clouds = []
    for _ in range(52):
        cx = rng.uniform(-60, width + 60)
        cy = rng.uniform(90, height * 0.82)
        rx = rng.uniform(130, 380)
        ry = rng.uniform(9, 24)
        rot = rng.uniform(-5.5, 5.5)
        op = rng.uniform(0.28, 0.72)
        clouds.append(
            f'  <ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" '
            f'transform="rotate({rot:.1f} {cx:.1f} {cy:.1f})" '
            f'fill="url(#cloud-wisp)" opacity="{op:.2f}" />'
        )
    emblem = render_4tier_emblem(width * 0.5, height * 0.5, 1.35, monochrome=False, show_hex_shield=False)
    body = f"""  <rect width="{width}" height="{height}" fill="url(#sky-grad)" />
{chr(10).join(clouds)}
{emblem}"""
    return svg_wrap(width, height, defs, body)


def make_wallpaper_ultrawide(width: int = 2560, height: int = 1080) -> str:
    defs = shared_glow_defs()
    waves = []
    colors = [PALETTE["tier1"], PALETTE["tier2"], PALETTE["cyan"], PALETTE["tier4"]]
    for idx, color in enumerate(colors):
        y = 330 + idx * 140
        waves.append(
            f'  <path d="M 0 {y} C 640 {y - 90}, 1920 {y + 90}, {width} {y}" '
            f'fill="none" stroke="{color}" stroke-width="5" opacity="0.28" filter="url(#neon-glow)" />'
        )
        waves.append(
            f'  <path d="M 0 {y} C 640 {y - 90}, 1920 {y + 90}, {width} {y}" '
            f'fill="none" stroke="#ffffff" stroke-width="1.5" opacity="0.65" />'
        )
    emblem = render_4tier_emblem(width * 0.5, height * 0.5, 1.38, monochrome=False)
    body = f"""  <rect width="{width}" height="{height}" fill="url(#bg-obsidian)" />
  <rect width="{width}" height="{height}" fill="url(#cyber-grid)" opacity="0.45" />
{chr(10).join(waves)}
{emblem}"""
    return svg_wrap(width, height, defs, body)


def make_sticker_hex_diecut() -> str:
    defs = shared_glow_defs()
    outer_cut = hex_points(300, 300, 266)
    white_margin = hex_points(300, 300, 256)
    inner_hex = hex_points(300, 300, 232)
    emblem = render_4tier_emblem(300, 300, 0.92, monochrome=False)
    body = f"""  <polygon points="{white_margin}" fill="#ffffff" stroke="#ffffff" stroke-width="26" stroke-linejoin="round" />
  <polygon points="{inner_hex}" fill="url(#bg-obsidian)" stroke="{PALETTE["cyan"]}" stroke-width="4" stroke-linejoin="round" />
{emblem}
  <g id="cutline">
    <polygon points="{outer_cut}" fill="none" stroke="{PALETTE["cutline"]}" stroke-width="1.5" stroke-linejoin="round" />
  </g>"""
    return svg_wrap(600, 600, defs, body)


def make_sticker_badge_diecut() -> str:
    defs = shared_glow_defs()
    emblem = render_4tier_emblem(300, 286, 0.72, monochrome=False, show_hex_shield=False)
    body = f"""  <circle cx="300" cy="300" r="258" fill="#ffffff" />
  <circle cx="300" cy="300" r="236" fill="url(#bg-obsidian)" stroke="{PALETTE["cyan"]}" stroke-width="6" />
  <circle cx="300" cy="300" r="218" fill="none" stroke="{PALETTE["emerald"]}" stroke-width="2" stroke-dasharray="8 6" opacity="0.65" />
{emblem}
  <text x="300" y="454" text-anchor="middle" fill="{PALETTE["text_primary"]}" font-family="{FONT_MONO}" font-size="22" font-weight="800" letter-spacing="2">4-TIER ONTOLOGY</text>
  <text x="300" y="484" text-anchor="middle" fill="{PALETTE["cyan"]}" font-family="{FONT_MONO}" font-size="16" font-weight="700" letter-spacing="1.5">CROWN ↔ ROOTS</text>
  <g id="cutline">
    <circle cx="300" cy="300" r="266" fill="none" stroke="{PALETTE["cutline"]}" stroke-width="1.5" />
  </g>"""
    return svg_wrap(600, 600, defs, body)


def make_sticker_vinyl_mono_cut() -> str:
    # Single-color solid plotter cut geometry: zero filters, zero gradients.
    emblem = render_4tier_emblem(300, 300, 0.94, monochrome=True, mono_color="#0f172a")
    cut_poly = hex_points(300, 300, 266)
    body = f"""{emblem}
  <g id="cutline">
    <polygon points="{cut_poly}" fill="none" stroke="{PALETTE["cutline"]}" stroke-width="1.5" stroke-linejoin="round" />
  </g>"""
    return svg_wrap(600, 600, "    <!-- Solid vinyl plotter cut paths -->", body)


def make_sticker_sheet_4up() -> str:
    defs = shared_glow_defs()
    # 4-up printable sheet (2x2) with crop registration marks
    tiles = []
    positions = [(300, 300), (900, 300), (300, 900), (900, 900)]
    for idx, (cx, cy) in enumerate(positions):
        if idx in (0, 3):
            tiles.append(
                f'  <polygon points="{hex_points(cx, cy, 240)}" fill="#ffffff" stroke="{PALETTE["cutline"]}" stroke-width="1.5" stroke-linejoin="round" />\n'
                f'  <polygon points="{hex_points(cx, cy, 218)}" fill="url(#bg-obsidian)" stroke="{PALETTE["cyan"]}" stroke-width="4" stroke-linejoin="round" />\n'
                f'{render_4tier_emblem(cx, cy, 0.85, monochrome=False)}'
            )
        elif idx == 1:
            tiles.append(
                f'  <circle cx="{cx}" cy="{cy}" r="236" fill="#ffffff" stroke="{PALETTE["cutline"]}" stroke-width="1.5" />\n'
                f'  <circle cx="{cx}" cy="{cy}" r="216" fill="url(#bg-obsidian)" stroke="{PALETTE["cyan"]}" stroke-width="5" />\n'
                f'{render_4tier_emblem(cx, cy - 16, 0.66, monochrome=False, show_hex_shield=False)}\n'
                f'  <text x="{cx}" y="{cy + 142}" text-anchor="middle" fill="{PALETTE["text_primary"]}" font-family="{FONT_MONO}" font-size="20" font-weight="800">4-TIER ONTOLOGY</text>\n'
                f'  <text x="{cx}" y="{cy + 170}" text-anchor="middle" fill="{PALETTE["cyan"]}" font-family="{FONT_MONO}" font-size="14" font-weight="700">CROWN ↔ ROOTS</text>'
            )
        else:
            tiles.append(
                f'  <polygon points="{hex_points(cx, cy, 240)}" fill="#ffffff" stroke="{PALETTE["cutline"]}" stroke-width="1.5" stroke-linejoin="round" />\n'
                f'{render_4tier_emblem(cx, cy, 0.85, monochrome=True, mono_color="#0f172a")}'
            )

    marks = (
        '  <path d="M24 60 H60 V24 M1176 60 H1140 V24 M24 1140 H60 V1176 M1176 1140 H1140 V1176" '
        'fill="none" stroke="#334155" stroke-width="3" />'
    )
    body = f"""  <rect width="1200" height="1200" fill="#f1f5f9" />
{marks}
{chr(10).join(tiles)}"""
    return svg_wrap(1200, 1200, defs, body)


def make_social_og_card() -> str:
    defs = shared_glow_defs()
    emblem = render_4tier_emblem(260, 320, 0.92, monochrome=False)
    body = f"""  <rect width="1280" height="640" fill="url(#bg-obsidian)" />
  <rect width="1280" height="640" fill="url(#cyber-grid)" opacity="0.55" />
  <circle cx="260" cy="320" r="210" fill="#00e5ff" opacity="0.09" filter="url(#soft-glow)" />
{emblem}
  <text x="510" y="236" fill="{PALETTE["text_primary"]}" font-family="{FONT_SANS}" font-size="52" font-weight="800">ONTOLOGY GRAPH</text>
  <text x="510" y="296" fill="{PALETTE["cyan"]}" font-family="{FONT_SANS}" font-size="52" font-weight="800">VISUALIZER</text>
  <rect x="510" y="324" width="660" height="5" rx="2.5" fill="url(#accent-beam)" />
  <text x="510" y="376" fill="#cbd5e1" font-family="{FONT_SANS}" font-size="24" font-weight="500">3D Multi-Graph Tree for 4-Tier Ontologies</text>
  <text x="510" y="416" fill="{PALETTE["text_muted"]}" font-family="{FONT_MONO}" font-size="18">BFO · Middle Tier (CCO) · Domain · Knowledge Graphs</text>
  <text x="510" y="476" fill="{PALETTE["emerald"]}" font-family="{FONT_MONO}" font-size="17" font-weight="700">TypeScript · React · lumagrid · Three.js · Vitest</text>"""
    return svg_wrap(1280, 640, defs, body)


def make_twitter_banner() -> str:
    return make_hero_banner(1500, 500)


def make_avatar_square() -> str:
    defs = shared_glow_defs()
    body = (
        '  <rect width="1024" height="1024" fill="url(#bg-obsidian)" />\n'
        '  <rect width="1024" height="1024" fill="url(#cyber-grid)" opacity="0.45" />\n'
        '  <circle cx="512" cy="512" r="380" fill="#00e5ff" opacity="0.08" filter="url(#soft-glow)" />\n'
        f"{render_4tier_emblem(512, 512, 1.95, monochrome=False)}"
    )
    return svg_wrap(1024, 1024, defs, body)


def make_brand_palette_sheet() -> str:
    defs = shared_glow_defs()
    swatches = [
        ("Obsidian", "#050714", "Canvas"),
        ("Tier 1 BFO", "#4e9af7", "Foundation"),
        ("Tier 2 Middle", "#4dc4be", "CCO / PROV"),
        ("Tier 3 Domain", "#00e5ff", "OWL / SHACL"),
        ("Tier 4 KG", "#f5a442", "Instances"),
        ("Emerald", "#00ff9d", "Trunk / Pass"),
        ("Magenta", "#ff2a85", "Neon / Cut"),
    ]
    swatch_svg: list[str] = []
    for idx, (label, hex_val, role) in enumerate(swatches):
        x = 48 + idx * 160
        swatch_svg.append(
            f'  <rect x="{x}" y="120" width="144" height="110" rx="10" fill="{hex_val}" stroke="#334155" stroke-width="1.5" />\n'
            f'  <text x="{x}" y="254" fill="{PALETTE["text_primary"]}" font-family="{FONT_SANS}" font-size="15" font-weight="700">{html.escape(label)}</text>\n'
            f'  <text x="{x}" y="274" fill="{PALETTE["cyan"]}" font-family="{FONT_MONO}" font-size="13">{hex_val}</text>\n'
            f'  <text x="{x}" y="294" fill="{PALETTE["text_muted"]}" font-family="{FONT_SANS}" font-size="12">{html.escape(role)}</text>'
        )

    # Multi-scale icon preview (large, medium, small)
    scales = [
        (170, 490, 0.42, "256px / 512px"),
        (370, 490, 0.22, "64px"),
        (510, 490, 0.12, "32px"),
    ]
    scale_svg = []
    for cx, cy, sc, caption in scales:
        scale_svg.append(render_4tier_emblem(cx, cy, sc, monochrome=False))
        scale_svg.append(
            f'  <text x="{cx}" y="615" text-anchor="middle" fill="{PALETTE["text_muted"]}" font-family="{FONT_MONO}" font-size="13">{caption}</text>'
        )

    body = f"""  <rect width="1200" height="680" rx="16" fill="url(#bg-obsidian)" />
  <rect width="1200" height="680" rx="16" fill="url(#cyber-grid)" opacity="0.4" />
  <text x="48" y="64" fill="{PALETTE["text_primary"]}" font-family="{FONT_SANS}" font-size="30" font-weight="800">BRAND PALETTE &amp; MULTI-SCALE LEGIBILITY SHEET</text>
  <text x="48" y="92" fill="{PALETTE["text_muted"]}" font-family="{FONT_MONO}" font-size="14">Ontology Graph Visualizer · Deterministic Brand Identity Kit</text>
{chr(10).join(swatch_svg)}
  <text x="48" y="360" fill="{PALETTE["text_primary"]}" font-family="{FONT_SANS}" font-size="20" font-weight="700">Multi-Scale Icon Legibility</text>
{chr(10).join(scale_svg)}
  <text x="660" y="360" fill="{PALETTE["text_primary"]}" font-family="{FONT_SANS}" font-size="20" font-weight="700">Typography &amp; Clearspace</text>
  <text x="660" y="406" fill="{PALETTE["text_primary"]}" font-family="{FONT_SANS}" font-size="28" font-weight="800">Display Sans · System UI</text>
  <text x="660" y="446" fill="{PALETTE["cyan"]}" font-family="{FONT_MONO}" font-size="20" font-weight="700">Technical Mono · Tier IDs &amp; URIs</text>
  <text x="660" y="490" fill="{PALETTE["text_muted"]}" font-family="{FONT_SANS}" font-size="15">Minimum icon clearspace: 12% outer padding around shield.</text>
  <text x="660" y="518" fill="{PALETTE["text_muted"]}" font-family="{FONT_SANS}" font-size="15">Zero external font or image URLs inside SVGs.</text>"""
    return svg_wrap(1200, 680, defs, body, responsive=True)


def write_and_validate_svg(rel_path: str, svg_text: str) -> Path:
    ET.fromstring(svg_text)
    out = ROOT / rel_path
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(svg_text, encoding="utf-8")
    return out


def rasterize_png(svg_path: Path, png_path: Path) -> None:
    png_path.parent.mkdir(parents=True, exist_ok=True)
    inkscape = shutil.which("inkscape")
    magick = shutil.which("magick")
    if inkscape:
        res = subprocess.run(
            [inkscape, str(svg_path), "--export-type=png", f"--export-filename={png_path}"],
            capture_output=True,
            text=True,
            check=False,
        )
        if res.returncode == 0 and png_path.exists() and png_path.stat().st_size > 0:
            return
    if magick:
        res = subprocess.run(
            [magick, "-background", "none", str(svg_path), str(png_path)],
            capture_output=True,
            text=True,
            check=False,
        )
        if res.returncode == 0 and png_path.exists() and png_path.stat().st_size > 0:
            return
    raise RuntimeError(f"Failed to rasterize {svg_path} to {png_path}")


def main() -> int:
    svg_targets: list[tuple[str, str, bool]] = [
        ("docs/assets/logo.svg", make_hero_banner(), True),
        ("assets/logo.svg", make_square_icon(monochrome=False), True),
        ("docs/assets/icon.svg", make_square_icon(monochrome=False), False),
        ("public/favicon.svg", make_square_icon(monochrome=False), False),
        ("assets/logo-monochrome.svg", make_square_icon(monochrome=True), True),
        ("docs/assets/wallpapers/wallpaper-obsidian-space.svg", make_wallpaper_space(), True),
        ("docs/assets/wallpapers/wallpaper-sky-clouds.svg", make_wallpaper_sky(), True),
        ("docs/assets/wallpapers/wallpaper-ultrawide-neon.svg", make_wallpaper_ultrawide(), True),
        ("docs/assets/stickers/sticker-hex-emblem-diecut.svg", make_sticker_hex_diecut(), True),
        ("docs/assets/stickers/sticker-crown-roots-badge.svg", make_sticker_badge_diecut(), True),
        ("docs/assets/stickers/sticker-vinyl-mono-cut.svg", make_sticker_vinyl_mono_cut(), True),
        ("docs/assets/stickers/sticker-sheet-4up.svg", make_sticker_sheet_4up(), True),
        ("docs/assets/media-kit/social-card-og.svg", make_social_og_card(), True),
        ("docs/assets/media-kit/twitter-x-banner.svg", make_twitter_banner(), True),
        ("docs/assets/media-kit/avatar-square.svg", make_avatar_square(), True),
        ("docs/assets/media-kit/brand-palette-sheet.svg", make_brand_palette_sheet(), True),
    ]

    for icon_name, icon_svg in generate_icons().items():
        svg_targets.append((f"docs/assets/icons/{icon_name}.svg", icon_svg, True))

    generated_count = 0
    for rel_svg, content, make_png in svg_targets:
        svg_path = write_and_validate_svg(rel_svg, content)
        generated_count += 1
        if make_png:
            rasterize_png(svg_path, svg_path.with_suffix(".png"))
            generated_count += 1

    print(f"Generated and validated {generated_count} brand assets.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
