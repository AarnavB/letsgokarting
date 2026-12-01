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
  { id: "drive", label: "Drive", description: "Driving session" },
  { id: "garage", label: "Garage", description: "Kart selection" },
  { id: "tracks", label: "Tracks", description: "Circuit selection" },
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
