# Let's Go Karting — Design System & Prototype Specification

> **Stage:** Stage 8 visual design reference — source-controlled prototype delivered; native Figma authoring deferred  
> **Repository baseline:** `main` at `c33afb403ec335f9f7f707d38ed515974e57bae5`  
> **Figma file:** [Let's Go Karting — Racing Simulator Design System](https://www.figma.com/design/XGoEzSny3KHYE5mFSKadzl)  
> **Figma file status:** Created, but currently contains only the default empty `Page 1`. Editable pages, variables, components and screens have **not** yet been authored because the Figma MCP Starter-plan tool-call limit was reached during discovery. The layouts and tokens below are the build specification, not a claim that those Figma assets already exist.

## 1. Product and visual direction

A premium motorsport engineering interface for a deterministic kart simulator. It should feel like a modern race-engineering workstation: precise, calm, legible at speed, and free from arcade decoration.

- Canvas: near-black and charcoal surfaces, crisp white primary text, cool neutral supporting text.
- Accent: restrained lime green for primary actions, selected states and positive performance deltas.
- Warning semantics: amber for caution / approaching limits; red for critical states and errors.
- Instrumentation: tabular numerals, strong hierarchy, clear units, restrained separators, compact telemetry labels.
- Depth: subtle surface elevation and fine borders; no large decorative gradients, neon glows or gratuitous effects.
- Accessibility: do not rely on color alone for tyre or warning state; pair status color with labels, iconography or numeric values. Preserve high contrast and visible keyboard focus.

The existing web app already uses Inter and a dark base palette. Its current CSS establishes the core neutrals (`#0b1016`, `#0e151d`, `#101821`, `#26313b`, `#e8edf2`, `#8b99a6`). Lime is a requested design-system accent and is a proposed Figma token; it is not yet an application CSS token.

## 2. Foundations and variables

Use a compact token architecture appropriate to the available Figma Starter plan: one mode per collection. Keep raw primitives separate from semantic roles. Bind component fills, strokes, gaps, padding and corner radii to semantic variables wherever supported. Do not create Light/Dark modes in this file unless the plan supports them; the product direction for this stage is dark-only.

### 2.1 Color primitives

| Variable | Value | Role |
|---|---:|---|
| `neutral/950` | `#0B1016` | App canvas |
| `neutral/925` | `#0E151D` | Navigation / shell |
| `neutral/900` | `#101821` | Main panel |
| `neutral/850` | `#151F29` | Raised / hover surface |
| `neutral/800` | `#202A34` | Divider / subtle stroke |
| `neutral/750` | `#26313B` | Standard border |
| `neutral/600` | `#71808D` | Tertiary text |
| `neutral/500` | `#8B99A6` | Secondary text |
| `neutral/100` | `#E8EDF2` | Primary text |
| `neutral/0` | `#FFFFFF` | High-emphasis text |
| `lime/500` | `#B7F34A` | Primary accent |
| `lime/600` | `#9BD532` | Hover / stronger accent |
| `lime/900` | `#263A12` | Selected accent surface |
| `amber/500` | `#F0B44D` | Warning |
| `red/500` | `#F45B5B` | Critical / error |
| `green/500` | `#72D69A` | Positive / within target |

### 2.2 Semantic color variables

Use these as component-facing variables, with values referencing the primitive palette:

| Semantic variable | Primitive | Intended binding scopes |
|---|---|---|
| `color/bg/canvas` | `neutral/950` | Frame fill, shape fill |
| `color/bg/navigation` | `neutral/925` | Frame fill, shape fill |
| `color/bg/panel` | `neutral/900` | Frame fill, shape fill |
| `color/bg/raised` | `neutral/850` | Frame fill, shape fill |
| `color/bg/accent` | `lime/500` | Frame fill, shape fill |
| `color/bg/accent-subtle` | `lime/900` | Frame fill, shape fill |
| `color/text/primary` | `neutral/100` | Text fill |
| `color/text/secondary` | `neutral/500` | Text fill |
| `color/text/tertiary` | `neutral/600` | Text fill |
| `color/text/on-accent` | `neutral/950` | Text fill |
| `color/border/subtle` | `neutral/800` | Stroke |
| `color/border/default` | `neutral/750` | Stroke |
| `color/state/positive` | `green/500` | Shape fill, text fill, stroke |
| `color/state/warning` | `amber/500` | Shape fill, text fill, stroke |
| `color/state/critical` | `red/500` | Shape fill, text fill, stroke |

### 2.3 Spacing and geometry variables

Use a 4 px base unit and apply consistent spacing across app surfaces.

| Variable | Value |
|---|---:|
| `spacing/1` | 4 px |
| `spacing/2` | 8 px |
| `spacing/3` | 12 px |
| `spacing/4` | 16 px |
| `spacing/5` | 20 px |
| `spacing/6` | 24 px |
| `spacing/8` | 32 px |
| `spacing/10` | 40 px |
| `spacing/12` | 48 px |
| `spacing/16` | 64 px |
| `spacing/20` | 80 px |

| Variable | Value |
|---|---:|
| `radius/none` | 0 px |
| `radius/xs` | 4 px |
| `radius/sm` | 6 px |
| `radius/md` | 8 px |
| `radius/lg` | 12 px |
| `radius/xl` | 16 px |
| `radius/pill` | 999 px |
| `stroke/hairline` | 1 px |
| `stroke/strong` | 2 px |

### 2.4 Typography variables and styles

Use **Inter**, which is the established application typeface. Use tabular numerals for all changing measurements and timing values. Avoid a second display font.

| Figma text style | Size / line height | Weight | Usage |
|---|---:|---|---|
| `Display / 01` | 48 / 52 px | Bold | Main menu hero |
| `Heading / 01` | 36 / 40 px | Bold | Primary screen title |
| `Heading / 02` | 28 / 34 px | Semi Bold | Section title |
| `Heading / 03` | 20 / 26 px | Semi Bold | Card / panel title |
| `Body / Large` | 16 / 24 px | Regular | Explanatory content |
| `Body / Medium` | 14 / 20 px | Regular | Default UI copy |
| `Label / Medium` | 12 / 16 px | Semi Bold | Control labels |
| `Micro / Uppercase` | 10 / 14 px | Bold, tracking 12% | Instrument labels |
| `Numeric / Large` | 56 / 60 px | Bold, tabular | Speed / primary metric |
| `Numeric / Medium` | 24 / 28 px | Semi Bold, tabular | RPM / lap time |
| `Numeric / Small` | 14 / 18 px | Medium, tabular | Compact telemetry |

**Proposed CSS code syntax convention:** use `var(--lgk-...)` names for design-token handoff (for example `var(--lgk-color-bg-canvas)`). These custom properties are a design specification only; React/CSS token implementation is explicitly out of scope for this stage.

## 3. Figma file structure

Create these five pages in this order:

1. **01 — Foundations & Variables**  
   Color primitive swatches, semantic color roles, spacing scale, corner radii, stroke weights, type scale, and examples showing variable-bound properties. Include copyable token names and CSS variable references.

2. **02 — Typography & Component Library**  
   Typography specimens and reusable components with documented properties and variants. Keep component masters on this page and use instances on product screens.

3. **03 — Main Application Screens**  
   Main menu, kart selection, track selection, kart garage/configuration, pause, settings and race results.

4. **04 — Driving HUD & Telemetry**  
   First-person HUD, single-speed and sequential variants, instrumentation component inventory, tyre-position mapping, lap timing, track map and detailed telemetry dashboard.

5. **05 — Responsive Layouts**  
   Desktop, compact desktop, tablet and mobile compositions for navigation, selection cards, settings, results and telemetry. Use constraints and Auto Layout rather than flattened compositions.

## 4. Screen specifications

### 4.1 Main menu

**Primary frame:** 1600 × 900 px.  
A full-width dark application shell with a restrained brand mark and top-level navigation. Large title, concise simulator descriptor, primary “Start driving” action and secondary “Garage”, “Tracks” and “Settings” actions. Provide a quiet status strip for simulation readiness and selected kart/track. Avoid a generic game-lobby aesthetic.

### 4.2 Kart selection

**Primary frame:** 1600 × 900 px.  
Three comparable, reusable kart cards sourced from the current repository catalogue:

- **Rental 4-stroke** — id: `rental-4-stroke`; single-speed gearbox.
- **2-stroke sprint kart** — id: `sprint-2-stroke`; single-speed gearbox.
- **125cc shifter kart** — id: `shifter-125`; sequential gearbox.

Cards show the actual preset name, gearbox type, selection state and a concise configuration summary. Do not add manufacturer badges, unverified make/model, manufacturer specifications, measured performance claims or uncalibrated power claims. Provide selected, hover, focus and disabled states.

### 4.3 Track selection

**Primary frame:** 1600 × 900 px.  
Three reusable track cards, using the current catalogue names and IDs:

- **Club Circuit** — id: `club-circuit`.
- **Grand Circuit** — id: `grand-circuit`.
- **Technical Circuit** — id: `technical-circuit`.

Use a clean vector track-map motif derived from each canonical circuit layout when the actual geometry is available to the design workflow. Show the selected state, compact circuit summary and a clear “Select track” action. Do not invent lap distance, lap records, corner counts, elevation gain or track records.

### 4.4 Kart garage and configuration

**Primary frame:** 1600 × 900 px.  
Three-column layout: kart preview / configuration categories / property editor. Separate vehicle configuration from simulation controls. Label values as configured presets or user adjustments. Provide control states for toggles, segmented options, sliders, numeric inputs and reset-to-preset. Only expose a property when its current definition exists; do not suggest the example powertrain presets are manufacturer-calibrated.

### 4.5 Driving environment with first-person HUD

**Primary frame:** 1920 × 1080 px; compact variants at 1600 × 900 and 1280 × 720 px.  
The 3D track viewport remains the dominant visual layer. HUD overlays sit in clear, stable zones with subtle opaque/dim backing surfaces only where needed. Keep the road apex and the central forward view unobstructed.

- Upper-left: lap counter, current lap time, best lap and delta.
- Upper-right: compact track map, player marker and sector indication.
- Lower-left: speed readout, unit, RPM strip and optional gearbox gear display.
- Lower-right: four tyre temperature indicators in a 2 × 2 arrangement with explicit FL, FR, RL and RR labels.
- Bottom center: throttle and brake input indicators.

Use a minimal mode with only essential driving values and an expanded mode that reveals wheel/surface detail. Gear indicator visibility is data-driven, not a static kart-selection preference.

### 4.6 Pause menu

**Primary frame:** 1600 × 900 px.  
Centered, restrained pause panel over a dimmed driving view. Resume is primary; restart session, settings and exit are secondary actions. Destructive restart/exit use confirmation dialogs. Preserve the visible selected kart and track context.

### 4.7 Settings

**Primary frame:** 1440 × 900 px.  
Left-side category navigation and a right content panel. Sections for controls, camera, display, audio and simulation. Use labeled toggles, segmented controls and sliders with units. Show keyboard focus, disabled, modified and reset states. Do not invent currently supported settings as implemented functionality; label the mockup as a proposed settings UI.

### 4.8 Race results

**Primary frame:** 1600 × 900 px.  
Prominent finishing status and main time; table for position, kart preset, lap time and best lap only when the corresponding race/session data exists. In the static concept, mark unimplemented timing and ranking fields as mock data. Provide “Race again” and “Back to menu” actions. Do not imply a functioning race-session or race-results backend already exists.

### 4.9 Detailed telemetry dashboard

**Primary frame:** 1600 × 1000 px.  
Engineering workstation layout with a top session summary, main time-series/trace region, and a right-hand four-wheel detail column. Include speed, RPM, throttle, brake, longitudinal/lateral acceleration, engine state, gear, clutch slip/torque, axle torque, wheel speed, normal load, longitudinal slip, slip angle, force and contacted surface where populated. Use explicit units and distinguish unavailable data from zero.

Do not draw fictional live traces. Static mock values must carry a “DEMO DATA — NOT LIVE TELEMETRY” tag. A live view should show missing/unavailable states when the simulation does not provide a metric.

## 5. Driving HUD specification

### 5.1 Shared layout and hierarchy

- Speed is the primary lower-left numeric element, in **km/h**.
- Use `speedMps × 3.6` to present simulation speed in km/h; round only for display, not in the simulation.
- RPM appears as a horizontal bar with a numeric RPM label and the selected kart preset's configured maximum RPM as the redline reference. That configured maximum is a simulation assumption, not a calibrated or manufacturer value.
- Tyre temperatures occupy four individually labeled cells. Position labels are always visible: **FL**, **FR**, **RL**, **RR**.
- Lap and timing values sit above the main viewport edge and use tabular numerals.
- The track map is a simplified plan view of the selected canonical circuit geometry. It should orient with a stable heading and clearly show the player position.
- Throttle and brake are separate, simultaneously readable input channels with percentage values and a vertical/horizontal fill indicator.
- Warning levels must communicate through text/shape and color, with amber warning and red critical semantics.

### 5.2 Single-speed variant

Use for **Rental 4-stroke** and **2-stroke sprint kart** presets. Display speed, RPM, all four tyre cells, lap values, track map and throttle/brake. **Hide the gear indicator entirely**—do not show a neutral badge, “1”, or a disabled gear selector. The transmission's single-speed configuration must not be represented as a multi-gear instrument.

### 5.3 Sequential gearbox variant

Use for **125cc shifter kart**. Display the same base HUD plus a compact current gear numeral and shift context. Gear count and current gear are sourced from the selected kart's engine telemetry. The gear indicator is displayed only when `gearIndicatorVisible === true` (and the selected transmission supports multiple gears); otherwise remove the entire component from layout.

### 5.4 Sample values — visual mockups only

The following values are deliberately plausible-looking examples for layout review. They are not a calibration, performance claim or a record of a real session:

| HUD item | Single-speed concept | Sequential concept |
|---|---:|---:|
| Speed | 78 km/h | 96 km/h |
| Engine RPM | 4,800 / 6,000 | 12,800 / 15,000 |
| Gear | Hidden | 4 / 6 |
| FL tyre temperature | 74 °C | 78 °C |
| FR tyre temperature | 76 °C | 80 °C |
| RL tyre temperature | 81 °C | 84 °C |
| RR tyre temperature | 79 °C | 83 °C |
| Lap | 3 / 8 | 5 / 8 |
| Current lap | 00:48.321 | 00:45.918 |
| Best lap | 00:47.882 | 00:45.604 |
| Delta | +0.439 s | +0.314 s |
| Throttle | 68% | 82% |
| Brake | 0% | 0% |

Every screen containing this table's values must show a nearby **DEMO DATA — NOT LIVE TELEMETRY** annotation. In the running application, connect these displays to authoritative simulation/session telemetry and do not keep mock values as fallbacks that look live.

## 6. Reusable component inventory

Create these as native Figma components or component sets, using Auto Layout and variable-bound styles.

| Component / set | Recommended properties and variants |
|---|---|
| `Navigation / PrimaryItem` | Label, optional supporting text, Active / Default / Hover / Focus / Disabled |
| `Navigation / TopBar` | Brand, active destination, right-side status slot |
| `Button / Primary` | Small / Medium / Large; Default / Hover / Pressed / Disabled |
| `Button / Secondary` | Small / Medium / Large; Default / Hover / Pressed / Disabled |
| `Button / Ghost` | Small / Medium / Large; Default / Hover / Pressed / Disabled |
| `Card / Kart` | Kart name, gearbox type, selected state, disabled state |
| `Card / Track` | Track name, map slot, selected state, disabled state |
| `Selection / SegmentedControl` | Option labels; selected / unselected / disabled |
| `Selection / Toggle` | On / Off; default / focus / disabled |
| `Selection / Slider` | Min, max, current value, units, disabled |
| `Display / Speed` | Numeric value, unit; compact / expanded |
| `Display / RPMBar` | Current RPM, configured redline, warning threshold |
| `Display / GearIndicator` | Current gear and gear count; visible only for multi-gear configurations |
| `Display / TyreTemperature` | Corner (FL / FR / RL / RR), value, unit, state (normal / warning / critical / unavailable) |
| `Display / LapTiming` | Current lap, current time, best time, delta; delta positive / negative / neutral |
| `Panel / Telemetry` | Title, value, unit, status, optional trend indicator |
| `Panel / TelemetryTable` | Column labels, row definitions, selected row |
| `Map / TrackMiniMap` | Track outline, player marker, sector markers, current orientation |
| `Input / PedalIndicator` | Throttle / Brake; normalized value and percentage |
| `Dialog / Modal` | Title, description, action slots; standard / destructive |
| `Status / Badge` | Neutral / Positive / Warning / Critical / Unavailable |

Avoid exploding variants into large Cartesian products. Separate primary, secondary and ghost button sets; keep state variants meaningful. Expose text properties for per-instance labels and boolean properties for optional content. Document the behavior in the component description.

### 6.1 Interaction states

All interactive components must specify: default, hover, pressed, keyboard focus, selected (where relevant), disabled, loading (actions), and warning/error (where relevant). Modal dialogs additionally need open/closed, destructive confirmation, cancel and confirm states. Use a 2 px visible keyboard focus outline with adequate offset. For telemetry status, include normal, warning, critical and unavailable; never equate unavailable with zero.

## 7. Frame dimensions and responsive behaviour

| Target | Frame | Layout behaviour |
|---|---:|---|
| Desktop product screens | 1600 × 900 px | Full nav, multi-column content, spacious cards |
| Compact desktop | 1280 × 800 px | Reduced side padding, 2-column cards, compact panels |
| Tablet landscape | 1024 × 768 px | Collapsible side navigation, 2-column content |
| Tablet portrait | 768 × 1024 px | Top / bottom navigation pattern, single-column content |
| Mobile | 390 × 844 px | Single column, bottom navigation, stacked selection cards |
| Driving HUD desktop | 1920 × 1080 px | Four-zone HUD, dominant viewport |
| Driving HUD compact | 1280 × 720 px | Reduce secondary labels; retain speed, RPM, lap, track and inputs |
| Telemetry dashboard | 1600 × 1000 px | Resizable panel proportions; scrollable lower data region |

Use Auto Layout for card stacks, component internals, navigation and settings. Use fixed constraints for the viewport HUD anchors: top-left, top-right, bottom-left, bottom-right and bottom-center. HUD values must not overlap the viewport center at supported desktop sizes. In compact modes, collapse secondary wheel details into an expandable panel rather than removing essential speed, RPM, lap or pedal information. At narrow widths, stack cards and tables, keep touch targets at least 44 px, and make the telemetry data area horizontally scrollable where necessary.

## 8. Data accuracy and telemetry integration contract

The following mapping is based on the current source contracts and configuration catalogue at the documented `main` SHA. It describes UI bindings, not implementation performed in this stage.

| UI field | Current source | Availability / rule |
|---|---|---|
| Speed km/h | `SimulationSnapshot.telemetry.speedMps` (or snapshot velocity) | Available when telemetry is populated; display conversion × 3.6 |
| Engine RPM | `SimulationSnapshot.powertrain.rpm` | Available for configured powertrain |
| RPM redline | Selected `KartDefinition.powertrain.engine.maximumRpm` | Configured model parameter; not calibrated or a manufacturer spec |
| Gear / gear count | `EngineTelemetry.gear`, `gearCount` | Available for powertrain; display component only when `gearIndicatorVisible` |
| Gearbox type | `EngineTelemetry.transmissionType` / selected `KartDefinition` | Single-speed must hide gear UI; sequential displays it |
| Throttle / brake | `SimulationSnapshot.input.throttle`, `brake` | Normalized values, clamp/format for percent display |
| Wheel positions | `WheelSet` keyed by FL / FR / RL / RR | Use explicit corner IDs, never infer from array order |
| Wheel load / slip / force | `WheelDynamicsSnapshot` | Values include normal load, slip ratio, slip angle, longitudinal/lateral force |
| Contact surface | `WheelDynamicsSnapshot.surfaceId`, grip / rolling-resistance / roughness scales | Show surface name/status only when contact metadata exists |
| Tyre temperature | No current thermal-model value in `WheelDynamicsSnapshot`; `WheelTelemetry.temperatureC` type exists, but the current snapshot explicitly omits it | **Not available as live simulated temperatures**; show unavailable until a thermal model populates it |
| Lap count / lap time / best lap / delta | No race-session timing contract found in current telemetry snapshot | **Not currently supplied**; mockup-only until lap timing/session model exists |
| Track map | `TRACK_CATALOGUE` and canonical `TrackGeometry` | Geometry can inform the map outline; player progress / sectors require a valid world-to-track projection and session progress |

### 8.1 Current catalogue truth

Kart presets:
- `Rental 4-stroke` (`rental-4-stroke`): single-speed, centrifugal clutch.
- `2-stroke sprint kart` (`sprint-2-stroke`): single-speed, centrifugal clutch.
- `125cc shifter kart` (`shifter-125`): sequential, manual clutch, six configured forward ratios.

Tracks:
- `Club Circuit` (`club-circuit`).
- `Grand Circuit` (`grand-circuit`).
- `Technical Circuit` (`technical-circuit`).

The source comments explicitly state that public kart presets are example simulation assumptions, not manufacturer specifications or measured kart calibrations. Do not add engine manufacturer, horsepower, displacement for presets other than the explicit “125cc shifter kart” product label, top speed, lap record, or calibrated engine claims. A configured RPM ceiling may be used as an instrument reference but must be described as a configured simulation assumption.

## 9. Delivery checklist and limitations

### Figma deliverable status

- [x] New editable Figma Design file created.
- [x] File session created.
- [x] Available libraries inspected and relevant component/token discovery attempted.
- [x] Blank file structure and font inventory discovery attempted.
- [ ] Five requested pages created.
- [ ] Native editable screen frames created.
- [ ] Variable collections, tokens and bound properties created.
- [ ] Reusable components and variants created.
- [ ] Auto Layout and responsive constraints applied to the actual Figma frames.
- [ ] Visual validation of completed Figma pages.
 
**Blocking issue:** Figma MCP rejected a subsequent read-only `use_figma` request with the explicit error that the Figma MCP Starter-plan tool-call limit had been reached. The account reports one Starter team plan and a View seat. The Figma file itself was created, but no editable design objects have been added. The plugin error and workaround status were submitted to Figma feedback; no rate-limit bypass was attempted.

### Source-controlled visual prototype status

The standalone browser prototype is now implemented under `docs/design/prototype/`. It contains all nine screen concepts, the reusable visual component library, foundations, responsive examples, conditional HUD variants and local SVG artwork. It is a source-controlled design reference only; it does not implement React screens or change simulator behaviour. See Section 11 for the file map and usage notes.

### Scope boundaries

- This stage creates design assets and this specification only. React screens, CSS tokens, routing, controls, rendering changes, simulation telemetry changes, lap timing and race-session logic are out of scope.
- The Figma file is a blank editable Design file until the MCP plan limit is resolved and the pages/components are authored.
- Tyre temperatures and race timing values shown in conceptual HUD examples are mock-only; current simulation snapshot contracts do not supply these live metrics.
- Track illustrations must be based on the existing canonical track geometry, not invented track dimensions or records.
- Visual sample RPM and telemetry values are illustrative display examples, not calibrated operating points or manufacturer specifications.

## 10. Source references

- `apps/web/src/styles/global.css` — current Inter typography, dark application palette and existing responsive shell.
- `packages/simulation/src/vehicle/kart-configurations.ts` — three actual kart presets and their gearbox types.
- `packages/simulation/src/track/catalogue.ts` — authored three-track catalogue, display names, IDs and geometry inputs.
- `packages/simulation/src/contracts/telemetry.ts` — input, engine, wheel, vehicle and simulation snapshot telemetry contracts.
- `packages/simulation/src/contracts/track.ts` and `packages/simulation/src/track/*` — track definitions and canonical geometry pipeline.


## 11. Source-controlled prototype handoff

### 11.1 Directory structure

```text
docs/design/prototype/
  index.html
  tokens.css
  components.css
  screens.css
  prototype.js
  validate.mjs
  assets/
    kart-rental.svg
    kart-sprint.svg
    kart-shifter.svg
    track-club.svg
    track-grand.svg
    track-technical.svg
    track-scene.svg
```

### 11.2 Running the prototype

Open `docs/design/prototype/index.html` directly in a current browser. The experience is a static, offline-first visual showcase; it requires no backend, build process, package install, CDN, paid service, external image API or external font API. Styles, script and vector assets load through relative local paths. Inter is requested from the local system font stack, with an installed system sans-serif fallback when Inter is unavailable.

Vanilla JavaScript provides navigation between design sections and all nine screen concepts, selected kart and track state, conditional HUD gear rendering, confirmation dialogs, range and toggle states, and preview frame switching.

### 11.3 Design tokens

`tokens.css` is the central token source for:

- Colors and semantics: `--bg`, `--nav`, `--panel`, `--lime`, `--text`, `--muted`, `--border`, `--positive`, `--warning`, `--critical`, `--unavailable`.
- Typography: `--font`, `--mono`, `--fs-*`, `--fw-*`, `--lh-*`, `--tracking-wide`.
- Spacing: `--space-1` through `--space-20`.
- Corner radii: `--r-none`, `--r-xs`, `--r-sm`, `--r-md`, `--r-lg`, `--r-xl`, `--r-pill`.
- Borders and shadows: `--hairline`, `--stroke`, `--stroke-strong`, `--shadow-panel`, `--shadow-float`, `--focus-shadow`.
- Component dimensions and layout: `--control-sm`, `--control-md`, `--control-lg`, `--nav-width`, `--content-max`.
- Motion: `--fast`, `--standard`.

`components.css` consumes these tokens for reusable controls and common states; `screens.css` defines compositions and responsive behaviour. The application CSS and React runtime have not been modified. The CSS variable set is the handoff source for a future app implementation, not a claim that the product runtime currently consumes these tokens.

### 11.4 Component inventory

The browser component library demonstrates:

- Primary, secondary and ghost buttons, sizes, hover, focus and disabled states.
- Navigation items and active / disabled appearance.
- Kart and track selection cards, selected state and catalogue labels.
- Segmented controls, toggles and range sliders.
- Speed display, RPM bar with configured redline, sequential gear display.
- Individual FL, FR, RL and RR tyre temperature indicators with normal / warning / critical visual examples.
- Lap timing, throttle and brake indicators, telemetry cards and track minimap.
- Confirmation modal and neutral / positive / warning / critical / unavailable badges.

### 11.5 Screen concepts

All nine requested compositions are included in the Product screens section: main menu, kart selection, track selection, kart garage/configuration, first-person driving HUD, pause menu, settings, race results and detailed telemetry dashboard. Component library, foundations and responsive layouts are separate showcase sections available from the left navigation.

Kart and circuit cards use the actual repository catalogue names. Local SVG artwork is illustrative. The circuit map drawings are schematic and not to scale; no distance, lap record, corner count or unverified circuit measurement is displayed.

### 11.6 Responsive rules

Use the top preview controls for 1600 px desktop, 1280 px compact desktop, 768 px tablet and 390 px mobile. `screens.css` adapts navigation, content grids, selection cards, settings layout, telemetry panels and HUD overlays. At tablet width the side navigation collapses to a compact top navigation and cards reflow. At mobile width the UI becomes single-column, the navigation is horizontally scrollable, touch controls remain full-sized, the telemetry grid stacks, and the four tyre cells move to a compact four-across strip. The compact HUD retains speed, RPM, gear where relevant, lap context, circuit map, tyre positions and both pedal indicators.

### 11.7 HUD variants and sample-data policy

The default driving preview is the single-speed variant. Rental 4-stroke and 2-stroke sprint kart both hide the gear component completely; they do not display a neutral badge, a fixed gear number or a disabled gear selector. Selecting the 125cc shifter kart displays the sequential example with gear 4 / 6 and its configured RPM ceiling.

All numeric values in the static cockpit and result examples are illustrative. The prominent `DEMO DATA — NOT LIVE TELEMETRY` warning is repeated in the driving and results concepts and the telemetry dashboard. The current simulation contracts provide speed, engine RPM, gear, input and wheel dynamics fields but do not provide tyre temperature evolution or race-session lap timing. Those fields are explicitly described as demo-only, unavailable or not implemented. No telemetry or physics implementation has been changed in this stage.

### 11.8 CI validation

`validate.mjs` uses Node.js built-ins only. It checks required files, all nine screen identifiers, showcase sections, repository kart/track names, key HUD data labels, conditional gear display, token and component selectors, responsive breakpoints, local HTML references, SVG structure and JavaScript syntax. The existing GitHub Actions workflow runs this validator after the standard repository checks on Node.js 24.

### 11.9 Future Figma recreation

Native Figma authoring remains **deferred, not completed**. The Figma Design file linked at the top of this document was created, but remains empty because the earlier Starter-plan Figma MCP tool-call limit prevented creating native pages, variables, components or screens. The source-controlled prototype does not imply those objects exist in Figma.

When Figma work is revisited, reuse the existing file; create the five pages described in Section 3; translate the CSS token system into primitive and semantic Figma variables; create editable component sets from Section 6; build the nine screens using component instances and native text/vector layers; apply Auto Layout and responsive constraints based on Section 7; and visually compare the result against this browser prototype. Preserve the rule that the single-speed HUD omits the gear component entirely while the sequential variant conditionally includes it. Preserve every demo-data and unavailable-telemetry disclaimer.

The local browser prototype is the current source-controlled visual reference. Native Figma assets remain a future task.
