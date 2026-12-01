import { useState } from "react";
import { ViewportPlaceholder } from "../rendering/ViewportPlaceholder";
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
          DEVELOPMENT SHELL
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <p className="eyebrow">WORKSPACE</p>
          <MainNavigation activeSection={activeSection} onSelect={setActiveSection} />
          <div className="sidebar-footer">
            <span className="status-dot status-dot-muted" />
            <span>SIMULATION OFFLINE</span>
          </div>
        </aside>

        <main className="main-content">
          {activeSection === "drive" ? (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">DRIVING SESSION</p>
                  <h1>Drive</h1>
                  <p className="page-description">
                    The simulator workspace is ready for its physics and rendering stages.
                  </p>
                </div>
                <span className="session-chip">NO SESSION ACTIVE</span>
              </div>
              <ViewportPlaceholder />
              <div className="status-grid" aria-label="Simulator status">
                <div className="status-card">
                  <span className="eyebrow">PHYSICS</span>
                  <strong>Not initialized</strong>
                </div>
                <div className="status-card">
                  <span className="eyebrow">RENDERER</span>
                  <strong>Viewport pending</strong>
                </div>
                <div className="status-card">
                  <span className="eyebrow">SESSION</span>
                  <strong>Practice / Time Trial</strong>
                </div>
              </div>
            </>
          ) : (
            <section className="empty-section" aria-live="polite">
              <p className="eyebrow">COMING IN A LATER STAGE</p>
              <h1>{activeSection === "garage" ? "Kart garage" : "Track selection"}</h1>
              <p>
                This navigation entry is wired into the application shell. Its data and selection
                workflows will be added in later implementation stages.
              </p>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
