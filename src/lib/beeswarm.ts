/**
 * Deterministically place points inside collision bins. Points in different
 * bins start at offset 0; collisions alternate right, left, further right, and
 * so on. Bins are supplied by the renderer in device space.
 */
export function beeswarmOffsets(points: { id: number; bin: number }[]): Map<number, number> {
  const occupied = new Map<number, Set<number>>();
  const offsets = new Map<number, number>();
  const sorted = [...points].sort((a, b) => a.bin - b.bin || a.id - b.id);

  for (const point of sorted) {
    let slots = occupied.get(point.bin);
    if (!slots) {
      slots = new Set<number>();
      occupied.set(point.bin, slots);
    }
    let slot = 0;
    while (slots.has(slot)) slot = slot <= 0 ? -slot + 1 : -slot;
    slots.add(slot);
    offsets.set(point.id, slot);
  }
  return offsets;
}
