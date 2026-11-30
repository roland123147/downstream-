# Downstream MVP - UI and Interaction Plan

## Design Source and Review Status

The requested `/design` directory was not present in the supplied workspace. The available design source is the tagged file:

- `C:\Users\USER\Downloads\Downstream_ Interactive Prototype.html`

This plan treats that interactive HTML prototype as the source of truth for layout, states, components, copy patterns, sample data labels, and interactions. Its implementation is an HTML/CSS/JavaScript prototype and is not a production architecture.

## Final MVP Screen List

### Citizen app

1. Live feed
   - Header with Downstream brand and `Sample Data` label in the prototype.
   - Live-feed / zone-map segmented navigation.
   - Category and severity filters.
   - "My Reports" view.
   - Incident cards.
   - Floating `Report Water Issue` action.

2. Zone map
   - Schematic Harare drainage map.
   - Approximate incident markers and privacy-radius note.
   - Map tap opens a compact incident preview.
   - Preview includes severity, title, approximate location, basin, confirmation count, and confirm action.

3. Report issue bottom sheet
   - Duplicate warning and confirm-existing action.
   - Three-step flow: photo, category/location details, submission confirmation.
   - Simulated photo upload and category suggestion states.
   - Optional landmark/note field.
   - Tracking ID and live-feed confirmation on completion.

### Organisation dashboard

4. Triage queue
   - Workspace selector.
   - Triage, exact-location map, field teams, and summary/export navigation.
   - KPI cards.
   - Filterable incident table.
   - Team assignment and status controls.

5. Exact location map
   - Organisation-only schematic map with exact incident pins.
   - Select a pin to open the incident drawer.

6. Field teams
   - Team cards showing availability, nearest active work, and assigned reports.

7. Monthly summary/export preview
   - Reports received.
   - Community-confirmed count.
   - Resolved count.
   - Median dispatch time.
   - Most reported basin.
   - Counts by category.
   - PDF/CSV export action.

8. Incident detail drawer
   - Exact GPS shown only to organisation responders.
   - Original-photo slot.
   - Description, basin, category, severity, status, and team.
   - Community confirmations.
   - Acknowledge, dispatch, and resolve actions.

## Design Tokens

### Brand, background, and text

| Token | Light | Dark |
|---|---:|---:|
| Brand/primary | `#0284C7` | `#0284C7` |
| App background | `#FAFAFA` | `#0B0B0C` |
| Card | `#FFFFFF` | `#131315` |
| Well / muted surface | `#F4F4F5` | `#1B1B1E` |
| Border | `#E4E4E7` | `#2A2A2E` |
| Main ink | `#09090B` | `#FAFAFA` |
| Body text | `#3F3F46` | `#D4D4D8` |
| Muted text | `#52525B` | `#A1A1AA` |
| On-brand text | `#FFFFFF` | `#04202E` |

The prototype dark theme contains `#38BDF8` for some brand surfaces. The production implementation will use `#0284C7` consistently for primary buttons and active tabs as required.

### Severity

Severity colours are reserved for severity/status treatment and must not be reused as decorative brand colours.

| Severity/status | Light text | Light background | Light border | Dark text | Dark background | Dark border |
|---|---:|---:|---:|---:|---:|---:|
| Critical | `#DC2626` | `#FEF2F2` | `#FECACA` | `#F87171` | `#2A1215` | `#5B1F25` |
| Serious | `#B45309` | `#FFFBEB` | `#FDE68A` | `#FBBF24` | `#2A2008` | `#5A4413` |
| Moderate | `#3F3F46` | `#F4F4F5` | `#D4D4D8` | `#D4D4D8` | `#1B1B1E` | `#3F3F46` |
| Resolved | `#047857` | `#ECFDF5` | `#A7F3D0` | `#34D399` | `#0B2A20` | `#14532D` |

Moderate is always neutral grey, not red or yellow.

### Typography

- UI: Inter, weights 400, 500, and 600.
- Data and technical identifiers: JetBrains Mono, weights 400 and 500.
- Page heading: 20px / 600 / -0.02em.
- Mobile detail heading: 18px / 600 / -0.02em.
- Card title: 15px / 600 / -0.01em.
- Body: 14px / 1.45.
- Muted and support text: 12px.
- KPI: 28px / 600 / -0.03em.
- Tabular numerals enabled.

### Spacing and shape

- Base 4px rhythm, with common 8px, 12px, 16px, 20px, 24px, and 28px values.
- Cards: 12px radius and 16px padding.
- Buttons and inputs: 8px radius.
- Panels and bottom sheets: 16px top corners.
- Phone frame: 24px radius.
- Segmented controls: 10px outer radius and 8px inner radius.
- Pills and floating actions: pill radius.
- Thin 1px borders.

## Shared Components

- Sticky top bar.
- Brand identity.
- Sample-data badge.
- Segmented control.
- Filter chips.
- Severity/status pill.
- Incident card.
- Approximate-location map.
- Bottom sheet.
- Photo upload/drop area.
- Loading/scan state.
- Primary, secondary, text, and disabled buttons.
- Dashboard side navigation.
- KPI card.
- Incident table.
- Team selector.
- Incident detail drawer.
- Toast notification.
- Export action.

