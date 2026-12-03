import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_DRIVING_PREFERENCES,
  PREFERENCES_STORAGE_KEY,
  parseDrivingPreferences,
  readDrivingPreferences,
  useDrivingPreferences,
} from "./useDrivingPreferences";

describe("driving preferences persistence", () => {
  beforeEach(() => window.localStorage.clear());

  it("loads safe defaults when storage is empty or malformed", () => {
    expect(readDrivingPreferences()).toEqual(DEFAULT_DRIVING_PREFERENCES);
    expect(parseDrivingPreferences("{not-json")).toEqual(DEFAULT_DRIVING_PREFERENCES);
  });

  it("persists camera, FOV, deadzone and configurable keyboard bindings", async () => {
    const { result } = renderHook(() => useDrivingPreferences());
    act(() => {
      result.current.updatePreferences({
        cameraMode: "chase",
        cameraFov: 82,
        gamepadDeadzone: 0.2,
        keyboardBindings: {
          ...DEFAULT_DRIVING_PREFERENCES.keyboardBindings,
          throttle: ["KeyT"],
          clutch: "KeyX",
        },
      });
    });
    expect(JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}")).toMatchObject({
      cameraMode: "chase",
      cameraFov: 82,
      gamepadDeadzone: 0.2,
      keyboardBindings: { throttle: ["KeyT"], clutch: "KeyX" },
    });
  });

  it("clamps persisted numeric settings and ignores invalid key codes", () => {
    const parsed = parseDrivingPreferences(
      JSON.stringify({
        cameraMode: "third-person",
        cameraFov: 140,
        gamepadDeadzone: -1,
        keyboardBindings: { throttle: ["not a code"], clutch: 42 },
      }),
    );
    expect(parsed.cameraMode).toBe("cockpit");
    expect(parsed.cameraFov).toBe(90);
    expect(parsed.gamepadDeadzone).toBe(0);
    expect(parsed.keyboardBindings.throttle).toEqual(["KeyW", "ArrowUp"]);
  });
});
