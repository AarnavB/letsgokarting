import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  KART_CONFIGURATIONS,
  type EngineTelemetry,
  type SimulationSnapshot,
} from "@letsgokarting/simulation";
import type { DrivingRuntime } from "../../integration/DrivingRuntime";
import { DEFAULT_KEYBOARD_BINDINGS } from "../../input/driving-input";
import { DEFAULT_DRIVING_PREFERENCES } from "../../state/useDrivingPreferences";
import {
  DrivingHud,
  KartGarageScreen,
  KartSelectionScreen,
  RaceResultsScreen,
  SettingsScreen,
  TrackSelectionScreen,
} from "./GameScreens";

const engine: EngineTelemetry = {
  rpm: 4200,
  torqueNm: 12.4,
  throttle: 0.6,
  gear: 3,
  gearCount: 6,
  clutchSlipRpm: 12,
  clutchTorqueNm: 8,
  axleTorqueNm: 18,
  clutchEngaged: true,
  engineState: "running",
  transmissionType: "sequential",
  gearIndicatorVisible: true,
};

const snapshot: SimulationSnapshot = {
  tick: 120,
  simulationTimeS: 1,
  chassisPose: {
    position: { x: 0, y: 0.2, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
  },
  linearVelocityWorldMps: { x: 0, y: 0, z: -10 },
  angularVelocityWorldRadPerS: { x: 0, y: 0, z: 0 },
  accelerationWorldMps2: { x: 0, y: 0, z: 0 },
  input: { steering: 0.25, throttle: 0.6, brake: 0.1 },
  powertrain: engine,
  wheelDynamics: {
    "front-left": {
      corner: "front-left",
      inContact: true,
      normalLoadN: 310,
      angularVelocityRadPerS: 42,
      steerAngleRad: 0.14,
      longitudinalSlipRatio: 0.12,
      slipAngleRad: 0.035,
      longitudinalForceN: 85,
      lateralForceN: 120,
      tyreRadiusM: 0.13,
      tyreWidthM: 0.1,
      driveTorqueNm: 0,
      hubPositionWorldM: { x: -0.5, y: 0.2, z: -0.8 },
      pointVelocityWorldMps: { x: 0, y: 0, z: -10 },
      longitudinalVelocityMps: 10,
      lateralVelocityMps: 0.35,
      contactPointWorldM: { x: -0.5, y: 0, z: -0.8 },
      contactNormalWorld: { x: 0, y: 1, z: 0 },
    },
    "front-right": {
      corner: "front-right",
      inContact: true,
      normalLoadN: 315,
      angularVelocityRadPerS: 42,
      steerAngleRad: 0.12,
      longitudinalSlipRatio: 0.1,
      slipAngleRad: 0.03,
      longitudinalForceN: 80,
      lateralForceN: 110,
      tyreRadiusM: 0.13,
      tyreWidthM: 0.1,
      driveTorqueNm: 0,
      hubPositionWorldM: { x: 0.5, y: 0.2, z: -0.8 },
      pointVelocityWorldMps: { x: 0, y: 0, z: -10 },
      longitudinalVelocityMps: 10,
      lateralVelocityMps: 0.3,
      contactPointWorldM: { x: 0.5, y: 0, z: -0.8 },
      contactNormalWorld: { x: 0, y: 1, z: 0 },
    },
    "rear-left": {
      corner: "rear-left",
      inContact: false,
      normalLoadN: 0,
      angularVelocityRadPerS: 39,
      steerAngleRad: 0,
      longitudinalSlipRatio: 0.02,
      slipAngleRad: 0,
      longitudinalForceN: 0,
      lateralForceN: 0,
      tyreRadiusM: 0.13,
      tyreWidthM: 0.1,
      driveTorqueNm: 4,
      hubPositionWorldM: { x: -0.5, y: 0.2, z: 0.8 },
      pointVelocityWorldMps: { x: 0, y: 0, z: -10 },
      longitudinalVelocityMps: 10,
      lateralVelocityMps: 0,
      contactPointWorldM: null,
      contactNormalWorld: null,
    },
    "rear-right": {
      corner: "rear-right",
      inContact: true,
      normalLoadN: 325,
      angularVelocityRadPerS: 40,
      steerAngleRad: 0,
      longitudinalSlipRatio: 0.08,
      slipAngleRad: 0.01,
      longitudinalForceN: 55,
      lateralForceN: 12,
      tyreRadiusM: 0.13,
      tyreWidthM: 0.1,
      driveTorqueNm: 4,
      hubPositionWorldM: { x: 0.5, y: 0.2, z: 0.8 },
      pointVelocityWorldMps: { x: 0, y: 0, z: -10 },
      longitudinalVelocityMps: 10,
      lateralVelocityMps: 0.1,
      contactPointWorldM: { x: 0.5, y: 0, z: 0.8 },
      contactNormalWorld: { x: 0, y: 1, z: 0 },
    },
  } satisfies SimulationSnapshot["wheelDynamics"],
};

function mockRuntime(sample: SimulationSnapshot = snapshot): DrivingRuntime {
  return {
    latestSnapshot: sample,
    subscribeTelemetry(listener: (nextSnapshot: SimulationSnapshot) => void) {
      listener(sample);
      return () => undefined;
    },
  } as unknown as DrivingRuntime;
}

describe("kart and track selection", () => {
  it("renders the actual three kart registry entries and calls back with the chosen key", () => {
    const onSelect = vi.fn();
    render(
      <KartSelectionScreen selected="rentalFourStroke" onSelect={onSelect} onDrive={vi.fn()} />,
    );
    expect(screen.getByRole("heading", { name: "Rental 4-stroke" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "2-stroke sprint kart" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "125cc shifter kart" })).toBeInTheDocument();
    const shifterCard = screen
      .getByRole("heading", { name: "125cc shifter kart" })
      .closest("article");
    if (!shifterCard) throw new Error("Shifter card missing.");
    fireEvent.click(within(shifterCard).getByRole("button", { name: "SELECT KART" }));
    expect(onSelect).toHaveBeenCalledWith("shifter125");
  });

  it("renders canonical circuit previews and chooses the configured track key", () => {
    const onSelect = vi.fn();
    render(<TrackSelectionScreen selected="clubCircuit" onSelect={onSelect} onDrive={vi.fn()} />);
    for (const name of ["Club Circuit", "Grand Circuit", "Technical Circuit"]) {
      expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    }
    expect(screen.getAllByRole("img", { name: /canonical circuit outline/i })).toHaveLength(3);
    const grandCard = screen.getByRole("heading", { name: "Grand Circuit" }).closest("article");
    if (!grandCard) throw new Error("Grand Circuit card missing.");
    fireEvent.click(within(grandCard).getByRole("button", { name: "SELECT TRACK" }));
    expect(onSelect).toHaveBeenCalledWith("grandCircuit");
  });
});

describe("kart garage specifications", () => {
  it("displays actual chassis, engine, ratios, steering and tyre values", () => {
    render(<KartGarageScreen kartId="shifter125" />);
    const kart = KART_CONFIGURATIONS.shifter125;
    expect(screen.getByRole("heading", { name: "125cc shifter kart" })).toBeInTheDocument();
    expect(screen.getByText(kart.chassis.massKg.toFixed(1) + " kg")).toBeInTheDocument();
    expect(
      screen.getByText(kart.powertrain!.engine.maximumRpm.toLocaleString("en-US")),
    ).toBeInTheDocument();
    expect(screen.getByText(/1: 2.75 · 2: 2.05/)).toBeInTheDocument();
    expect(screen.getByText("locked-live-axle")).toBeInTheDocument();
  });
});

describe("live driving HUD telemetry", () => {
  it("binds speed, RPM, steering and pedal displays to actual snapshot values", async () => {
    render(<DrivingHud runtime={mockRuntime()} kartId="shifter125" />);
    expect(await screen.findByText("36")).toBeInTheDocument();
    expect(screen.getByText("4,200")).toBeInTheDocument();
    expect(screen.getByText("GEAR")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("60%")).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument();
  });

  it("completely omits the gear indicator for single-speed karts", () => {
    const singleSpeedSnapshot: SimulationSnapshot = {
      ...snapshot,
      powertrain: {
        ...engine,
        gear: 1,
        gearCount: 1,
        transmissionType: "single-speed",
        gearIndicatorVisible: false,
      },
    };
    render(<DrivingHud runtime={mockRuntime(singleSpeedSnapshot)} kartId="rentalFourStroke" />);
    expect(screen.queryByText("GEAR")).not.toBeInTheDocument();
    expect(screen.queryByText("/ 1")).not.toBeInTheDocument();
  });

  it("shows all four wheel positions and explicit unavailable thermal and lap states", () => {
    render(<DrivingHud runtime={mockRuntime()} kartId="shifter125" />);
    for (const corner of ["FL", "FR", "RL", "RR"])
      expect(screen.getByText(corner)).toBeInTheDocument();
    expect(screen.getByText("THERMAL MODEL PENDING")).toBeInTheDocument();
    expect(screen.getByText("UNAVAILABLE — NO RACE SESSION")).toBeInTheDocument();
    expect(screen.getByText("310 N")).toBeInTheDocument();
    expect(screen.getByText("0.120")).toBeInTheDocument();
    expect(screen.getAllByText("CONTACT").length).toBeGreaterThan(0);
  });

  it("shows a no-live-data state instead of inventing instrument values", () => {
    render(<DrivingHud runtime={null} kartId="rentalFourStroke" />);
    expect(screen.getAllByText("—").length).toBeGreaterThan(1);
    expect(screen.getByText("THERMAL MODEL PENDING")).toBeInTheDocument();
  });
});

describe("settings controls", () => {
  it("changes the camera mode, FOV and gamepad deadzone", () => {
    const onChange = vi.fn();
    render(<SettingsScreen preferences={DEFAULT_DRIVING_PREFERENCES} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "CHASE" }));
    expect(onChange).toHaveBeenCalledWith({ cameraMode: "chase" });
    fireEvent.change(screen.getByRole("slider", { name: "Camera field of view" }), {
      target: { value: "83" },
    });
    expect(onChange).toHaveBeenCalledWith({ cameraFov: 83 });
    fireEvent.change(screen.getByRole("slider", { name: "Gamepad steering deadzone" }), {
      target: { value: "0.2" },
    });
    expect(onChange).toHaveBeenCalledWith({ gamepadDeadzone: 0.2 });
  });

  it("captures keyboard remapping and applies the new binding", () => {
    const onChange = vi.fn();
    render(<SettingsScreen preferences={DEFAULT_DRIVING_PREFERENCES} onChange={onChange} />);
    const button = screen.getByRole("button", { name: "Throttle key binding" });
    fireEvent.click(button);
    fireEvent.keyDown(button, { code: "KeyT" });
    expect(onChange).toHaveBeenCalledWith({
      keyboardBindings: { ...DEFAULT_KEYBOARD_BINDINGS, throttle: ["KeyT"] },
    });
  });
});

describe("results availability", () => {
  it("does not invent lap times or race positions", () => {
    render(<RaceResultsScreen />);
    expect(screen.getByText("No completed race session")).toBeInTheDocument();
    expect(screen.getByText("LAP TIMING UNAVAILABLE")).toBeInTheDocument();
    expect(screen.queryByText(/00:\d{2}\.\d{3}/)).not.toBeInTheDocument();
  });
});
