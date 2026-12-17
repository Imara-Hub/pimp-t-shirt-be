/** A case-insensitive pattern matching `text` anywhere, with regex characters typed by a user made harmless. */
export function searchPattern(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}
