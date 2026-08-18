const palette = [
  "#116149",
  "#ef6b4a",
  "#2578a8",
  "#b68a09",
  "#7c4d9e",
  "#2f8f5b",
  "#c24769",
  "#316aa8",
  "#8f6f23",
  "#3f7b72",
  "#ad5334",
  "#5869a8"
];

export function colorForIndex(index: number): string {
  return palette[index % palette.length];
}

export function initialsForName(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
