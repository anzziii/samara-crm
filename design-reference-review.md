# Samara UI reference study and implementation

Reviewed 20 October 2026. Goal: make daily resort work easier for a small team using phones and desktop browsers.

## References and how they fit

| Reference | Useful principle | Application to Samara |
| --- | --- | --- |
| [Little Hotelier mobile](https://www.littlehotelier.com/mobile-app/) | Reservations, arrivals, departures and payments should be practical from a phone. | Prioritize current property operations, readable labels and predictable touch controls. |
| [Cloudbeds dashboard](https://myfrontdesk.cloudbeds.com/hc/en-us/articles/16873372577435-Get-to-know-your-new-Dashboard) | Group relevant daily reservation information so staff can find and act on it quickly. | Retain the existing Home operations groups; clarify that the summary counts are pending arrivals and departures. |
| [Linear UI redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) | Reduce visual noise, align controls, and distinguish navigation from content through a consistent hierarchy. | Use Inter consistently within the operational app, simplify heading weights and sizes, and use calm sage/white surfaces with the existing forest-green identity. |
| [Carbon data tables](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines) | Put search, filters and display settings in clear toolbars, with consistent row sizing and alignment. | Add visible filter labels and month shortcuts; keep readable view controls outside the scaled sheet; align money headers and values. |
| [Carbon forms](https://www.carbondesignsystem.com/building-blocks/core/patterns/forms) | Group related fields, make requirements clear, and use deliberate section and field spacing. | Keep one-page booking entry, with six section shortcuts, numbered headings, clearer guidance, and larger labels. |

These are adapted principles, not claims that Samara duplicates these products. The recommendations below come from the captured Samara flow and its existing code.

## Current-flow audit

Screenshots from this audit are saved locally in `.artifacts/ui-reference-review-2026-10-20/`. They contain property records and are not included in source control.

| Step | Surface | Health and finding | Improvement |
| --- | --- | --- | --- |
| 1 | Home | The property operations groups already match staff tasks. The summary showed “Arrivals” and “Departures” while counting only pending actions, creating a mismatch with completed stays still shown below. | Label those metrics “Due to arrive” and “Due to depart.” Give phone metrics two columns so their labels remain readable. |
| 2 | Bookings | Search, monthly filtering, full-row navigation and PDF shortcuts work. Fit Sheet provides the requested overview, but small text makes it unsuitable for detailed reading on a phone. The single toggle did not show the two modes together. | Provide explicit Fit sheet / Actual size buttons, retain the default overview, visibly label filters, add All dates / This month / Next month shortcuts, and align numerical columns. |
| 3 | New booking | Logical field groups and optional payment details already exist. The long form required scrolling back through many fields to revisit a section, and mobile field labels were small. | Add sticky section shortcuts that preserve values, number the headings, explain required fields and INR, and improve label size and spacing. |
| 4 | Calendar | The five-unit sheet, historical stays and full-sheet overview support the established workflow. Returning to the current date required month navigation and scrolling. | Add Today navigation directly to the current date. Use the same view selector as Bookings. |
| 5 | Booking details | Stay dates, balance and primary actions are already grouped well. Repeated decorative section typography competes with operational information. | Apply the shared Inter hierarchy and more consistent heading sizing while keeping the action layout. |

Baseline screenshots: `01-home-before.png`, `02-bookings-before.png`, `03-booking-form-before.png`, `04-calendar-before.png`, `05-booking-detail-before.png`.

## Implementation scope

- Preserve the existing forest-green brand and authentication artwork.
- Keep the single-sheet booking and calendar layouts and Fit Sheet as the default.
- Use Inter for operational headings, controls and data; retain the existing brand assets.
- Increase phone form-label and helper-text sizes without changing the numeric keyboard behavior.
- Keep red undo actions, existing confirmation PDF design, permissions, availability validation and payment calculations.
- Keep search/status selections when switching booking-month shortcuts.
- Recalculate sheet dimensions when its content changes, including a month change.
- Hide the mobile-only menu control on desktop when the sidebar is already present.

## Verification and limits

The captured production flow was reviewed without changing booking or payment records. A temporary, development-only fixture rendered the actual form and sheet components with sample data for interaction checks; it was removed before the production build. Browser layout checks cover phone, tablet and desktop widths. This is a targeted UI review, not a complete screen-reader or native-device accessibility certification.

## Further opportunities

For a future dedicated pass, the highest-value additions would be optional larger-text reading controls for sheet details, a compact reservation detail drawer, and clearer separation of historic record-cleanup reminders from today's operational alerts. These need their own workflow review so staff retain the familiar one-tap access and the owner’s preferred sheet layout.
