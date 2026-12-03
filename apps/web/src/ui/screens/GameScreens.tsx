import { useEffect, useMemo, useState } from "react";
import {
  generateTrackGeometry,
  KART_CONFIGURATIONS,
  TRACK_CATALOGUE,
  type KartConfigurationId,
  type SimulationSnapshot,
  type TrackCatalogueKey,
  type TrackDefinition,
  type WheelCorner,
} from "@letsgokarting/simulation";
import type { DrivingRuntime } from "../../integration/DrivingRuntime";
import type { KeyboardInputBindings } from "../../input/driving-input";
import type { DrivingPreferences } from "../../state/useDrivingPreferences";
import type { AppSection } from "../../state/navigation";

const KARTS = Object.entries(KART_CONFIGURATIONS) as [
  KartConfigurationId,
  (typeof KART_CONFIGURATIONS)[KartConfigurationId],
][];
const TRACKS = Object.entries(TRACK_CATALOGUE) as [TrackCatalogueKey, TrackDefinition][];
const WHEELS: readonly { corner: WheelCorner; short: string }[] = [
  { corner: "front-left", short: "FL" },
  { corner: "front-right", short: "FR" },
  { corner: "rear-left", short: "RL" },
  { corner: "rear-right", short: "RR" },
];

function Metric({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="metric-tile">
      <span>{label}</span>
      <strong className="numeric">{value}</strong>
      {unit ? <small>{unit}</small> : null}
    </div>
  );
}

