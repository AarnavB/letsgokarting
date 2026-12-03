import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App";

vi.mock("../rendering/DrivingViewport", () => ({
  DrivingViewport: () => (
    <section aria-label="Simulator viewport panel">
      <span>CLUB CIRCUIT / COCKPIT CAM</span>
      <button type="button">CHASE</button>
    </section>
  ),
}));

describe("application shell", () => {
  it("renders the driving workspace with the simulator viewport", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Drive", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Simulator viewport panel" })).toBeInTheDocument();
    expect(screen.getByText("CLUB CIRCUIT / COCKPIT CAM")).toBeInTheDocument();
    expect(screen.getByText("PRACTICE · RENTAL 4-STROKE")).toBeInTheDocument();
  });

  it("switches navigation sections without implementing garage or track selection", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /garage/i }));
    expect(screen.getByRole("heading", { name: "Kart garage", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /garage/i, current: "page" })).toBeInTheDocument();
  });
});
