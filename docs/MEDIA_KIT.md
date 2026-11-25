# Brand & Media Kit

All vector (`SVG`) and raster (`PNG`) brand assets are deterministically generated from [scripts/render-brand-kit.py](../scripts/render-brand-kit.py) with zero external font or image dependencies.

```bash
python3 scripts/render-brand-kit.py
```

## 1. Core Logos & App Icons

| Asset | Dimensions | Purpose | Files |
|---|---|---|---|
| **Wide Hero Banner** | `1200x360` | GitHub README & documentation header | [logo.svg](assets/logo.svg) · [logo.png](assets/logo.png) |
| **Square App / Plugin Icon** | `512x512` | App manifest, plugin card, browser favicon | [assets/logo.svg](../assets/logo.svg) · [assets/logo.png](../assets/logo.png) · [icon.svg](assets/icon.svg) · [favicon.svg](../public/favicon.svg) |
| **Monochrome Mark** | `512x512` | Print / light-surface embossing | [logo-monochrome.svg](../assets/logo-monochrome.svg) · [logo-monochrome.png](../assets/logo-monochrome.png) |

## 2. Subsystem & Tier Icons (`64x64`)

| Icon | Subsystem / Feature | Files |
|---|---|---|
| `icon-tier1-bfo` | Tier 1 - BFO Ontology | [svg](assets/icons/icon-tier1-bfo.svg) · [png](assets/icons/icon-tier1-bfo.png) |
| `icon-tier2-middle` | Tier 2 - Middle Tier | [svg](assets/icons/icon-tier2-middle.svg) · [png](assets/icons/icon-tier2-middle.png) |
| `icon-tier3-domain` | Tier 3 - Domain Ontologies | [svg](assets/icons/icon-tier3-domain.svg) · [png](assets/icons/icon-tier3-domain.png) |
| `icon-tier4-kg` | Tier 4 - Knowledge Graphs | [svg](assets/icons/icon-tier4-kg.svg) · [png](assets/icons/icon-tier4-kg.png) |
| `icon-flip-tree` | Crown ↔ Roots Axis Flip | [svg](assets/icons/icon-flip-tree.svg) · [png](assets/icons/icon-flip-tree.png) |
| `icon-orbit-360` | 360° Quaternion 3-Space Orbit | [svg](assets/icons/icon-orbit-360.svg) · [png](assets/icons/icon-orbit-360.png) |
| `icon-neon-filament` | Neon Glow Filaments | [svg](assets/icons/icon-neon-filament.svg) · [png](assets/icons/icon-neon-filament.png) |
| `icon-stack-compose` | Modular Ontology Stack Composer | [svg](assets/icons/icon-stack-compose.svg) · [png](assets/icons/icon-stack-compose.png) |

## 3. Desktop & Screen Wallpapers

- **Obsidian Outer Space (`1920x1080`):** [wallpaper-obsidian-space.svg](assets/wallpapers/wallpaper-obsidian-space.svg) · [png](assets/wallpapers/wallpaper-obsidian-space.png)
- **Diffuse Blue Sky & Clouds (`1920x1080`):** [wallpaper-sky-clouds.svg](assets/wallpapers/wallpaper-sky-clouds.svg) · [png](assets/wallpapers/wallpaper-sky-clouds.png)
- **Ultrawide Neon Filaments (`2560x1080`):** [wallpaper-ultrawide-neon.svg](assets/wallpapers/wallpaper-ultrawide-neon.svg) · [png](assets/wallpapers/wallpaper-ultrawide-neon.png)

## 4. Vinyl Cut Stickers (`#ff00aa` Hairline Cutline Layer)

Every sticker includes a dedicated `<g id="cutline">` contour path (`#ff00aa`) for print-and-cut or plotter workflows:

- **Hex Emblem Die-Cut (`600x600`):** [sticker-hex-emblem-diecut.svg](assets/stickers/sticker-hex-emblem-diecut.svg) · [png](assets/stickers/sticker-hex-emblem-diecut.png)
- **Crown ↔ Roots Circular Badge (`600x600`):** [sticker-crown-roots-badge.svg](assets/stickers/sticker-crown-roots-badge.svg) · [png](assets/stickers/sticker-crown-roots-badge.png)
- **Single-Color Plotter Vinyl Cut (`600x600`, zero filters/gradients):** [sticker-vinyl-mono-cut.svg](assets/stickers/sticker-vinyl-mono-cut.svg) · [png](assets/stickers/sticker-vinyl-mono-cut.png)
- **Printable 4-Up Sticker Sheet (`1200x1200` with crop marks):** [sticker-sheet-4up.svg](assets/stickers/sticker-sheet-4up.svg) · [png](assets/stickers/sticker-sheet-4up.png)

## 5. Social & Press Media Kit

- **OpenGraph / GitHub Social Card (`1280x640`):** [social-card-og.svg](assets/media-kit/social-card-og.svg) · [png](assets/media-kit/social-card-og.png)
- **X / Twitter Header Banner (`1500x500`):** [twitter-x-banner.svg](assets/media-kit/twitter-x-banner.svg) · [png](assets/media-kit/twitter-x-banner.png)
- **Square Profile Avatar (`1024x1024`):** [avatar-square.svg](assets/media-kit/avatar-square.svg) · [png](assets/media-kit/avatar-square.png)
- **Brand Palette & Legibility Sheet (`1200x680`):** [brand-palette-sheet.svg](assets/media-kit/brand-palette-sheet.svg) · [png](assets/media-kit/brand-palette-sheet.png)
