import type { Player } from "../models";
import { initialsForName } from "../utils/colors";

interface AvatarProps {
  player?: Player;
  size?: "sm" | "md" | "lg";
}

export function Avatar({ player, size = "md" }: AvatarProps) {
  return (
    <span
      className={`avatar avatar-${size}`}
      style={{ background: player?.color ?? "#c7d7cc" }}
      aria-hidden="true"
    >
      {initialsForName(player?.nickname || player?.name || "?")}
    </span>
  );
}
