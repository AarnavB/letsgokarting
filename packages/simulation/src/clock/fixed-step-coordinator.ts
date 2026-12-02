export interface FixedStepCoordinatorOptions {
  readonly fixedStepSeconds?: number;
  readonly maxFrameDeltaSeconds?: number;
  readonly maxStepsPerFrame?: number;
}

export interface FrameAdvanceResult {
  readonly frameDeltaSeconds: number;
  readonly acceptedFrameDeltaSeconds: number;
  /** Wall-clock time clamped from this frame; it is not added to simulation time. */
  readonly clampedFrameDeltaSeconds: number;
  readonly totalClampedTimeSeconds: number;
  readonly stepsExecuted: number;
  /** Includes any whole fixed steps still waiting because the per-frame step budget was reached. */
  readonly accumulatorSeconds: number;
  readonly pendingStepCount: number;
  readonly interpolationAlpha: number;
  readonly overloaded: boolean;
}

const ACCUMULATOR_EPSILON_SECONDS = 1e-12;

/**
 * Accumulates frame time and invokes exactly one constant-duration callback per physics tick.
 *
 * The per-frame step budget limits work, not simulation time: unprocessed steps remain in the
 * accumulator and can be drained by a later call, including advanceFrame(0). Only frame time above
 * maxFrameDeltaSeconds is clamped, and that amount is reported on every result.
 */
export class FixedStepCoordinator {
  readonly fixedStepSeconds: number;
  readonly maxFrameDeltaSeconds: number;
  readonly maxStepsPerFrame: number;

  private accumulator = 0;
  private totalClampedTime = 0;

  constructor(options: FixedStepCoordinatorOptions = {}) {
    this.fixedStepSeconds = options.fixedStepSeconds ?? 1 / 120;
    this.maxFrameDeltaSeconds = options.maxFrameDeltaSeconds ?? 0.25;
    this.maxStepsPerFrame = options.maxStepsPerFrame ?? 8;

    if (!Number.isFinite(this.fixedStepSeconds) || this.fixedStepSeconds <= 0) {
      throw new RangeError("fixedStepSeconds must be a finite number greater than zero.");
    }

    if (!Number.isFinite(this.maxFrameDeltaSeconds) || this.maxFrameDeltaSeconds <= 0) {
      throw new RangeError("maxFrameDeltaSeconds must be a finite number greater than zero.");
    }

    if (!Number.isSafeInteger(this.maxStepsPerFrame) || this.maxStepsPerFrame <= 0) {
      throw new RangeError("maxStepsPerFrame must be a positive safe integer.");
    }
  }

  get accumulatorSeconds(): number {
    return this.accumulator;
  }

  get totalClampedTimeSeconds(): number {
    return this.totalClampedTime;
  }

  advanceFrame(frameDeltaSeconds: number, onFixedStep: () => void): FrameAdvanceResult {
    if (!Number.isFinite(frameDeltaSeconds) || frameDeltaSeconds < 0) {
      throw new RangeError("frameDeltaSeconds must be a finite non-negative number.");
    }

    const acceptedFrameDeltaSeconds = Math.min(frameDeltaSeconds, this.maxFrameDeltaSeconds);
    const clampedFrameDeltaSeconds = frameDeltaSeconds - acceptedFrameDeltaSeconds;

    this.accumulator += acceptedFrameDeltaSeconds;
    this.totalClampedTime += clampedFrameDeltaSeconds;

    let stepsExecuted = 0;
    while (
      this.accumulator + ACCUMULATOR_EPSILON_SECONDS >= this.fixedStepSeconds &&
      stepsExecuted < this.maxStepsPerFrame
    ) {
      // Subtract only after the callback completes. If a physics step throws, its time remains due.
      onFixedStep();
      this.accumulator -= this.fixedStepSeconds;
      if (this.accumulator < 0 && this.accumulator > -ACCUMULATOR_EPSILON_SECONDS) {
        this.accumulator = 0;
      }
      stepsExecuted += 1;
    }

    const pendingStepCount = Math.floor(
      (this.accumulator + ACCUMULATOR_EPSILON_SECONDS) / this.fixedStepSeconds,
    );

    return Object.freeze({
      frameDeltaSeconds,
      acceptedFrameDeltaSeconds,
      clampedFrameDeltaSeconds,
      totalClampedTimeSeconds: this.totalClampedTime,
      stepsExecuted,
      accumulatorSeconds: this.accumulator,
      pendingStepCount,
      interpolationAlpha: Math.min(1, this.accumulator / this.fixedStepSeconds),
      overloaded: pendingStepCount > 0,
    });
  }

  reset(): void {
    this.accumulator = 0;
    this.totalClampedTime = 0;
  }
}
