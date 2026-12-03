import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DrivingViewportProps } from "../rendering/DrivingViewport";
import { App } from "./App";

vi.mock("../rendering/DrivingViewport", () => ({
  DrivingViewport: ({ kartId, trackId, hidden }: DrivingViewportProps) => (
    <section
      aria-label="Runtime session viewport"
      data-kart-id={kartId}
      data-track-id={trackId}
      hidden={hidden}
    />
  ),
}));

describe("React simulator application", () => {
  it("renders the design-system overview and complete workspace navigation", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Find your racing line." })).toBeInTheDocument();
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    for (const label of [
      "Drive",
      "Karts",
      "Tracks",
      "Garage",
      "Telemetry",
      "Results",
      "Settings",
    ]) {
      expect(
        within(navigation).getByRole("button", { name: new RegExp("^" + label, "i") }),
      ).toBeInTheDocument();
    }
  });

  it("changes the selected kart and updates the persistent runtime configuration props", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Karts/i }));
    const card = screen.getByRole("heading", { name: "2-stroke sprint kart" }).closest("article");
    if (!card) throw new Error("Sprint kart selection card was not found.");
    fireEvent.click(within(card).getByRole("button", { name: "SELECT KART" }));
    expect(screen.getByText("ACTIVE:", { exact: true }).parentElement).toHaveTextContent(
      "2-stroke sprint kart",
    );
    expect(screen.getByLabelText("Runtime session viewport")).toHaveAttribute(
      "data-kart-id",
      "sprintTwoStroke",
    );
  });

  it("changes the selected track and updates the driving runtime track", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Tracks/i }));
    const card = screen.getByRole("heading", { name: "Technical Circuit" }).closest("article");
    if (!card) throw new Error("Technical Circuit selection card was not found.");
    fireEvent.click(within(card).getByRole("button", { name: "SELECT TRACK" }));
    expect(screen.getByText("ACTIVE:", { exact: true }).parentElement).toHaveTextContent(
      "Technical Circuit",
    );
    expect(screen.getByLabelText("Runtime session viewport")).toHaveAttribute(
      "data-track-id",
      "technicalCircuit",
    );
  });

  it("uses responsive shell layout containers for desktop and narrow screens", () => {
    const { container } = render(<App />);
    expect(container.querySelector(".app-workspace")).toBeInTheDocument();
    expect(container.querySelector(".app-sidebar")).toBeInTheDocument();
    expect(container.querySelector(".app-main")).toBeInTheDocument();
    window.innerWidth = 390;
    expect(container.querySelector(".app-workspace")).toBeInTheDocument();
  });

  it("opens the live driving workspace and exposes an accessible pause action", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /start driving/i }));
    expect(screen.getByRole("heading", { name: "Drive" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PAUSE SESSION" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "PAUSE SESSION" }));
    expect(screen.getByRole("dialog", { name: "Session paused" })).toBeInTheDocument();
  });
});
