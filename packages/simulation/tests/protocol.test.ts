import { describe, expect, it } from "vitest";
import { DEFAULT_FIXED_TIMESTEP_SECONDS, SIMULATION_PROTOCOL_VERSION } from "../src";

describe("simulation package public contract", () => {
  it("exposes a versioned frontend protocol", () => {
    expect(SIMULATION_PROTOCOL_VERSION).toBe(1);
  });

  it("publishes the fixed-step baseline without implementing physics", () => {
    expect(DEFAULT_FIXED_TIMESTEP_SECONDS).toBeCloseTo(1 / 120);
  });
});