function TrackMap({ track }: { track: TrackDefinition }) {
  const geometry = useMemo(() => generateTrackGeometry(track), [track]);
  const path = useMemo(() => {
    const points = geometry.samples.map((sample) => sample.position);
    const xValues = points.map((point) => point.x);
    const zValues = points.map((point) => point.z);
    const minX = Math.min(...xValues);
    const maxX = Math.max(...xValues);
    const minZ = Math.min(...zValues);
    const maxZ = Math.max(...zValues);
    const width = Math.max(1e-6, maxX - minX);
    const depth = Math.max(1e-6, maxZ - minZ);
    return (
      points
        .map((point, index) => {
          const x = 14 + ((point.x - minX) / width) * 272;
          const y = 14 + ((point.z - minZ) / depth) * 132;
          return `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(" ") + " Z"
    );
  }, [geometry]);
  return (
    <svg
      className="track-card-map"
      viewBox="0 0 300 160"
      role="img"
      aria-label={track.displayName + " canonical circuit outline"}
    >
      <path
        d={path}
        fill="none"
        stroke="#40505a"
        strokeWidth="15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={path}
        fill="none"
        stroke="#b7f34a"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="150" cy="14" r="3" fill="#f0b44d" />
    </svg>
  );
}

export function MainMenuScreen({
  kartId,
  trackId,
  onNavigate,
  onStart,
}: {
  kartId: KartConfigurationId;
  trackId: TrackCatalogueKey;
  onNavigate: (section: AppSection) => void;
  onStart: () => void;
}) {
  const kart = KART_CONFIGURATIONS[kartId];
  const track = TRACK_CATALOGUE[trackId];
  return (
    <section className="screen-page main-menu-screen">
      <div className="hero-panel panel">
        <div className="hero-copy">
          <p className="eyebrow lime">SIMULATOR / DRIVER WORKSPACE</p>
          <h1>Find your racing line.</h1>
          <p>
            Precision kart simulation built around deterministic vehicle dynamics, original circuits
            and a driver-first cockpit.
          </p>
          <div className="hero-actions">
            <button className="btn primary large" type="button" onClick={onStart}>
              START DRIVING <span aria-hidden="true">↗</span>
            </button>
            <button
              className="btn secondary large"
              type="button"
              onClick={() => onNavigate("karts")}
            >
              CHOOSE KART
            </button>
          </div>
        </div>
        <div className="hero-index" aria-label="Current configuration">
          <span>ACTIVE CONFIGURATION</span>
          <strong>{kart.displayName}</strong>
          <i>{track.displayName}</i>
          <small>Practice environment · no race session active</small>
        </div>
      </div>
      <div className="section-heading">
        <div>
          <p className="eyebrow">WORKSPACE</p>
          <h2>Simulator modules</h2>
        </div>
        <span>SELECT A WORKFLOW</span>
      </div>
      <div className="module-grid">
        {[
          ["karts", "01", "Kart selection", "Browse the three configured vehicle definitions."],
          ["tracks", "02", "Circuit catalogue", "Explore canonical track geometry and metadata."],
          ["garage", "03", "Kart garage", "Inspect chassis, engine, transmission and tyres."],
          ["telemetry", "04", "Telemetry", "Inspect live data published by the simulation."],
        ].map(([id, number, title, description]) => (
          <button
            key={id}
            className="module-card panel"
            type="button"
            onClick={() => onNavigate(id as AppSection)}
          >
            <span className="module-number">{number}</span>
            <strong>{title}</strong>
            <small>{description}</small>
            <span className="module-arrow" aria-hidden="true">
              ↗
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function KartSelectionScreen({
  selected,
  onSelect,
  onDrive,
}: {
  selected: KartConfigurationId;
  onSelect: (id: KartConfigurationId) => void;
  onDrive: () => void;
}) {
  return (
    <section className="screen-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">VEHICLE / CONFIGURATION</p>
          <h1>Kart selection</h1>
          <p className="page-description">
            Choose one of the simulation's configured vehicle definitions. Selecting a kart
            initializes a matching runtime.
          </p>
        </div>
        <span className="session-chip">3 CONFIGURED KARTS</span>
      </div>
      <div className="kart-selection-grid">
        {KARTS.map(([id, kart], index) => {
          const selectedCard = selected === id;
          const engine = kart.powertrain?.engine;
          const transmission = kart.powertrain?.transmission;
          const drivenCount = Object.values(kart.wheels).filter((wheel) => wheel.driven).length;
          return (
            <article
              className={`selection-card kart-select-card panel ${selectedCard ? "selected" : ""}`}
              key={id}
            >
              <div className="selection-card-head">
                <span className="eyebrow">KART / 0{index + 1}</span>
                <span className={selectedCard ? "pill lime-pill" : "pill"}>
                  {selectedCard ? "ACTIVE" : "AVAILABLE"}
                </span>
              </div>
              <div className={`kart-silhouette kart-silhouette-${index + 1}`} aria-hidden="true">
                <span />
                <i />
                <b />
              </div>
              <h2>{kart.displayName}</h2>
              <p className="card-subtitle">
                {transmission?.gearboxType === "sequential"
                  ? "Sequential gearbox"
                  : "Single-speed transmission"}{" "}
                · {transmission?.clutchType === "manual" ? "Manual clutch" : "Centrifugal clutch"}
              </p>
              <div className="spec-grid compact-spec-grid">
                <Metric label="CHASSIS MASS" value={kart.chassis.massKg.toFixed(1)} unit="kg" />
                <Metric
                  label="MAX RPM"
                  value={engine ? engine.maximumRpm.toLocaleString("en-US") : "N/A"}
                  unit="rpm"
                />
                <Metric label="DRIVEN WHEELS" value={String(drivenCount)} unit="of 4" />
                <Metric
                  label="GEARS"
                  value={transmission ? String(transmission.gearRatios.length) : "N/A"}
                  unit={transmission?.gearboxType === "sequential" ? "sequential" : "single-speed"}
                />
              </div>
              <button
                className={selectedCard ? "btn secondary full" : "btn primary full"}
                type="button"
                aria-pressed={selectedCard}
                onClick={() => onSelect(id)}
              >
                {selectedCard ? "SELECTED VEHICLE" : "SELECT KART"}
              </button>
            </article>
          );
        })}
      </div>
      <div className="selection-footer panel">
        <span>
          <b>ACTIVE:</b> {KART_CONFIGURATIONS[selected].displayName}
        </span>
        <button className="btn primary" type="button" onClick={onDrive}>
          CONTINUE TO DRIVE ↗
        </button>
      </div>
      <p className="fine-print">
        Engine curves and ratios are illustrative simulation assumptions, not
        manufacturer-calibrated specifications.
      </p>
    </section>
  );
}

export function TrackSelectionScreen({
  selected,
  onSelect,
  onDrive,
}: {
  selected: TrackCatalogueKey;
  onSelect: (id: TrackCatalogueKey) => void;
  onDrive: () => void;
}) {
  return (
    <section className="screen-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">CIRCUITS / CANONICAL GEOMETRY</p>
          <h1>Track selection</h1>
          <p className="page-description">
            Circuit outlines and metadata are derived from the same authored TrackDefinition and
            generated geometry used by rendering and collision adapters.
          </p>
        </div>
        <span className="session-chip">3 ORIGINAL CIRCUITS</span>
      </div>
      <div className="track-selection-grid">
        {TRACKS.map(([id, track]) => {
          const geometry = generateTrackGeometry(track);
          const widths = track.centerline.map((point) => point.leftWidthM + point.rightWidthM);
          const minWidth = Math.min(...widths);
          const maxWidth = Math.max(...widths);
          const selectedCard = selected === id;
          return (
            <article
              className={`selection-card track-select-card panel ${selectedCard ? "selected" : ""}`}
              key={id}
            >
              <div className="selection-card-head">
                <span className="eyebrow">{track.id.toUpperCase()}</span>
                <span className={selectedCard ? "pill lime-pill" : "pill"}>
                  {selectedCard ? "ACTIVE" : "CIRCUIT"}
                </span>
              </div>
              <TrackMap track={track} />
              <h2>{track.displayName}</h2>
              <p className="card-subtitle">Canonical geometry · right-handed Y-up · metres</p>
              <div className="spec-grid compact-spec-grid">
                <Metric label="TRACK LENGTH" value={geometry.lengthM.toFixed(0)} unit="m" />
                <Metric
                  label="SAMPLE SPACING"
                  value={geometry.sampleSpacingM.toFixed(2)}
                  unit="m"
                />
                <Metric
                  label="ROAD WIDTH"
                  value={
                    minWidth === maxWidth
                      ? minWidth.toFixed(1)
                      : `${minWidth.toFixed(1)}–${maxWidth.toFixed(1)}`
                  }
                  unit="m"
                />
                <Metric
                  label="SECTORS / GRID"
                  value={`${track.sectors.length} / ${track.spawns.length}`}
                  unit="sectors / spawns"
                />
              </div>
              <p className="surface-list">
                <b>SURFACES</b> {track.surfaces.map((surface) => surface.displayName).join(" · ")}
              </p>
              <button
                className={selectedCard ? "btn secondary full" : "btn primary full"}
                type="button"
                aria-pressed={selectedCard}
                onClick={() => onSelect(id)}
              >
                {selectedCard ? "SELECTED CIRCUIT" : "SELECT TRACK"}
              </button>
            </article>
          );
        })}
      </div>
      <div className="selection-footer panel">
        <span>
          <b>ACTIVE:</b> {TRACK_CATALOGUE[selected].displayName}
        </span>
        <button className="btn primary" type="button" onClick={onDrive}>
          CONTINUE TO DRIVE ↗
        </button>
      </div>
      <p className="fine-print">
        Circuit maps are generated from canonical centreline samples and normalized to a schematic
        preview. Track outlines are not satellite images or measured survey drawings.
      </p>
    </section>
  );
}

export function KartGarageScreen({ kartId }: { kartId: KartConfigurationId }) {
  const kart = KART_CONFIGURATIONS[kartId];
  const powertrain = kart.powertrain;
  const tyre = kart.wheels["front-left"].tyre;
  const steeringAngle = (kart.steering.maxRoadWheelAngleRad * 180) / Math.PI;
  const rows: Array<[string, string]> = [
    ["Chassis mass", `${kart.chassis.massKg.toFixed(1)} kg`],
    [
      "Chassis envelope",
      `${kart.chassis.dimensions.lengthM.toFixed(2)} × ${kart.chassis.dimensions.widthM.toFixed(2)} × ${kart.chassis.dimensions.heightM.toFixed(2)} m`,
    ],
    ["Wheelbase", `${kart.steering.wheelbaseM.toFixed(3)} m`],
    ["Front track", `${kart.steering.frontTrackM.toFixed(3)} m`],
    ["Maximum road-wheel angle", `${steeringAngle.toFixed(1)}°`],
    ["Ackermann factor", kart.steering.ackermannFactor.toFixed(2)],
    [
      "Front tyre",
      `${(tyre.radiusM * 2 * 1000).toFixed(0)} × ${(tyre.widthM * 1000).toFixed(0)} mm`,
    ],
    ["Tyre peak friction coefficient", tyre.peakFrictionCoefficient.toFixed(2)],
    ["Driven axle", powertrain?.transmission.rearAxle ?? "Not configured"],
    [
      "Service brake limit",
      kart.brakes ? `${kart.brakes.maximumWheelTorqueNm.toFixed(1)} N·m / wheel` : "Not configured",
    ],
  ];
  return (
    <section className="screen-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">VEHICLE / ENGINEERING VIEW</p>
          <h1>Kart garage</h1>
          <p className="page-description">
            Read-only inspection of the active simulation configuration. No visual-only tuning
            controls are shown.
          </p>
        </div>
        <span className="session-chip">DEFINITION / {kart.version}</span>
      </div>
      <div className="garage-layout">
        <div className="garage-visual panel">
          <span className="eyebrow">ACTIVE VEHICLE</span>
          <div className="kart-silhouette garage-kart" aria-hidden="true">
            <span />
            <i />
            <b />
          </div>
          <h2>{kart.displayName}</h2>
          <p>Data-driven preset · {kart.id}</p>
          <span className="pill lime-pill">SIMULATION CONFIGURED</span>
        </div>
        <div className="garage-details panel">
          <div className="section-heading small-heading">
            <div>
              <p className="eyebrow">CHASSIS & STEERING</p>
              <h2>Vehicle specification</h2>
            </div>
          </div>
          <dl className="spec-list">
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <div className="garage-grid">
        <section className="panel detail-panel">
          <p className="eyebrow">ENGINE CONFIGURATION</p>
          {powertrain ? (
            <>
              <h2>
                {powertrain.transmission.clutchType === "manual"
                  ? "Manual clutch"
                  : "Centrifugal clutch"}
              </h2>
              <dl className="spec-list">
                <div>
                  <dt>Idle RPM</dt>
                  <dd>{powertrain.engine.idleRpm.toLocaleString("en-US")}</dd>
                </div>
                <div>
                  <dt>Maximum RPM</dt>
                  <dd>{powertrain.engine.maximumRpm.toLocaleString("en-US")}</dd>
                </div>
                <div>
                  <dt>Rotational inertia</dt>
                  <dd>{powertrain.engine.rotationalInertiaKgM2.toFixed(3)} kg·m²</dd>
                </div>
                <div>
                  <dt>Torque-curve points</dt>
                  <dd>{powertrain.engine.torqueCurve.length}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p>Powertrain not configured for this chassis.</p>
          )}
        </section>
        <section className="panel detail-panel">
          <p className="eyebrow">TRANSMISSION</p>
          {powertrain ? (
            <>
              <h2>{powertrain.transmission.gearboxType ?? "single-speed"}</h2>
              <dl className="spec-list">
                <div>
                  <dt>Final drive</dt>
                  <dd>{powertrain.transmission.finalDriveRatio.toFixed(2)}:1</dd>
                </div>
                <div>
                  <dt>Clutch capacity</dt>
                  <dd>{powertrain.transmission.clutchMaximumTorqueNm.toFixed(1)} N·m</dd>
                </div>
                <div>
                  <dt>Gear ratios</dt>
                  <dd>
                    {powertrain.transmission.gearRatios
                      .map((ratio, index) => `${index + 1}: ${ratio.toFixed(2)}`)
                      .join(" · ")}
                  </dd>
                </div>
              </dl>
            </>
          ) : (
            <p>No transmission configuration.</p>
          )}
        </section>
      </div>
      <p className="fine-print">
        These are the actual configured application definition values. Example engine curves and
        ratios remain assumptions and are not manufacturer specifications.
      </p>
    </section>
  );
}

const BINDING_FIELDS = [
  ["throttle", "Throttle"],
  ["brake", "Brake"],
  ["steerLeft", "Steer left"],
  ["steerRight", "Steer right"],
  ["reset", "Reset kart"],
  ["shiftUp", "Upshift"],
  ["shiftDown", "Downshift"],
] as const;

function keyLabel(code: string): string {
  return code
    .replace(/^Key/, "")
    .replace(/^Arrow/, "↑ ")
    .replace("Space", "Space")
    .replace("ShiftLeft", "Left Shift")
    .replace("ControlLeft", "Left Ctrl");
}

export function SettingsScreen({
  preferences,
  onChange,
}: {
  preferences: DrivingPreferences;
  onChange: (update: Partial<DrivingPreferences>) => void;
}) {
  const [capturing, setCapturing] = useState<string | null>(null);
  const updateBinding = (field: keyof DrivingPreferences["keyboardBindings"], code: string) => {
    const next: KeyboardInputBindings =
      field === "clutch"
        ? { ...preferences.keyboardBindings, clutch: code }
        : ({ ...preferences.keyboardBindings, [field]: [code] } as KeyboardInputBindings);
    onChange({ keyboardBindings: next });
    setCapturing(null);
  };
  return (
    <section className="screen-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">PREFERENCES / LOCAL DEVICE</p>
          <h1>Settings</h1>
          <p className="page-description">
            Driving preferences are applied to the live browser adapters and saved on this device.
          </p>
        </div>
        <span className="pill lime-pill">LOCAL SETTINGS</span>
      </div>
      <div className="settings-layout">
        <section className="panel settings-group">
          <p className="eyebrow">CAMERA</p>
          <h2>Driving view</h2>
          <div className="setting-row">
            <div>
              <strong>Camera mode</strong>
              <small>Choose the driver's-eye or inspection perspective.</small>
            </div>
            <div className="segmented">
              <button
                type="button"
                className={preferences.cameraMode === "cockpit" ? "active" : ""}
                aria-pressed={preferences.cameraMode === "cockpit"}
                onClick={() => onChange({ cameraMode: "cockpit" })}
              >
                COCKPIT
              </button>
              <button
                type="button"
                className={preferences.cameraMode === "chase" ? "active" : ""}
                aria-pressed={preferences.cameraMode === "chase"}
                onClick={() => onChange({ cameraMode: "chase" })}
              >
                CHASE
              </button>
            </div>
          </div>
          <div className="setting-row setting-range">
            <div>
              <strong>Field of view</strong>
              <small>Camera projection, 55–90 degrees.</small>
            </div>
            <output>{preferences.cameraFov}°</output>
            <input
              aria-label="Camera field of view"
              type="range"
              min="55"
              max="90"
              step="1"
              value={preferences.cameraFov}
              onChange={(event) => onChange({ cameraFov: Number(event.currentTarget.value) })}
            />
          </div>
        </section>
        <section className="panel settings-group">
          <p className="eyebrow">INPUT / GAMEPAD</p>
          <h2>Controller response</h2>
          <div className="setting-row setting-range">
            <div>
              <strong>Steering deadzone</strong>
              <small>Ignore small analogue stick drift.</small>
            </div>
            <output>{Math.round(preferences.gamepadDeadzone * 100)}%</output>
            <input
              aria-label="Gamepad steering deadzone"
              type="range"
              min="0"
              max="0.45"
              step="0.01"
              value={preferences.gamepadDeadzone}
              onChange={(event) => onChange({ gamepadDeadzone: Number(event.currentTarget.value) })}
            />
          </div>
        </section>
        <section className="panel settings-group">
          <p className="eyebrow">INPUT / KEYBOARD</p>
          <h2>Keyboard mappings</h2>
          <p className="section-note">Select a binding, then press the key you want to assign.</p>
          <div className="binding-list">
            {BINDING_FIELDS.map(([field, label]) => {
              const value = preferences.keyboardBindings[field][0] ?? "Unassigned";
              const active = capturing === field;
              return (
                <div className="binding-row" key={field}>
                  <span>{label}</span>
                  <button
                    type="button"
                    className={active ? "binding-key capturing" : "binding-key"}
                    aria-label={label + " key binding"}
                    onClick={() => setCapturing(active ? null : field)}
                    onKeyDown={(event) => {
                      if (!active) return;
                      event.preventDefault();
                      event.stopPropagation();
                      updateBinding(field, event.code);
                    }}
                  >
                    {active ? "PRESS A KEY…" : keyLabel(value)}
                  </button>
                </div>
              );
            })}
            <div className="binding-row">
              <span>Clutch</span>
              <button
                type="button"
                className={capturing === "clutch" ? "binding-key capturing" : "binding-key"}
                aria-label="Clutch key binding"
                onClick={() => setCapturing(capturing === "clutch" ? null : "clutch")}
                onKeyDown={(event) => {
                  if (capturing !== "clutch") return;
                  event.preventDefault();
                  event.stopPropagation();
                  updateBinding("clutch", event.code);
                }}
              >
                {capturing === "clutch"
                  ? "PRESS A KEY…"
                  : keyLabel(preferences.keyboardBindings.clutch)}
              </button>
            </div>
          </div>
        </section>
        <section className="panel settings-group">
          <p className="eyebrow">AUDIO</p>
          <h2>Audio preferences</h2>
          <div className="setting-row">
            <div>
              <strong>Audio output</strong>
              <small>No engine, tyre or environment audio subsystem is implemented yet.</small>
            </div>
            <span className="pill unavailable">NOT AVAILABLE</span>
          </div>
        </section>
      </div>
    </section>
  );
}

export function DrivingHud({
  runtime,
  kartId,
}: {
  runtime: DrivingRuntime | null;
  kartId: KartConfigurationId;
}) {
  const [telemetry, setTelemetry] = useState<SimulationSnapshot | null>(
    () => runtime?.latestSnapshot ?? null,
  );
  // The runtime listener is deliberately 10 Hz while physics continues at 120 Hz.
  useEffect(() => {
    if (!runtime) {
      setTelemetry(null);
      return;
    }
    setTelemetry(runtime.latestSnapshot);
    return runtime.subscribeTelemetry(setTelemetry, 10);
  }, [runtime]);
  const kart = KART_CONFIGURATIONS[kartId];
  const engine = telemetry?.powertrain;
  const speed = telemetry
    ? Math.hypot(
        telemetry.linearVelocityWorldMps.x,
        telemetry.linearVelocityWorldMps.y,
        telemetry.linearVelocityWorldMps.z,
      ) * 3.6
    : null;
  const maxRpm = kart.powertrain?.engine.maximumRpm ?? null;
  return (
    <div className="driving-hud-overlay" aria-label="Live driving HUD">
      <div className="hud-primary-row">
        <section className="hud-panel speed-panel">
          <span className="hud-label">SPEED</span>
          <div>
            <strong>{speed === null ? "—" : speed.toFixed(0)}</strong>
            <small>km/h</small>
          </div>
          <span className="hud-footnote">LIVE SNAPSHOT</span>
        </section>
        <section className="hud-panel rpm-panel">
          <div className="hud-panel-heading">
            <span className="hud-label">ENGINE / RPM</span>
            <span className="hud-state">{engine?.engineState.toUpperCase() ?? "NO DATA"}</span>
          </div>
          <div className="hud-rpm-value">
            <strong>{engine ? Math.round(engine.rpm).toLocaleString("en-US") : "—"}</strong>
            <span>{maxRpm ? `/ ${maxRpm.toLocaleString("en-US")}` : ""} RPM</span>
          </div>
          <div className="hud-rpm-track">
            <i
              style={{
                width: `${engine && maxRpm ? Math.min(100, (engine.rpm / maxRpm) * 100) : 0}%`,
              }}
            />
          </div>
        </section>
        {engine?.gearIndicatorVisible ? (
          <section className="hud-panel hud-gear">
            <span className="hud-label">GEAR</span>
            <strong>{engine.gear}</strong>
            <small>/ {engine.gearCount}</small>
          </section>
        ) : null}
      </div>
      <div className="hud-lower-row">
        <section className="hud-panel hud-wheel-grid">
          <div className="hud-panel-heading">
            <span className="hud-label">WHEEL TELEMETRY</span>
            <span className="hud-state">FL / FR / RL / RR</span>
          </div>
          <div className="hud-wheels">
            {WHEELS.map(({ corner, short }) => {
              const wheel = telemetry?.wheelDynamics?.[corner];
              return (
                <div className="hud-wheel" key={corner}>
                  <b>{short}</b>
                  <span className={wheel?.inContact ? "contact-state contact" : "contact-state"}>
                    {wheel ? (wheel.inContact ? "CONTACT" : "AIRBORNE") : "NO DATA"}
                  </span>
                  <small>
                    LOAD <strong>{wheel ? `${Math.round(wheel.normalLoadN)} N` : "—"}</strong>
                  </small>
                  <small>
                    SLIP <strong>{wheel ? wheel.longitudinalSlipRatio.toFixed(3) : "—"}</strong>
                  </small>
                  <small>
                    ANGLE{" "}
                    <strong>
                      {wheel ? `${((wheel.slipAngleRad * 180) / Math.PI).toFixed(1)}°` : "—"}
                    </strong>
                  </small>
                </div>
              );
            })}
          </div>
        </section>
        <section className="hud-panel hud-inputs">
          <span className="hud-label">DRIVER INPUT</span>
          {[
            ["THROTTLE", telemetry?.input.throttle ?? null, "throttle-fill"],
            ["BRAKE", telemetry?.input.brake ?? null, "brake-fill"],
          ].map(([label, value, className]) => (
            <div className="hud-pedal" key={String(label)}>
              <span>{label}</span>
              <i>
                <b
                  className={String(className)}
                  style={{ width: value === null ? "0%" : `${Number(value) * 100}%` }}
                />
              </i>
              <strong>{value === null ? "—" : `${Math.round(Number(value) * 100)}%`}</strong>
            </div>
          ))}
          <div className="hud-steering">
            <span>STEERING</span>
            <strong>{telemetry ? `${(telemetry.input.steering * 100).toFixed(0)}%` : "—"}</strong>
          </div>
        </section>
      </div>
      <div className="hud-status-row">
        <span>
          <b>TYRE TEMPERATURE</b>
          <i>THERMAL MODEL PENDING</i>
        </span>
        <span>
          <b>LAP TIMING</b>
          <i>UNAVAILABLE — NO RACE SESSION</i>
        </span>
      </div>
    </div>
  );
}

export function TelemetryDashboard({
  runtime,
  kartId,
}: {
  runtime: DrivingRuntime | null;
  kartId: KartConfigurationId;
}) {
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(
    () => runtime?.latestSnapshot ?? null,
  );
  useEffect(() => {
    if (!runtime) {
      setSnapshot(null);
      return;
    }
    setSnapshot(runtime.latestSnapshot);
    return runtime.subscribeTelemetry(setSnapshot, 10);
  }, [runtime]);
  const kart = KART_CONFIGURATIONS[kartId];
  const speed = snapshot
    ? Math.hypot(
        snapshot.linearVelocityWorldMps.x,
        snapshot.linearVelocityWorldMps.y,
        snapshot.linearVelocityWorldMps.z,
      )
    : null;
  return (
    <section className="screen-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">SIMULATION / LIVE DATA</p>
          <h1>Telemetry</h1>
          <p className="page-description">
            Read-only view of the last published simulation snapshot. React telemetry refresh is
            capped at 10 Hz.
          </p>
        </div>
        <span className="pill lime-pill">LIVE SIMULATION DATA</span>
      </div>
      <div className="telemetry-summary-grid">
        <Metric label="SPEED" value={speed === null ? "—" : (speed * 3.6).toFixed(1)} unit="km/h" />
        <Metric
          label="ENGINE RPM"
          value={
            snapshot?.powertrain
              ? Math.round(snapshot.powertrain.rpm).toLocaleString("en-US")
              : "UNAVAILABLE"
          }
          unit={snapshot?.powertrain?.engineState ?? "no engine data"}
        />
        <Metric
          label="SIMULATION TICK"
          value={snapshot ? snapshot.tick.toLocaleString("en-US") : "—"}
          unit="120 Hz fixed-step"
        />
        <Metric
          label="SIMULATION TIME"
          value={snapshot ? snapshot.simulationTimeS.toFixed(2) : "—"}
          unit="seconds"
        />
      </div>
      <DrivingHud runtime={runtime} kartId={kartId} />
      <div className="telemetry-detail-grid">
        <section className="panel telemetry-detail">
          <p className="eyebrow">VEHICLE</p>
          <h2>{kart.displayName}</h2>
          <dl className="spec-list">
            <div>
              <dt>Engine state</dt>
              <dd>{snapshot?.powertrain?.engineState ?? "Not available"}</dd>
            </div>
            <div>
              <dt>Crankshaft torque</dt>
              <dd>
                {snapshot?.powertrain
                  ? `${snapshot.powertrain.torqueNm.toFixed(2)} N·m`
                  : "Not available"}
              </dd>
            </div>
            <div>
              <dt>Throttle</dt>
              <dd>{snapshot ? `${(snapshot.input.throttle * 100).toFixed(0)}%` : "—"}</dd>
            </div>
            <div>
              <dt>Brake</dt>
              <dd>{snapshot ? `${(snapshot.input.brake * 100).toFixed(0)}%` : "—"}</dd>
            </div>
          </dl>
        </section>
        <section className="panel telemetry-detail">
          <p className="eyebrow">SESSION</p>
          <h2>Race timing</h2>
          <p className="unavailable-copy">
            Lap count, lap time, best lap and lap delta are unavailable until race-session timing is
            implemented. No race result is inferred from simulation time.
          </p>
          <span className="pill unavailable">SESSION SYSTEM PENDING</span>
        </section>
      </div>
    </section>
  );
}

export function RaceResultsScreen() {
  return (
    <section className="screen-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">SESSION / RESULTS</p>
          <h1>Race results</h1>
          <p className="page-description">
            Race-session timing and classification are not implemented.
          </p>
        </div>
        <span className="pill unavailable">NOT AVAILABLE</span>
      </div>
      <div className="unavailable-panel panel">
        <span className="unavailable-mark">—</span>
        <h2>No completed race session</h2>
        <p>
          There are no verified lap times, race positions or results to display. Practice simulation
          snapshots are not race results.
        </p>
        <span className="pill unavailable">LAP TIMING UNAVAILABLE</span>
      </div>
    </section>
  );
}

export function PauseMenu({
  onResume,
  onReset,
  onGarage,
}: {
  onResume: () => void;
  onReset: () => void;
  onGarage: () => void;
}) {
  return (
    <div className="pause-overlay">
      <section
        className="pause-card panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
      >
        <p className="eyebrow lime">PRACTICE SESSION</p>
        <h2 id="pause-title">Session paused</h2>
        <p>Physics stepping is suspended. Resume to continue the current simulation runtime.</p>
        <button type="button" className="btn primary large full" onClick={onResume}>
          RESUME DRIVING
        </button>
        <button type="button" className="btn secondary full" onClick={onReset}>
          RESET TO GRID
        </button>
        <button type="button" className="btn ghost full" onClick={onGarage}>
          RETURN TO GARAGE
        </button>
      </section>
    </div>
  );
}
