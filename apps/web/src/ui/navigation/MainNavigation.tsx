import type { AppSection } from "../../state/navigation";

interface MainNavigationProps {
  readonly activeSection: AppSection;
  readonly onSelect: (section: AppSection) => void;
}

const navigationItems: ReadonlyArray<{
  readonly id: AppSection;
  readonly label: string;
  readonly description: string;
}> = [
  { id: "home", label: "Overview", description: "Simulator workspace" },
  { id: "drive", label: "Drive", description: "Practice session" },
  { id: "karts", label: "Karts", description: "Vehicle selection" },
  { id: "tracks", label: "Tracks", description: "Circuit catalogue" },
  { id: "garage", label: "Garage", description: "Vehicle engineering" },
  { id: "telemetry", label: "Telemetry", description: "Live simulation data" },
  { id: "results", label: "Results", description: "Race classification" },
  { id: "settings", label: "Settings", description: "Driving preferences" },
];

export function MainNavigation({ activeSection, onSelect }: MainNavigationProps) {
  return (
    <nav className="main-navigation" aria-label="Main navigation">
      {navigationItems.map((item) => (
        <button
          className="navigation-item"
          type="button"
          key={item.id}
          aria-current={activeSection === item.id ? "page" : undefined}
          onClick={() => onSelect(item.id)}
        >
          <span className="navigation-label">{item.label}</span>
          <span className="navigation-description">{item.description}</span>
        </button>
      ))}
    </nav>
  );
}
