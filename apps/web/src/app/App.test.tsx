import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "./App";

describe("application shell", () => {
  it("renders the driving workspace and labelled 3D track viewport", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "Drive", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Simulator viewport panel" })).toBeInTheDocument();
    expect(screen.getByText("CLUB CIRCUIT / ORBIT CAM")).toBeInTheDocument();
    expect(screen.getByText("NO SESSION ACTIVE")).toBeInTheDocument();
  });

  it("switches navigation sections without requiring a simulation runtime", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /garage/i }));

    expect(screen.getByRole("heading", { name: "Kart garage", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /garage/i, current: "page" })).toBeInTheDocument();
  });
});
