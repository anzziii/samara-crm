# Codex task: integrate the Samara CRM brand pack v2

The attached `Samara_CRM_Brand_Asset_Pack` folder is the approved brand source of truth. This v2 pack replaces the plain v1 launcher icon with the approved premium forest **S** icon.

## Required work

1. Copy the pack into the repository as `public/brand/` without renaming internal folders.
2. Keep the existing Samara full logo and UI colour system. The forest **S** is specifically the app launcher, PWA, browser favicon and app-avatar mark; do not replace the full Samara logo inside booking confirmations, reports or primary brand headers.
3. Replace every old launcher/favicon reference with the new files in `app-icons/` and `favicons/`. Remove cached or duplicate old icon files from the application repository.
4. For web/PWA, merge `code/manifest.webmanifest` and copy the tags from `code/head-snippet.html` into the root app shell or metadata configuration.
5. For Next.js App Router, map the 32 px icon to `app/icon.png`, the 180 px file to `app/apple-icon.png`, and keep the PWA files in `public/brand/`. For another framework, use its standard equivalent paths.
6. For iOS native builds, use `app-icons/ios/AppIcon.appiconset/`. For Android native builds, use `app-icons/android/` and the adaptive starter files.
7. Do not crop, recolour, add text, redraw the **S**, add more trees or apply another gradient. The 1024 px platform master is `source/app-icon-platform-master-1024.png`.
8. The approved gradient exception applies only to this app icon. The normal UI logos remain flat and must not receive effects.
9. Apply the UI tokens from `code/samara-brand.css` or `code/tailwind-samara-theme.ts`.
10. Clear favicon/PWA caches where relevant, then run lint, type-check and build.

## Completion checks

- Browser tab shows the forest **S**, not the old plain monogram.
- Installed PWA uses the new 192/512 icons.
- Apple touch icon uses the new 180 px icon.
- iOS/App Store artwork is RGB and contains no transparency.
- Android launcher uses the new artwork and remains readable under common masks.
- Full Samara logo usage elsewhere in the UI is unchanged.
- Summarise changed files and any framework-specific icon locations.
