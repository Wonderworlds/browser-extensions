/** Text shown on the toolbar badge for a click count: empty at 0, capped at "99+". */
export function formatBadgeText(count: number): string {
  if (count <= 0) {
    return "";
  }
  return count > 99 ? "99+" : String(count);
}
