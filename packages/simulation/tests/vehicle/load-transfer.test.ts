import { describe, expect, it } from "vitest";
import { DEFAULT_KART_DEFINITION, calculateWheelNormalLoads } from "../../src/vehicle";

const allContact = {
  "front-left": true,
  "front-right": true,
  "rear-left": true,
  "rear-right": true,
};

describe("four-corner normal load allocation", () => {
  it("balances static load according to the configured center-of-mass projection", () => {
    const loads = calculateWheelNormalLoads({
      kart: DEFAULT_KART_DEFINITION,
      inContact: allContact,
      longitudinalAccelerationMps2: 0,
      lateralAccelerationMps2: 0,
    });
    const total = Object.values(loads).reduce((sum, value) => sum + value, 0);
    expect(total).toBeCloseTo(145 * 9.81, 8);
    expect(loads["rear-left"] + loads["rear-right"]).toBeGreaterThan(
      loads["front-left"] + loads["front-right"],
    );
  });

  it("transfers load forward under braking and outward during a left turn", () => {
    const braking = calculateWheelNormalLoads({
      kart: DEFAULT_KART_DEFINITION,
      inContact: allContact,
      longitudinalAccelerationMps2: -5,
      lateralAccelerationMps2: 0,
    });
    expect(braking["front-left"] + braking["front-right"]).toBeGreaterThan(
      braking["rear-left"] + braking["rear-right"],
    );

    const leftTurn = calculateWheelNormalLoads({
      kart: DEFAULT_KART_DEFINITION,
      inContact: allContact,
      longitudinalAccelerationMps2: 0,
      lateralAccelerationMps2: -4,
    });
    expect(leftTurn["front-right"] + leftTurn["rear-right"]).toBeGreaterThan(
      leftTurn["front-left"] + leftTurn["rear-left"],
    );
  });

  it("never assigns load to an airborne wheel", () => {
    const contacts = { ...allContact, "front-left": false };
    const loads = calculateWheelNormalLoads({
      kart: DEFAULT_KART_DEFINITION,
      inContact: contacts,
      longitudinalAccelerationMps2: 0,
      lateralAccelerationMps2: 0,
    });
    expect(loads["front-left"]).toBe(0);
    expect(loads["front-right"] + loads["rear-left"] + loads["rear-right"]).toBeCloseTo(
      145 * 9.81,
      8,
    );
  });

  it("returns zero load when no wheel is in contact", () => {
    const noContact = {
      "front-left": false,
      "front-right": false,
      "rear-left": false,
      "rear-right": false,
    };
    const loads = calculateWheelNormalLoads({
      kart: DEFAULT_KART_DEFINITION,
      inContact: noContact,
      longitudinalAccelerationMps2: 0,
      lateralAccelerationMps2: 0,
    });
    expect(Object.values(loads).every((load) => load === 0)).toBe(true);
  });
});
