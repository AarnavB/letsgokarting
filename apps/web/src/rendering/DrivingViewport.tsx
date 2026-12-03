import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { generateTrackGeometry } from "@letsgokarting/simulation";
import type { KartConfigurationId, TrackCatalogueKey } from "@letsgokarting/simulation";
import { DrivingRuntime } from "../integration/DrivingRuntime";
import { KeyboardGamepadInput, type KeyboardInputBindings } from "../input/driving-input";
import { DrivingCameraController, type DrivingCameraMode } from "./camera/driver-camera";
import { createKartRenderer, type KartRenderer } from "./vehicle/kart-renderer";
import { TrackSceneRegistry } from "./track-renderer";

export interface DrivingViewportProps {
  readonly kartId: KartConfigurationId;
  readonly trackId: TrackCatalogueKey;
  readonly cameraMode: DrivingCameraMode;
  readonly fov: number;
  readonly keyboardBindings: KeyboardInputBindings;
  readonly gamepadDeadzone: number;
  readonly paused?: boolean;
  readonly hidden?: boolean;
  readonly onCameraModeChange: (mode: DrivingCameraMode) => void;
  readonly onRuntimeReady: (runtime: DrivingRuntime | null) => void;
}

export function DrivingViewport({
  kartId,
  trackId,
  cameraMode,
  fov,
  keyboardBindings,
  gamepadDeadzone,
  paused = false,
  hidden = false,
  onCameraModeChange,
  onRuntimeReady,
}: DrivingViewportProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<DrivingCameraController | null>(null);
  const inputRef = useRef<KeyboardGamepadInput | null>(null);
  const pausedRef = useRef(paused);
  const cameraModeRef = useRef(cameraMode);
  const fovRef = useRef(fov);
  const [rendererError, setRendererError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
    cameraRef.current?.setMode(cameraMode);
  }, [cameraMode]);

  useEffect(() => {
    fovRef.current = fov;
    cameraRef.current?.setFov(fov);
  }, [fov]);

  useEffect(() => {
    inputRef.current?.configure({ bindings: keyboardBindings, gamepadDeadzone });
  }, [keyboardBindings, gamepadDeadzone]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let animationFrame = 0;
    let previousTimestamp = 0;
    let runtime: DrivingRuntime | null = null;
    let runtimeNotified = false;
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
    inputRef.current = input;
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
      if (event.code !== "KeyC" || event.repeat || event.target instanceof HTMLInputElement) return;
      onCameraModeChange(cameraController?.cameraMode === "cockpit" ? "chase" : "cockpit");
    };

    const cleanup = () => {
      disposed = true;
      window.cancelAnimationFrame(animationFrame);
      input.dispose();
      if (inputRef.current === input) inputRef.current = null;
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
      if (runtimeNotified) onRuntimeReady(null);
      renderer?.dispose();
      renderer?.domElement.remove();
      setReady(false);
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
        renderer.domElement.setAttribute("aria-label", "Real-time first-person kart driving view");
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

        runtime = await DrivingRuntime.create({ kartId, trackId });
        if (disposed) {
          runtime.dispose();
          return;
        }
        const trackGeometry = generateTrackGeometry(runtime.trackDefinition);
        registry.load(scene, runtime.trackDefinition, trackGeometry);
        kartRenderer = createKartRenderer(runtime.kartDefinition);
        scene.add(kartRenderer.root);
        cameraController = new DrivingCameraController(runtime.kartDefinition, {
          initialMode: cameraModeRef.current,
          fovDegrees: fovRef.current,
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
        onRuntimeReady(runtime);
        runtimeNotified = true;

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

          let snapshot = runtime.latestSnapshot;
          if (!pausedRef.current) {
            const gamepads =
              typeof navigator.getGamepads === "function"
                ? Array.from(navigator.getGamepads())
                : [];
            const sample = input.sample(gamepads);
            if (input.consumeResetRequest()) runtime.reset();
            runtime.setInput(sample.command);
            const alpha = runtime.advanceFrame(deltaSeconds);
            snapshot = runtime.getInterpolatedSnapshot(alpha);
          }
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
        runtime?.dispose();
        if (runtimeNotified) onRuntimeReady(null);
      }
    };

    void initialize();
    return cleanup;
  }, [kartId, trackId, onCameraModeChange, onRuntimeReady]);

  return (
    <section
      className="viewport-panel driving-panel"
      aria-label="Simulator viewport panel"
      hidden={hidden}
    >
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
        <span className="viewport-corner viewport-corner-top" aria-hidden="true">
          {kartId.toUpperCase()} <i>/</i> {trackId.toUpperCase()} <i>/</i>{" "}
          {cameraMode.toUpperCase()}
        </span>
        <span className="viewport-corner viewport-corner-bottom" aria-hidden="true">
          {ready
            ? paused
              ? "SIMULATION PAUSED"
              : "W / A / S / D · R RESET · C CAMERA"
            : "INITIALIZING SIMULATION"}
        </span>
        {ready ? (
          <span className="runtime-indicator">
            <i /> {paused ? "SESSION PAUSED" : "LIVE PHYSICS"}
          </span>
        ) : null}
      </div>
    </section>
  );
}
