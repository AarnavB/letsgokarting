import { useCallback, useEffect, useState } from "react";
import { DEFAULT_KEYBOARD_BINDINGS, type KeyboardInputBindings } from "../input/driving-input";
import type { DrivingCameraMode } from "../rendering/camera/driver-camera";

export interface DrivingPreferences {
  readonly cameraMode: DrivingCameraMode;
  readonly cameraFov: number;
  readonly gamepadDeadzone: number;
  readonly keyboardBindings: KeyboardInputBindings;
}

export const PREFERENCES_STORAGE_KEY = "letsgokarting.driving-preferences.v1";

export const DEFAULT_DRIVING_PREFERENCES: DrivingPreferences = Object.freeze({
  cameraMode: "cockpit",
  cameraFov: 74,
  gamepadDeadzone: 0.12,
  keyboardBindings: DEFAULT_KEYBOARD_BINDINGS,
});

function clamp(value: number, minimum: number, maximum: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, value)) : fallback;
}

function normalizeBindings(value: unknown): KeyboardInputBindings {
  if (!value || typeof value !== "object") return DEFAULT_KEYBOARD_BINDINGS;
  const candidate = value as Partial<Record<keyof KeyboardInputBindings, unknown>>;
  const codes = (key: keyof Omit<KeyboardInputBindings, "clutch">, fallback: readonly string[]) => {
    const raw = candidate[key];
    if (!Array.isArray(raw)) return fallback;
    const first = raw.find(
      (entry): entry is string =>
        typeof entry === "string" && /^([A-Z][a-zA-Z0-9]+|Arrow(Up|Down|Left|Right))$/.test(entry),
    );
    return first ? [first] : fallback;
  };
  const clutch =
    typeof candidate.clutch === "string" ? candidate.clutch : DEFAULT_KEYBOARD_BINDINGS.clutch;
  return Object.freeze({
    throttle: Object.freeze(codes("throttle", DEFAULT_KEYBOARD_BINDINGS.throttle)),
    brake: Object.freeze(codes("brake", DEFAULT_KEYBOARD_BINDINGS.brake)),
    steerLeft: Object.freeze(codes("steerLeft", DEFAULT_KEYBOARD_BINDINGS.steerLeft)),
    steerRight: Object.freeze(codes("steerRight", DEFAULT_KEYBOARD_BINDINGS.steerRight)),
    reset: Object.freeze(codes("reset", DEFAULT_KEYBOARD_BINDINGS.reset)),
    shiftUp: Object.freeze(codes("shiftUp", DEFAULT_KEYBOARD_BINDINGS.shiftUp)),
    shiftDown: Object.freeze(codes("shiftDown", DEFAULT_KEYBOARD_BINDINGS.shiftDown)),
    clutch,
  });
}

export function parseDrivingPreferences(serialized: string | null): DrivingPreferences {
  if (!serialized) return DEFAULT_DRIVING_PREFERENCES;
  try {
    const value: unknown = JSON.parse(serialized);
    if (!value || typeof value !== "object") return DEFAULT_DRIVING_PREFERENCES;
    const candidate = value as Record<string, unknown>;
    return Object.freeze({
      cameraMode: candidate.cameraMode === "chase" ? "chase" : "cockpit",
      cameraFov: clamp(Number(candidate.cameraFov), 55, 90, 74),
      gamepadDeadzone: clamp(Number(candidate.gamepadDeadzone), 0, 0.45, 0.12),
      keyboardBindings: normalizeBindings(candidate.keyboardBindings),
    });
  } catch {
    return DEFAULT_DRIVING_PREFERENCES;
  }
}

export function readDrivingPreferences(): DrivingPreferences {
  try {
    return parseDrivingPreferences(window.localStorage.getItem(PREFERENCES_STORAGE_KEY));
  } catch {
    return DEFAULT_DRIVING_PREFERENCES;
  }
}

export function writeDrivingPreferences(preferences: DrivingPreferences): void {
  try {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Private browsing or storage restrictions should not prevent the simulator from running.
  }
}

export function useDrivingPreferences() {
  const [preferences, setPreferences] = useState<DrivingPreferences>(readDrivingPreferences);

  useEffect(() => {
    writeDrivingPreferences(preferences);
  }, [preferences]);

  const updatePreferences = useCallback((update: Partial<DrivingPreferences>) => {
    setPreferences((current) => Object.freeze({ ...current, ...update }));
  }, []);

  return { preferences, updatePreferences };
}
