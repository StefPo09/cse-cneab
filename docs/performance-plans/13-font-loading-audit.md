# Plan 13 — Font loading and typography performance audit

## Goal
Reduce unnecessary font downloads and prevent typography from delaying or shifting the initial page render, while preserving the approved visual identity and Romanian language coverage.

## Repository context
The root layout currently imports Geist, Geist Mono and Montserrat through `next/font/google`. Montserrat is configured with the `latin` and `latin-ext` subsets and weights 600, 700 and 900. Geist and Geist Mono are also configured globally. The application’s official typography uses Montserrat, so any font reduction must preserve the intended design and diacritic support.

## Scope
1. Inventory font families, weights and CSS variables actually used by public and admin routes.
2. Identify whether Geist and Geist Mono are used in visible UI or are unused global downloads.
3. Verify Montserrat weights and subsets against real rendered text, including Romanian diacritics.
4. Reduce unused weights or families only when the design remains correct.
5. Review font-display behavior, preload output and layout stability.
6. Confirm font assets are self-hosted/served through the Next.js font pipeline as intended.
7. Measure the impact on transfer size, render timing and CLS.

## Implementation guidance
- Search stylesheets, components and generated CSS for every font-family variable and font-weight usage.
- Do not infer that a configured font is unused solely because it is not obvious in the root layout; inspect inherited styles and route-specific components.
- Preserve Montserrat where required by the brand.
- Keep `latin-ext` coverage wherever Romanian diacritics may appear. Do not remove it for a small byte reduction.
- Remove unused Geist or Geist Mono configuration only after proving no route, component or code sample depends on it.
- Avoid downloading many separate font weights if a smaller configured set satisfies actual usage.
- Verify generated font files are emitted and cached correctly in production.
- Use a font-display strategy that keeps text readable while fonts load; avoid invisible text.
- Ensure fallback fonts have reasonably compatible metrics to limit layout shift.
- Avoid manually adding preload hints if Next.js already generates the correct preload; duplicate preloads can waste bandwidth.
- Keep typography consistent across public and admin interfaces.

## Tests
- Search/inspection documents all actual font-family and weight usage.
- Romanian diacritics render correctly in headings, body text, buttons and forms.
- Production build emits only the required font assets and preload hints.
- No duplicate font requests occur across route navigation.
- Text remains visible during font loading.
- Visual regression checks show no unintended typography or layout changes.
- Web Vitals and transfer-size measurements are compared before and after.

## Acceptance criteria
- Unused font families or weights are removed where verified safe.
- Required Romanian glyph coverage and brand typography are preserved.
- Font requests and/or layout stability show a measurable improvement, or the audit records that the current configuration is already appropriate.
- No manual preload or fallback change introduces a regression.

## Out of scope
- Replacing the official Montserrat typography.
- Removing Romanian extended Latin glyph coverage.
- Redesigning typography or changing the visual identity.
- Introducing a third-party font service.

## Audit results and decisions (2026-12-29)

Measured on a production build, before any change:

| Font | Used by | Downloaded |
| --- | --- | --- |
| Montserrat (`latin`, `latin-ext`) | all text (`body`, `font-sans`, `font-serif`) | preloaded on every page |
| Geist | nothing: `--font-geist-sans` is never read | preloaded on every page |
| Geist Mono | `font-mono` recovery codes and one `<code>` key, both in admin two-factor | preloaded on every page |

- Each page preloads 4 files, 157,328 bytes transferred; 2 of them (Geist) render nothing on public pages.
- Weights in use: `font-normal`, `font-medium`, `font-semibold`, `font-bold`, and 700 from `strong`/`th`. Nothing asks for 800 or 900.
- The weights of a family share one variable file per subset, so dropping a weight saves CSS only, not font bytes.
- Only 600 and above are declared, so 400 and 500 text renders at 600. This is the approved look.
- `font-display: swap`, the metric-matched `Montserrat Fallback`, self-hosting and immutable caching already work.

Decisions:

1. Remove Geist and Geist Mono. Monospace text uses the system font (Tailwind's default `--font-mono`).
2. Montserrat: keep both subsets and weights 600 and 700, remove 900. Do not add 400 or 500, and do not drop `weight` (the full range would make body text lighter).
3. Keep the default `display`, preload and fallback settings; add no manual preload.
4. Tests: `frontend/e2e/fonts.spec.ts`, its own `fonts` group in `scripts/check.py` and `ci.yml`.
