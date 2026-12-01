export function ViewportPlaceholder() {
  return (
    <section className="viewport-panel" aria-label="Simulator viewport panel">
      <div className="viewport-placeholder" role="img" aria-label="3D racing viewport placeholder">
        <div className="viewport-grid" aria-hidden="true" />
        <div className="viewport-crosshair" aria-hidden="true">
          <span />
          <span />
        </div>
        <div className="viewport-message">
          <span className="viewport-kicker">SIMULATION VIEWPORT</span>
          <strong>READY FOR RENDERING</strong>
          <span>Three.js scene integration is scheduled for a later stage.</span>
        </div>
        <span className="viewport-corner viewport-corner-top" aria-hidden="true">
          CAM 01 / COCKPIT
        </span>
        <span className="viewport-corner viewport-corner-bottom" aria-hidden="true">
          NO SIGNAL
        </span>
      </div>
    </section>
  );
}
