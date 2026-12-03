import { afterEach, describe, expect, it } from "vitest";
import { KeyboardGamepadInput } from "./driving-input";

const controller = (
  args: {
    axis?: number;
    throttle?: number;
    brake?: number;
    clutch?: number;
    up?: boolean;
    down?: boolean;
  } = {},
): Gamepad => {
  const buttons = Array.from({ length: 8 }, () => ({
    pressed: false,
    touched: false,
    value: 0,
  }));
  buttons[0]!.value = args.clutch ?? 0;
  buttons[4]!.pressed = args.down ?? false;
  buttons[4]!.value = args.down ? 1 : 0;
  buttons[5]!.pressed = args.up ?? false;
  buttons[5]!.value = args.up ? 1 : 0;
  buttons[6]!.value = args.brake ?? 0;
  buttons[7]!.value = args.throttle ?? 0;
  return {
    id: "test-gamepad",
    index: 0,
    connected: true,
    mapping: "standard",
    axes: [args.axis ?? 0, 0, 0, 0],
    buttons,
    vibrationActuator: null,
    hapticActuators: [],
    timestamp: 0,
  } as unknown as Gamepad;
};

describe("keyboard and Gamepad input adapter", () => {
  const adapters: KeyboardGamepadInput[] = [];
  afterEach(() => adapters.splice(0).forEach((adapter) => adapter.dispose()));
  function create() {
    const adapter = new KeyboardGamepadInput();
    adapters.push(adapter);
    adapter.attach(window);
    return adapter;
  }

  it("maps W/A/S/D and arrow keys to normalized driving axes", () => {
    const adapter = create();
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyS" }));
    const command = adapter.sample().command;
    expect(command).toMatchObject({ steering: -1, throttle: 1, brake: 1 });
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW" }));
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyA" }));
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyS" }));
    expect(adapter.sample().command).toMatchObject({ steering: 0, throttle: 0, brake: 0 });
  });

  it("maps sequential shifts, reset and configurable clutch input", () => {
    const adapter = new KeyboardGamepadInput({ bindings: { clutch: "KeyX" } });
    adapters.push(adapter);
    adapter.attach(window);
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "ShiftLeft" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "ControlLeft" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyR" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyX" }));
    expect(adapter.sample().command).toMatchObject({
      shiftUp: true,
      shiftDown: true,
      clutch: 1,
    });
    expect(adapter.consumeResetRequest()).toBe(true);
    expect(adapter.consumeResetRequest()).toBe(false);
    expect(adapter.sample().command.shiftUp).toBe(false);
  });

  it("uses analogue gamepad steering and trigger values with a deadzone", () => {
    const adapter = create();
    const neutral = adapter.sample([controller({ axis: 0.05 })]);
    expect(neutral.command.steering).toBe(0);
    const active = adapter.sample([controller({ axis: 0.56, throttle: 0.8, brake: 0.25 })]);
    expect(active.gamepadConnected).toBe(true);
    expect(active.command.steering).toBeCloseTo(0.5, 2);
    expect(active.command.throttle).toBeCloseTo(0.8);
    expect(active.command.brake).toBeCloseTo(0.25);
  });

  it("edge-triggers gamepad gear shifts and supports a clutch button", () => {
    const adapter = create();
    const pressed = adapter.sample([controller({ up: true, down: true, clutch: 1 })]);
    expect(pressed.command).toMatchObject({ shiftUp: true, shiftDown: true, clutch: 1 });
    const held = adapter.sample([controller({ up: true, down: true, clutch: 1 })]);
    expect(held.command).toMatchObject({ shiftUp: false, shiftDown: false });
    adapter.sample([controller()]);
    expect(adapter.sample([controller({ up: true })]).command.shiftUp).toBe(true);
  });

  it("clears held keys when the browser window loses focus", () => {
    const adapter = create();
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
    window.dispatchEvent(new Event("blur"));
    expect(adapter.sample().command.throttle).toBe(0);
  });
});
