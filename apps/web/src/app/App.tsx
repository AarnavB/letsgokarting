import { useState } from "react";
import { DrivingViewport } from "../rendering/DrivingViewport";
import { MainNavigation } from "../ui/navigation/MainNavigation";
import type { AppSection } from "../state/navigation";

export function App() {
  const [activeSection, setActiveSection] = useState<AppSection>("drive");

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Let's Go Karting home">
          <span className="brand-mark" aria-hidden="true">
            LK
          </span>
          <span className="brand-copy">
            <strong>LET&apos;S GO KARTING</strong>
            <small>SIMULATOR PROJECT</small>
          </span>
        </a>
        <div className="system-status" aria-label="Application status">
          <span className="status-dot" />
          DRIVING RUNTIME
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <p className="eyebrow">WORKSPACE</p>
          <MainNavigation activeSection={activeSection} onSelect={setActiveSection} />
          <div className="sidebar-footer">
            <span className="status-dot status-dot-muted" />
            CLUB CIRCUIT / PRACTICE
          </div>
        </aside>

        <main className="main-content">
          {activeSection === "drive" ? (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">DRIVING SESSION / CLUB CIRCUIT</p>
                  <h1>Drive</h1>
                  <p className="page-description">
                    First-person kart driving with physics-authored wheel motion and an optional
                    chase view.
                  </p>
                </div>
                <span className="session-chip">PRACTICE · RENTAL 4-STROKE</span>
              </div>
              <DrivingViewport />
              <div className="status-grid" aria-label="Driving controls and runtime">
                <div className="status-card">
                  <span className="eyebrow">DRIVING INPUT</span>
                  <strong>W / A / S / D or arrow keys</strong>
                </div>
                <div className="status-card">
                  <span className="eyebrow">CAMERA</span>
                  <strong>C key or cockpit / chase controls</strong>
                </div>
                <div className="status-card">
                  <span className="eyebrow">SEQUENTIAL SHIFT</span>
                  <strong>Shift / Ctrl · Space clutch</strong>
                </div>
              </div>
            </>
          ) : (
            <section className="empty-section" aria-live="polite">
              <p className="eyebrow">COMING IN A LATER STAGE</p>
              <h1>{activeSection === "garage" ? "Kart garage" : "Track selection"}</h1>
              <p>
                This navigation entry is wired into the application shell. Its data and selection
                workflows are intentionally deferred.
              </p>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
