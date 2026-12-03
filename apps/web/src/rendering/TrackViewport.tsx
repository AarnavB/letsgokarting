import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { generateTrackGeometry, TRACK_CATALOGUE } from "@letsgokarting/simulation";
import { TrackSceneRegistry } from "./track-renderer";

export function TrackViewport() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [rendererError, setRendererError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#aebbc3");
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1800);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch (error) {
      setRendererError(
        error instanceof Error ? error.message : "WebGL is not available in this browser.",
      );
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.className = "track-viewport-canvas";
    renderer.domElement.setAttribute("aria-label", "Interactive 3D Club Circuit preview");

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.minDistance = 35;
    controls.maxDistance = 560;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.target.set(16, 0, 2);

    const registry = new TrackSceneRegistry();
    let animationFrame = 0;
    let disposed = false;

    try {
      const definition = TRACK_CATALOGUE.clubCircuit;
      const geometry = generateTrackGeometry(definition);
      registry.load(scene, definition, geometry);

      const min = new THREE.Vector3(
        Math.min(...geometry.samples.map((sample) => sample.position.x)),
        Math.min(...geometry.samples.map((sample) => sample.position.y)),
        Math.min(...geometry.samples.map((sample) => sample.position.z)),
      );
      const max = new THREE.Vector3(
        Math.max(...geometry.samples.map((sample) => sample.position.x)),
        Math.max(...geometry.samples.map((sample) => sample.position.y)),
        Math.max(...geometry.samples.map((sample) => sample.position.z)),
      );
      const centre = min.add(max).multiplyScalar(0.5);
      const span = Math.max(max.x - min.x, max.z - min.z);
      controls.target.copy(centre);
      camera.position.set(centre.x + span * 0.78, centre.y + span * 0.72, centre.z + span * 0.92);
      camera.lookAt(centre);
      controls.update();

      host.appendChild(renderer.domElement);
      setRendererError(null);
    } catch (error) {
      controls.dispose();
      renderer.dispose();
      setRendererError(
        error instanceof Error ? error.message : "Unable to initialize the track renderer.",
      );
      return;
    }

    const resizeObserver = new ResizeObserver((entries) => {
      const bounds = entries[0]?.contentRect;
      if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;
      camera.aspect = bounds.width / bounds.height;
      camera.updateProjectionMatrix();
      renderer.setSize(bounds.width, bounds.height, false);
    });
    resizeObserver.observe(host);

    const animate = () => {
      if (disposed) return;
      animationFrame = window.requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      controls.dispose();
      registry.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <section className="viewport-panel" aria-label="Simulator viewport panel">
      <div className="viewport-placeholder track-viewport" ref={hostRef}>
        {rendererError ? (
          <div className="viewport-message" role="status">
            <span className="viewport-kicker">TRACK VIEWPORT</span>
            <strong>WEBGL UNAVAILABLE</strong>
            <span>{rendererError}</span>
          </div>
        ) : null}
        <span className="viewport-corner viewport-corner-top" aria-hidden="true">
          CLUB CIRCUIT / ORBIT CAM
        </span>
        <span className="viewport-corner viewport-corner-bottom" aria-hidden="true">
          CANONICAL TRACK GEOMETRY
        </span>
      </div>
    </section>
  );
}
