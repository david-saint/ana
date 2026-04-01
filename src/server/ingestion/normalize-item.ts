export function normalizeTitle(title: string): string {
  return title
    .trim()
    .replace(/\s+/g, " ") // Collapse repeated whitespace
    .toLowerCase();
}
