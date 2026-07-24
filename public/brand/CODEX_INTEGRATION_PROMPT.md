# Codex task: integrate the Samara CRM brand assets

You are working inside the Samara CRM application repository. The attached `Samara_CRM_Brand_Asset_Pack` folder is the approved brand source of truth.

## Required work

1. Copy the pack contents into the app as `public/brand/` without renaming the internal folders.
2. Apply the tokens from `code/samara-brand.css` or `code/tailwind-samara-theme.ts`. Do not introduce a different primary palette.
3. Use `#F6F2E9` for the main background, white cards, `#2D5A3D` for primary actions and brand accents, `#20442E` for hover/pressed states, `#1F1D1A` for main text, `#69635B` for secondary text and `#DED6C9` for borders.
4. Use `logo-full-primary.svg` on login/onboarding, owner reporting, booking confirmation and printable views. Use the white full logo only on primary or dark-green surfaces.
5. Use the wordmark in compact headers. Use the monogram for collapsed sidebar, mobile launcher, app avatar and favicon contexts.
6. Add the favicon, Apple touch icon, web manifest and theme-color tags from `code/head-snippet.html`.
7. Merge the provided PWA manifest rather than creating conflicting icon paths.
8. Preserve logo proportions. Do not stretch, skew, add gradients, add shadows or recolor outside the supplied variants.
9. Keep at least 8% clear space around the full logo. Switch to the monogram below 160 px of available width.
10. Use Fraunces only for selected display/brand moments and Inter for application UI. Font files are intentionally not included.

## Status colors

- Confirmed: `#2D6A46`
- Pending: `#C2762C`
- Cancelled/conflict: `#B43A3A`
- Checked in: `#315F8C`
- Checked out: `#6B6B68`

## Completion checks

- No broken asset paths.
- Browser favicon works.
- Installed PWA icon works and the maskable icon has safe padding.
- iOS/App Store icon files contain no transparency.
- Logo contrast is correct in every placement.
- Booking, availability, confirmation, edit-history and owner-reporting screens use the same tokens consistently.
- Run lint, type-check and build commands and fix integration errors caused by this change.
- Summarize changed files and note any place where the app architecture required a different path.
