import { formatTime } from './tz';

export type Range = { start_min: number; end_min: number };
export type Slot = { start_min: number; end_min: number; time: string };

/**
 * Free slots for one doctor on one day.
 * A slot only exists inside a working range, aligned to the grid from the range start,
 * and only if it is not already taken and not before `minStartMin`.
 */
export function slotsForDay(
  ranges: Range[],
  slotMinutes: number,
  taken: number[],
  minStartMin = 0,
): Slot[] {
  const takenSet = new Set(taken);
  const out: Slot[] = [];
  for (const range of ranges) {
    for (let start = range.start_min; start + slotMinutes <= range.end_min; start += slotMinutes) {
      if (start < minStartMin) continue;
      if (takenSet.has(start)) continue;
      out.push({ start_min: start, end_min: start + slotMinutes, time: formatTime(start) });
    }
  }
  return out.sort((a, b) => a.start_min - b.start_min);
}

/** True when `start` is a real, aligned slot inside one of the working ranges. */
export function isBookableSlot(start: number, ranges: Range[], slotMinutes: number): boolean {
  if (!Number.isInteger(start) || start < 0) return false;
  for (const range of ranges) {
    if (start < range.start_min) continue;
    if (start + slotMinutes > range.end_min) continue;
    if ((start - range.start_min) % slotMinutes === 0) return true;
  }
  return false;
}

export function mergeRanges(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a.start_min - b.start_min);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.start_min <= last.end_min) {
      last.end_min = Math.max(last.end_min, r.end_min);
    } else {
      out.push({ ...r });
    }
  }
  return out;
}
