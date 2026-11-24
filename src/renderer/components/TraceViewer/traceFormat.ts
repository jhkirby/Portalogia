// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import type { TraceHop } from '@shared/trace';

/** How many owner colours the tokens define (`--trace-series-1…6` in colors.css); more owners reuse them in turn. */
export const OWNER_COLOR_COUNT = 6;

/** Plain words for each address class (kept in `@shared/trace`, which the PDF report uses too). */
export { ADDRESS_CLASS_LABELS } from '@shared/trace';

/**
 * A colour slot per network owner, in the order they first appear along the path, so the graph, table and map agree
 * on which colour is whose.
 * @param hops The trace's hops.
 * @returns The 1-based token slot by ASN.
 */
export function ownerSlots(hops: readonly TraceHop[]): ReadonlyMap<number, number> {
  const slots = new Map<number, number>();
  for (const hop of hops) {
    const asn = hop.location?.asn;
    if (asn !== null && asn !== undefined && !slots.has(asn)) {
      slots.set(asn, (slots.size % OWNER_COLOR_COUNT) + 1);
    }
  }
  return slots;
}

/**
 * The CSS colour a hop is drawn in: its owner's, grey for a private hop, the silent grey for one that didn't reply,
 * and the text colour for a public hop whose owner the database doesn't know.
 * @param hop The hop.
 * @param slots From `ownerSlots`.
 */
export function hopColor(hop: TraceHop, slots: ReadonlyMap<number, number>): string {
  if (hop.ip === null) {
    return 'var(--trace-silent)';
  }
  const asn = hop.location?.asn;
  const slot = asn !== null && asn !== undefined ? slots.get(asn) : undefined;
  if (slot !== undefined) {
    return `var(--trace-series-${slot})`;
  }
  return hop.addressClass === 'public' ? 'var(--color-tab-text)' : 'var(--trace-private)';
}

/**
 * A round trip as the table shows it.
 * @param rtt Milliseconds, or `null` for a lost probe.
 */
export function formatRtt(rtt: number | null): string {
  if (rtt === null) {
    return '—';
  }
  return rtt === 0 ? '<1 ms' : `${rtt} ms`;
}

/**
 * The middle of a hop's replies, for the graph's label.
 * @param rtts The hop's probes.
 * @returns Milliseconds, or `null` if every probe was lost.
 */
export function medianRtt(rtts: readonly (number | null)[]): number | null {
  const answered = rtts.filter((rtt): rtt is number => rtt !== null).sort((a, b) => a - b);
  if (answered.length === 0) {
    return null;
  }
  return answered[Math.floor((answered.length - 1) / 2)]!;
}
