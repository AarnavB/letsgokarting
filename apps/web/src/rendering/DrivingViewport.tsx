import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { generateTrackGeometry } from "@letsgokarting/simulation";
import { DrivingRuntime } from "../integration/DrivingRuntime";
import { KeyboardGamepadInput } from "../input/driving-input";
import { DrivingCameraController, type DrivingCameraMode } from "./camera/driver-camera";
import { createKartRenderer, type KartRenderer } from "./vehicle/kart-renderer";
import { TrackSceneRegistry } from "./track-renderer";

export function DrivingViewport() {
  const hostRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<DrivingCameraController | null>(null);
  const [rendererError, setRendererError] = useState<string | null>(null);
  const [cameraMode, setCameraMode] = useState<DrivingCameraMode>("cockpit");
  const [fov, setFov] = useState(74);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let animationFrame = 0;
    let previousTimestamp = 0;
    let runtime: DrivingRuntime | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    let kartRenderer: KartRenderer | null = null;
    let cameraController: DrivingCameraController | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let ground: THREE.Mesh | null = null;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#91a3a7");
    scene.fog = new THREE.Fog("#91a3a7", 115, 420);
    const registry = new TrackSceneRegistry();
    const input = new KeyboardGamepadInput();
    let fallbackResize: (() => void) | null = null;

    const resize = () => {
      if (!renderer || !host) return;
      const bounds = host.getBoundingClientRect();
      const width = Math.max(1, bounds.width);
      const height = Math.max(1, bounds.height);
      renderer.setSize(width, height, false);
      if (cameraController) {
        cameraController.camera.aspect = width / height;
        cameraController.camera.updateProjectionMatrix();
      }
    };

    const onCameraHotkey = (event: KeyboardEvent) => {
      if (event.code !== "KeyC" || event.repeat) return;
      const next = cameraController?.cameraMode === "cockpit" ? "chase" : "cockpit";
      cameraController?.setMode(next);
      setCameraMode(next);
    };

    const cleanup = () => {
      disposed = true;
      window.cancelAnimationFrame(animationFrame);
      input.dispose();
      window.removeEventListener("keydown", onCameraHotkey);
      resizeObserver?.disconnect();
      if (fallbackResize) window.removeEventListener("resize", fallbackResize);
      cameraRef.current = null;
      kartRenderer?.dispose();
      registry.dispose();
      if (ground) {
        ground.geometry.dispose();
        const material = ground.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material.dispose();
      }
      runtime?.dispose();
      renderer?.dispose();
      renderer?.domElement.remove();
    };

    const initialize = async () => {
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: false,
          powerPreference: "high-performance",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        renderer.domElement.className = "driving-viewport-canvas";
        renderer.domElement.setAttribute(
          "aria-label",
          "Real-time first-person Club Circuit driving view",
        );
        host.appendChild(renderer.domElement);

        const groundGeometry = new THREE.PlaneGeometry(420, 420);
        const groundMaterial = new THREE.MeshStandardMaterial({
          color: "#405b40",
          roughness: 1,
        });
        ground = new THREE.Mesh(groundGeometry, groundMaterial);
        ground.name = "environment-ground";
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.22;
        ground.receiveShadow = true;
        scene.add(ground);

        runtime = await DrivingRuntime.create({ kartId: "rentalFourStroke" });
        if (disposed) {
          runtime.dispose();
          return;
        }
        const trackGeometry = generateTrackGeometry(runtime.trackDefinition);
        registry.load(scene, runtime.trackDefinition, trackGeometry);
        kartRenderer = createKartRenderer(runtime.kartDefinition);
        scene.add(kartRenderer.root);
        cameraController = new DrivingCameraController(runtime.kartDefinition, {
          initialMode: "cockpit",
          fovDegrees: fov,
        });
        cameraRef.current = cameraController;
        const initialSnapshot = runtime.latestSnapshot;
        kartRenderer.update(initialSnapshot);
        cameraController.update(initialSnapshot, 1 / 60);

        input.attach(window);
        window.addEventListener("keydown", onCameraHotkey);
        if (typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(resize);
          resizeObserver.observe(host);
        } else {
          fallbackResize = resize;
          window.addEventListener("resize", fallbackResize);
        }
        resize();
        setRendererError(null);
        setReady(true);

        const animate = (timestamp: number) => {
          if (disposed || !runtime || !renderer || !kartRenderer || !cameraController) return;
          animationFrame = window.requestAnimationFrame(animate);
          if (document.visibilityState === "hidden") {
            previousTimestamp = timestamp;
            return;
          }
          const deltaSeconds =
            previousTimestamp === 0
              ? 0
              : Math.min(Math.max((timestamp - previousTimestamp) / 1000, 0), 0.1);
          previousTimestamp = timestamp;

          const gamepads =
            typeof navigator.getGamepads === "function" ? Array.from(navigator.getGamepads()) : [];
          const sample = input.sample(gamepads);
          if (input.consumeResetRequest()) runtime.reset();
          runtime.setInput(sample.command);
          const alpha = runtime.advanceFrame(deltaSeconds);
          const snapshot = runtime.getInterpolatedSnapshot(alpha);
          kartRenderer.update(snapshot);
          cameraController.update(snapshot, deltaSeconds);
          renderer.render(scene, cameraController.camera);
        };
        animationFrame = window.requestAnimationFrame(animate);
      } catch (error) {
        if (disposed) return;
        setReady(false);
        setRendererError(
          error instanceof Error ? error.message : "Unable to initialize the driving runtime.",
        );
      }
    };

    void initialize();
    return cleanup;
  }, []);

  const changeCamera = useCallback((mode: DrivingCameraMode) => {
    cameraRef.current?.setMode(mode);
    setCameraMode(mode);
  }, []);

  const changeFov = useCallback((value: number) => {
    const clamped = Math.min(90, Math.max(55, value));
    cameraRef.current?.setFov(clamped);
    setFov(clamped);
  }, []);

  return (
    <section className="viewport-panel driving-panel" aria-label="Simulator viewport panel">
      <div className="driving-viewport" ref={hostRef}>
        {rendererError ? (
          <div className="viewport-message" role="status">
            <span className="viewport-kicker">DRIVING RUNTIME</span>
            <strong>
              {/webgl|context|renderer/i.test(rendererError)
                ? "WEBGL UNAVAILABLE"
                : "RUNTIME INITIALIZATION FAILED"}
            </strong>
            <span>{rendererError}</span>
          </div>
        ) : null}
        <div className="driving-toolbar" aria-label="Driving camera settings">
          <div className="driving-mode-switch" role="group" aria-label="Driving camera">
            <button
              type="button"
              className={cameraMode === "cockpit" ? "active" : ""}
              aria-pressed={cameraMode === "cockpit"}
              onClick={() => changeCamera("cockpit")}
            >
              COCKPIT
            </button>
            <button
              type="button"
              className={cameraMode === "chase" ? "active" : ""}
              aria-pressed={cameraMode === "chase"}
              onClick={() => changeCamera("chase")}
            >
              CHASE
            </button>
          </div>
          <label className="fov-control">
            <span>FOV</span>
            <input
              aria-label="Camera field of view"
              type="range"
              min="55"
              max="90"
              step="1"
              value={fov}
              onChange={(event) => changeFov(Number(event.currentTarget.value))}
            />
            <output>{fov}°</output>
          </label>
        </div>
        <span className="viewport-corner viewport-corner-top" aria-hidden="true">
          CLUB CIRCUIT <i>/</i> {cameraMode.toUpperCase()} CAM
        </span>
        <span className="viewport-corner viewport-corner-bottom" aria-hidden="true">
          {ready
            ? "SIMULATION RUNNING · W / A / S / D · R RESET · C CAMERA"
            : "INITIALIZING SIMULATION"}
        </span>
        {ready ? (
          <span className="runtime-indicator">
            <i /> LIVE PHYSICS CONNECTION
          </span>
        ) : null}
      </div>
    </section>
  );
}
