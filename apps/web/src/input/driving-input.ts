import type { InputCommand } from "@letsgokarting/simulation";

export interface KeyboardInputBindings {
  readonly throttle: readonly string[];
  readonly brake: readonly string[];
  readonly steerLeft: readonly string[];
  readonly steerRight: readonly string[];
  readonly reset: readonly string[];
  readonly shiftUp: readonly string[];
  readonly shiftDown: readonly string[];
  readonly clutch: string;
}

export const DEFAULT_KEYBOARD_BINDINGS: KeyboardInputBindings = Object.freeze({
  throttle: Object.freeze(["KeyW", "ArrowUp"]),
  brake: Object.freeze(["KeyS", "ArrowDown"]),
  steerLeft: Object.freeze(["KeyA", "ArrowLeft"]),
  steerRight: Object.freeze(["KeyD", "ArrowRight"]),
  reset: Object.freeze(["KeyR"]),
  shiftUp: Object.freeze(["ShiftLeft", "ShiftRight"]),
  shiftDown: Object.freeze(["ControlLeft", "ControlRight"]),
  clutch: "Space",
});

export interface DrivingInputOptions {
  readonly bindings?: Partial<KeyboardInputBindings>;
  readonly gamepadDeadzone?: number;
}

export interface DrivingInputSample {
  readonly command: InputCommand;
  readonly gamepadConnected: boolean;
}

/** Browser-layer adapter; it creates InputCommand values but knows nothing about physics state. */
export class KeyboardGamepadInput {
  private bindings: KeyboardInputBindings;
  private deadzone: number;
  private readonly pressedCodes = new Set<string>();
  private target: Window | null = null;
  private resetRequested = false;
  private shiftUpRequested = false;
  private shiftDownRequested = false;
  private previousGamepadShiftUp = false;
  private previousGamepadShiftDown = false;

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.pressedCodes.has(event.code) && !event.repeat) {
      if (this.bindings.reset.includes(event.code)) this.resetRequested = true;
      if (this.bindings.shiftUp.includes(event.code)) this.shiftUpRequested = true;
      if (this.bindings.shiftDown.includes(event.code)) this.shiftDownRequested = true;
    }
    this.pressedCodes.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.pressedCodes.delete(event.code);
  };

  private readonly onBlur = (): void => {
    this.pressedCodes.clear();
    this.previousGamepadShiftUp = false;
    this.previousGamepadShiftDown = false;
  };

  constructor(options: DrivingInputOptions = {}) {
    this.bindings = DEFAULT_KEYBOARD_BINDINGS;
    this.deadzone = 0.12;
    this.configure(options);
  }

  /** Apply persisted settings without recreating browser event listeners. */
  configure(options: DrivingInputOptions): void {
    if (options.bindings) {
      this.bindings = Object.freeze({
        ...DEFAULT_KEYBOARD_BINDINGS,
        ...options.bindings,
      });
    }
    if (options.gamepadDeadzone !== undefined) {
      this.deadzone = Math.min(0.45, Math.max(0, options.gamepadDeadzone));
    }
  }

  attach(target: Window): void {
    if (this.target === target) return;
    this.detach();
    this.target = target;
    target.addEventListener("keydown", this.onKeyDown);
    target.addEventListener("keyup", this.onKeyUp);
    target.addEventListener("blur", this.onBlur);
  }

  detach(): void {
    if (!this.target) return;
    this.target.removeEventListener("keydown", this.onKeyDown);
    this.target.removeEventListener("keyup", this.onKeyUp);
    this.target.removeEventListener("blur", this.onBlur);
    this.target = null;
    this.onBlur();
  }

  dispose(): void {
    this.detach();
    this.resetRequested = false;
    this.shiftUpRequested = false;
    this.shiftDownRequested = false;
  }

  consumeResetRequest(): boolean {
    const requested = this.resetRequested;
    this.resetRequested = false;
    return requested;
  }

  sample(gamepads: readonly (Gamepad | null)[] = []): DrivingInputSample {
    const gamepad = gamepads.find((candidate) => candidate?.connected) ?? null;
    const axis = gamepad?.axes[0] ?? 0;
    const gamepadSteering = this.applyDeadzone(Number.isFinite(axis) ? axis : 0);
    const keyboardSteering =
      Number(this.isPressed(this.bindings.steerRight)) -
      Number(this.isPressed(this.bindings.steerLeft));
    const gamepadThrottle = this.buttonValue(gamepad, 7);
    const gamepadBrake = this.buttonValue(gamepad, 6);
    const keyboardThrottle = Number(this.isPressed(this.bindings.throttle));
    const keyboardBrake = Number(this.isPressed(this.bindings.brake));
    const clutchButton = this.buttonValue(gamepad, 0);

    const gamepadShiftUp = this.buttonPressed(gamepad, 5);
    const gamepadShiftDown = this.buttonPressed(gamepad, 4);
    const shiftUp = this.shiftUpRequested || (gamepadShiftUp && !this.previousGamepadShiftUp);
    const shiftDown =
      this.shiftDownRequested || (gamepadShiftDown && !this.previousGamepadShiftDown);
    this.previousGamepadShiftUp = gamepadShiftUp;
    this.previousGamepadShiftDown = gamepadShiftDown;
    this.shiftUpRequested = false;
    this.shiftDownRequested = false;

    const steering = Math.abs(gamepadSteering) > 0 ? gamepadSteering : keyboardSteering;
    const command: InputCommand = Object.freeze({
      steering: Math.min(1, Math.max(-1, steering)),
      throttle: Math.max(keyboardThrottle, gamepadThrottle),
      brake: Math.max(keyboardBrake, gamepadBrake),
      shiftUp,
      shiftDown,
      clutch: Math.max(Number(this.pressedCodes.has(this.bindings.clutch)), clutchButton),
    });
    return Object.freeze({ command, gamepadConnected: gamepad !== null });
  }

  private isPressed(codes: readonly string[]): boolean {
    return codes.some((code) => this.pressedCodes.has(code));
  }

  private applyDeadzone(value: number): number {
    const clamped = Math.min(1, Math.max(-1, value));
    const magnitude = Math.abs(clamped);
    if (magnitude <= this.deadzone) return 0;
    return (Math.sign(clamped) * (magnitude - this.deadzone)) / (1 - this.deadzone);
  }

  private buttonValue(gamepad: Gamepad | null, index: number): number {
    const button = gamepad?.buttons[index];
    if (!button) return 0;
    return Math.min(1, Math.max(0, button.value || (button.pressed ? 1 : 0)));
  }

  private buttonPressed(gamepad: Gamepad | null, index: number): boolean {
    return this.buttonValue(gamepad, index) > 0.5;
  }
}
