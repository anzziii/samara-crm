# iPhone Owner reports date-control QA

## Evidence

- Source visual truth: `C:\Users\anzi2\.codex\codex-remote-attachments\019fa8a6-d3a2-7fc2-8fc6-70e4733474d1\08FD4C1A-72A6-4056-A33C-9E7583566F2E\1-Photo-1.jpg`
- Production implementation screenshot: `C:\Users\anzi2\Documents\Samara Booking System\design-qa-owner-reports-iphone-date-controls.png`
- Focused side-by-side comparison: `C:\Users\anzi2\Documents\Samara Booking System\design-qa-owner-reports-iphone-comparison.png`
- Production route: `https://samara-crm-production.vercel.app/reports`
- State: signed-in owner report, All dates selected, both date fields empty
- CSS viewport: 393 × 852 pixels at device scale factor 1
- Source pixels: 1129 × 1280
- Implementation pixels: 378 × 819 (browser capture excludes its 15 px scrollbar area)
- Comparison pixels: 756 × 368
- Comparison normalization: removed the source device-status area, scaled the remaining 1129 × 1100 app crop to 378 × 368, and compared it with the matching 378 × 368 production crop

## Findings and comparison history

- [P1 resolved] Real iPhone date fields ignored the grid track width and overflowed into one joined pill.
  - Earlier attempt: styled two visible native `input[type="date"]` elements and hid only their browser indicators. This looked correct in desktop emulation but still collided in the user’s iPhone capture.
  - Final fix: the visible boxes are now fixed-width Samara controls constrained by the two-column grid. Each native iOS date input is a transparent overlay contained inside its own box, so it can open the native picker without controlling layout.
  - Post-fix evidence: From ends at x 161.42, To begins at x 171.42, leaving a measured 10 px gap. Both visible boxes are 133.42 × 47 px and the page has no horizontal overflow.
- [P2 resolved] A selected native date updated the hidden input but initially did not update the custom label in automated interaction testing.
  - Fix: synchronize React state from the input event emitted by native and automated date selection.
  - Post-fix evidence: setting `2026-07-01` produces visible `01/07/2026` and the `has-value` state; clearing restores `Select date`.

## Full-view comparison evidence

The focused comparison shows the exact regression on the left and the production correction on the right. The real-iPhone source has two native fields flowing through their shared boundary. The final production view has two distinct controls, separate calendar icons, consistent padding, equal height, and a visible 10 px gutter. The surrounding heading, CSV action, filter actions, report summary, typography, colors, and card treatment remain unchanged.

## Focused-region comparison evidence

Production geometry at the 393 × 852 CSS viewport:

- From control: x 28, right 161.42, width 133.42, height 47
- To control: x 171.42, right 304.84, width 133.42, height 47
- Inter-control gap: 10 px
- Hidden From picker: x 29, right 160.42, width 131.42
- Hidden To picker: x 172.42, right 303.84, width 131.42
- Document width: 378 px
- Body width: 378 px
- Horizontal overflow: none

## Fidelity surfaces

- Fonts and typography: existing Fraunces display typography and UI font hierarchy are preserved; date prompts remain legible and selected dates use DD/MM/YYYY.
- Spacing and layout rhythm: the paired fields now respect the existing two-column grid with a stable 10 px gutter and equal 47 px touch targets.
- Colors and visual tokens: cream, white, forest green, border, muted prompt, and active All dates tokens are unchanged.
- Image and icon quality: existing Lucide calendar icons remain sharp and consistently aligned; no raster or approximate replacement assets were introduced.
- Copy and content: report values and labels are unchanged; empty controls say `Select date`, and selected dates use the requested display format.

## Verification

- Production date-field separation on mobile: passed
- Selected-date display (`2026-07-01` → `01/07/2026`): passed
- Clearing restores the empty prompt: passed
- Both dates remain required for a custom period: passed
- Native date picker remains the full-box tap target: passed
- Mobile horizontal overflow: none
- Browser console warnings/errors: none
- Lint, typecheck, 25 tests, and production build: passed
- GitHub Quality checks and Vercel deployment: passed

## Follow-up polish

- No remaining P0, P1, or P2 findings.

final result: passed