## Citizen Data Shown

Incident cards and previews show:

- Incident title.
- Severity.
- Confirmation status: `Community Verified` only at 2 or more distinct confirmations.
- Relative report age.
- Approximate public location label.
- Basin/zone label.
- Short description.
- Confirmation count.
- Current status.
- Action to add or remove the current device confirmation.

Public responses must never include exact GPS or original photo URLs. Public map positions use an approximate zone. Citizens may see only their own report tracking state and public incident data.

## Organisation Data Shown

Organisation screens show:

- Incident ID.
- Exact GPS.
- Title and description.
- Category and severity.
- Basin/zone.
- Status.
- Confirmation count.
- Report age.
- Assigned team.
- Recent confirmation events.
- KPI and summary values.

All prototype totals and named workspaces are sample operational data. Real products must not display these as verified or real statistics.

## Interaction Specification

### Live feed

- Default view is live feed.
- Categories available in the real MVP are exactly:
  - `Flooding & Drains`
  - `Sewage`
  - `Polluted Stream`
- Severity filter includes Critical, Serious, Moderate, and no invented category.
- Resolved items use the resolved status treatment.
- `My Reports` shows reports created by the current anonymous device account.
- Confirm toggles one confirmation for the current device; only one confirmation per device and incident is allowed.
- Confirmed state uses an active button treatment.

### Zone map

- Switching to zone map replaces the feed.
- Selecting a marker sets the selected incident preview.
- No exact address or exact pin is public.
- The map copy explicitly states that it is schematic and approximately located.

### Report flow

1. Opening the report sheet starts at the duplicate-check step.
2. If a nearby incident is returned by duplicate lookup, the citizen may confirm the existing report or explicitly report a separate issue.
3. The photo step accepts a photo or file, compresses on the client, and shows a processing state.
4. Optional automation may show a category suggestion labelled `Suggested`, never `Verified` or `AI verified`.
5. The citizen may correct the category to one of the three allowed categories.
6. The location step captures GPS and shows a concise explanation that exact GPS is stored privately and public data is approximate.
7. The citizen may add an optional landmark or note.
8. Submission creates the incident and queues it offline if the network is unavailable.
9. A tracking ID is shown after successful submission.

The prototype's category-suggestion labels and image scan animation are demonstrations only.

### Confirmations

- Confirmation is one per distinct hashed device ID per incident.
- 2 or more confirmations sets `Community Verified`.
- 1 confirmation means awaiting confirmation.
- Public copy must not imply police, utility, or authority validation.

### Dashboard triage

- Selecting a row opens incident details.
- Organisation filters may include category, severity, and status.
- Team assignment updates the incident team.
- Assigning a team changes status to `in_progress` only through the allowed workflow.
- Status transitions:
  - `open` -> `acknowledged`
  - `acknowledged` -> `in_progress`
  - `in_progress` -> `resolved`
- Backward or skipped transitions are not allowed in the MVP API.
- Resolved incidents cannot receive a new team assignment.

### Incident drawer

- Acknowledge changes `open` to `acknowledged`.
- Dispatch changes `acknowledged` to `in_progress`; a default team may be assigned only through the API/UI workflow if no team is selected.
- Mark resolved changes `in_progress` to `resolved`.
- The workflow controls disable unavailable transitions.

### Export

- MVP export is a generated monthly summary.
- The UI must distinguish live organisation data from demo data.
- The prototype export is illustrative and must not imply that a PDF/CSV file exists when using demo mode.

## Light and Dark Mode

- Follow the operating-system colour scheme by default.
- Preserve a manual light/dark override.
- Ensure brand blue, severity colours, borders, and muted text meet readable contrast.
- Dark mode must not replace severity colours with brand blue.
- Dark primary buttons use `#0284C7` with white text.
- Active tabs use the brand token and a clear selected state; neutral card text is not required for active navigation.

## Language and Honesty Rules

- No emojis in UI copy or icons.
- No invented partner names or real organisation names.
- No "AI verified", "verified photo", or similar authority claims.
- Use `Suggested` for category/image suggestions.
- Use `Community Verified` only for 2 or more distinct confirmations.
- Label every demo screen and demo dataset `Sample data` or `Sample operational data`.
- Public approximate locations are described as approximately 150m.
- Exact GPS and original photos are organisation-only.

## Open Implementation Questions

1. Which MapLibre basemap/style and tile provider should be used, and can usage stay within the MVP budget?
2. What Harare basin and zone values should be used in the real MVP: fixed zone names, geocoded neighbourhoods, or basin polygons?
3. Should `My Reports` use a private random device ID only, or also provide a more durable anonymous account without login?

## Decisions Confirmed During Implementation

- Both `admin` and `responder` can view exact locations and advance the status workflow; only `admin` can assign teams.
- Monthly summary/export is intended for administrators only. It is not implemented in the current phase.
- Keep `eu-west-1` as the deployment default unless a later region review confirms service availability and pricing for `af-south-1`.
- Organisation photo downloads stay disabled until a server-side EXIF-stripping pipeline is implemented.
