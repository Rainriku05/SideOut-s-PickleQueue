import {
  BarChart3,
  CircleDot,
  ClipboardList,
  MoreHorizontal,
  Trophy
} from "lucide-react";

export type NavView = "courts" | "queue" | "tournament" | "players" | "rankings" | "more";

const items = [
  { id: "courts", label: "Courts", icon: CircleDot },
  { id: "queue", label: "Queue", icon: ClipboardList },
  { id: "tournament", label: "Tournament", icon: Trophy },
  { id: "rankings", label: "Rankings", icon: BarChart3 },
  { id: "more", label: "More", icon: MoreHorizontal }
] satisfies Array<{ id: NavView; label: string; icon: typeof CircleDot }>;

interface BottomNavProps {
  active: NavView;
  onChange: (view: NavView) => void;
}

export function BottomNav({ active, onChange }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            className={active === item.id ? "active" : ""}
            type="button"
            onClick={() => onChange(item.id)}
            aria-current={active === item.id ? "page" : undefined}
          >
            <Icon size={21} aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
