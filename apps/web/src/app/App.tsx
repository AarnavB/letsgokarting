import { useCallback, useState } from "react";
import {
  TRACK_CATALOGUE,
  type KartConfigurationId,
  type TrackCatalogueKey,
} from "@letsgokarting/simulation";
import type { DrivingRuntime } from "../integration/DrivingRuntime";
import type { DrivingCameraMode } from "../rendering/camera/driver-camera";
import { DrivingViewport } from "../rendering/DrivingViewport";
import { MainNavigation } from "../ui/navigation/MainNavigation";
import {
  DrivingHud,
  KartGarageScreen,
  KartSelectionScreen,
  MainMenuScreen,
  PauseMenu,
  RaceResultsScreen,
  SettingsScreen,
  TelemetryDashboard,
  TrackSelectionScreen,
} from "../ui/screens/GameScreens";
import { useDrivingPreferences } from "../state/useDrivingPreferences";
import type { AppSection } from "../state/navigation";

export function App() {
  const [activeSection, setActiveSection] = useState<AppSection>("home");
  const [selectedKart, setSelectedKart] = useState<KartConfigurationId>("rentalFourStroke");
  const [selectedTrack, setSelectedTrack] = useState<TrackCatalogueKey>("clubCircuit");
  const [runtime, setRuntime] = useState<DrivingRuntime | null>(null);
  const { preferences, updatePreferences } = useDrivingPreferences();

  const handleRuntimeReady = useCallback((nextRuntime: DrivingRuntime | null) => {
    setRuntime(nextRuntime);
  }, []);

  const handleCameraModeChange = useCallback(
    (mode: DrivingCameraMode) => {
      updatePreferences({ cameraMode: mode });
    },
    [updatePreferences],
  );

  const startDriving = useCallback(() => setActiveSection("drive"), []);
  const showViewport = activeSection === "drive" || activeSection === "pause";
  const simulationActive = activeSection === "drive" || activeSection === "telemetry";

  return (
    <div className="app-shell">
      <header className="topbar app-topbar">
        <button
          className="brand brand-button"
          type="button"
          onClick={() => setActiveSection("home")}
          aria-label="Open simulator overview"
        >
          <span className="brand-mark" aria-hidden="true">
            LK
          </span>
          <span className="brand-copy">
            <strong>LET&apos;S GO KARTING</strong>
            <small>SIMULATOR PROJECT</small>
          </span>
        </button>
        <div className="system-status" aria-label="Application status">
          <span className={runtime ? "status-dot live-dot" : "status-dot"} />
          {runtime ? "SIMULATION READY" : "INITIALIZING RUNTIME"}
        </div>
      </header>

      <div className="workspace app-workspace">
        <aside className="sidebar app-sidebar">
          <p className="eyebrow">WORKSPACE</p>
          <MainNavigation activeSection={activeSection} onSelect={setActiveSection} />
          <div className="sidebar-footer">
            <span className="status-dot status-dot-muted" />
            {selectedTrack === "clubCircuit"
              ? "CLUB CIRCUIT"
              : selectedTrack === "grandCircuit"
                ? "GRAND CIRCUIT"
                : "TECHNICAL CIRCUIT"}
          </div>
        </aside>

        <main className="main-content app-main">
          {activeSection === "home" ? (
            <MainMenuScreen
              kartId={selectedKart}
              trackId={selectedTrack}
              onNavigate={setActiveSection}
              onStart={startDriving}
            />
          ) : null}
          {activeSection === "karts" ? (
            <KartSelectionScreen
              selected={selectedKart}
              onSelect={setSelectedKart}
              onDrive={startDriving}
            />
          ) : null}
          {activeSection === "tracks" ? (
            <TrackSelectionScreen
              selected={selectedTrack}
              onSelect={setSelectedTrack}
              onDrive={startDriving}
            />
          ) : null}
          {activeSection === "garage" ? <KartGarageScreen kartId={selectedKart} /> : null}
          {activeSection === "settings" ? (
            <SettingsScreen preferences={preferences} onChange={updatePreferences} />
          ) : null}
          {activeSection === "telemetry" ? (
            <TelemetryDashboard runtime={runtime} kartId={selectedKart} />
          ) : null}
          {activeSection === "results" ? <RaceResultsScreen /> : null}

          <div className="session-area" hidden={!showViewport}>
            {activeSection === "drive" ? (
              <div className="drive-heading">
                <div>
                  <p className="eyebrow">
                    DRIVING SESSION / {TRACK_CATALOGUE[selectedTrack].displayName.toUpperCase()}
                  </p>
                  <h1>Drive</h1>
                  <p>
                    Practice · {runtime?.kartDefinition.displayName ?? "Preparing selected kart"}
                  </p>
                </div>
                <div className="drive-heading-actions">
                  <span className="session-chip">FIXED STEP / 120 HZ</span>
                  <button
                    className="btn secondary"
                    type="button"
                    onClick={() => setActiveSection("pause")}
                  >
                    PAUSE SESSION
                  </button>
                </div>
              </div>
            ) : null}
            <div className="driving-stage">
              <DrivingViewport
                key={selectedKart + ":" + selectedTrack}
                kartId={selectedKart}
                trackId={selectedTrack}
                cameraMode={preferences.cameraMode}
                fov={preferences.cameraFov}
                keyboardBindings={preferences.keyboardBindings}
                gamepadDeadzone={preferences.gamepadDeadzone}
                paused={!simulationActive}
                hidden={false}
                onCameraModeChange={handleCameraModeChange}
                onRuntimeReady={handleRuntimeReady}
              />
              {activeSection === "drive" ? (
                <DrivingHud runtime={runtime} kartId={selectedKart} />
              ) : null}
            </div>
            {activeSection === "drive" ? (
              <div className="status-grid" aria-label="Driving controls and runtime">
                <div className="status-card">
                  <span className="eyebrow">DRIVING INPUT</span>
                  <strong>W / A / S / D or arrow keys</strong>
                </div>
                <div className="status-card">
                  <span className="eyebrow">CAMERA</span>
                  <strong>C key or camera settings</strong>
                </div>
                <div className="status-card">
                  <span className="eyebrow">SEQUENTIAL SHIFT</span>
                  <strong>Shift / Ctrl · clutch binding configurable</strong>
                </div>
              </div>
            ) : null}
            {activeSection === "pause" ? (
              <PauseMenu
                onResume={() => setActiveSection("drive")}
                onReset={() => runtime?.reset()}
                onGarage={() => setActiveSection("garage")}
              />
            ) : null}
          </div>
        </main>
      </div>
    </div>
  );
}
