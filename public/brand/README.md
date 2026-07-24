# Samara CRM Brand Asset Pack

Built from the supplied Samara logo and the locked Samara CRM UI palette.

## Locked UI palette

- Background: `#F6F2E9`
- Surface: `#FFFFFF`
- Surface 2: `#FAF7F1`
- Primary / brand green: `#2D5A3D`
- Primary hover / dark green: `#20442E`
- Main text: `#1F1D1A`
- Secondary text: `#69635B`
- Border: `#DED6C9`
- Confirmed: `#2D6A46`
- Pending: `#C2762C`
- Cancelled / conflict: `#B43A3A`
- Checked in: `#315F8C`
- Checked out: `#6B6B68`

Typography direction: **Fraunces** for display/brand moments and **Inter** for UI text. Font files are not included.

## Best files for Codex

Start by giving Codex `CODEX_INTEGRATION_PROMPT.md` together with this whole folder.


1. Copy this entire folder to `public/brand/`.
2. Use `svg/adaptive/*-adaptive.svg` for flexible UI placement.
3. Use `svg/color-variants/logo-full-primary.svg` on cream/white screens.
4. Use `svg/color-variants/logo-full-white.svg` on the primary green background.
5. Use `app-icons/app-icon-primary.svg` for the installed app icon source.
6. Use `favicons/favicon.ico` plus `favicons/favicon.svg` for browsers.
7. Merge `code/samara-brand.css` or `code/tailwind-samara-theme.ts` into the app.
8. Copy the tags from `code/head-snippet.html` into the app shell.

## Asset groups

- `source/`: Original uploaded PNG and a cleaned transparent master.
- `svg/adaptive/`: Monochrome vectors using `currentColor`.
- `svg/color-variants/`: Fixed primary, dark, ink, secondary, white and cream vectors.
- `svg/background-lockups/`: Ready-made logo/background combinations.
- `png/transparent/`: Transparent PNG exports at practical UI sizes.
- `webp/transparent/`: Lossless transparent WebP exports.
- `app-icons/`: UI icons, full-bleed iOS/App Store icons, Android/PWA icons, adaptive Android starter assets and maskable sizes.
- `favicons/`: SVG, ICO and common PNG favicon sizes.
- `code/`: CSS tokens, Tailwind tokens, web manifest, React starter and HTML head tags.
- `preview/`: Brand sheet and browser preview.

## Usage rules

- Preferred light UI logo: primary green on cream or white.
- Preferred dark/green UI logo: white or cream.
- Do not stretch, skew, add shadows, add gradients, or recolor outside the supplied palette.
- Keep clear space around the logo equal to roughly 8% of its rendered width.
- Use the full logo at 160 px wide or larger. Below that, switch to the monogram/app mark.
- For 16–48 px contexts, use the favicon or monogram, not the full roofline logo.

## Important implementation note

`currentColor` works when the SVG is inline or imported as a React/SVGR component. An SVG loaded through a regular external `<img>` may not inherit the parent text color. Fixed-color variants are included for that reason.
