// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import type { TraceHop } from '@shared/trace';
import { ADDRESS_CLASS_LABELS, formatRtt, hopColor } from './traceFormat';

/** The location data's credit, on the headings of the columns it fills. */
const LOCATION_DATA_CREDIT = 'IP Geolocation by DB-IP (db-ip.com), CC BY 4.0';

interface TraceTableProps {
  readonly hops: readonly TraceHop[];
  readonly slots: ReadonlyMap<number, number>;
  readonly highlightedHop: number | null;
  readonly onHighlight: (hop: number | null) => void;
}

/**
 * The trace's hops as a table, filling in as they arrive: each probe's round trip, how many were lost, the network
 * that runs the router, and the country it's estimated to be in. Hovering or focusing a row lights its node in the
 * graph, and the other way round.
 */
export function TraceTable({ hops, slots, highlightedHop, onHighlight }: TraceTableProps) {
  return (
    <div className="trace-table__wrap">
      <table className="trace-table">
        <thead>
          <tr>
            <th scope="col">Hop</th>
            <th scope="col">Address</th>
            <th scope="col" colSpan={3}>
              Round Trips
            </th>
            <th scope="col">Lost</th>
            {/* The two columns DB-IP's databases fill carry its credit, as its CC BY 4.0 license asks of pages that
                show its data (`resources/geo/SOURCE.md`). */}
            <th scope="col" className="chrome-tooltip" data-tooltip={LOCATION_DATA_CREDIT}>
              Network
            </th>
            <th scope="col" className="chrome-tooltip" data-tooltip={LOCATION_DATA_CREDIT}>
              Estimated Country
            </th>
          </tr>
        </thead>
        <tbody>
          {hops.map((hop) => {
            const lost = hop.rtts.filter((rtt) => rtt === null).length;
            const nonPublic = hop.addressClass !== null && hop.addressClass !== 'public';
            return (
              <tr
                key={hop.hop}
                className={hop.hop === highlightedHop ? 'trace-table__row--highlighted' : undefined}
                tabIndex={0}
                onMouseEnter={() => onHighlight(hop.hop)}
                onMouseLeave={() => onHighlight(null)}
                onFocus={() => onHighlight(hop.hop)}
                onBlur={() => onHighlight(null)}
              >
                <td className="trace-table__hop">
                  <span className="trace-table__swatch" style={{ background: hopColor(hop, slots) }} aria-hidden="true" />
                  {hop.hop}
                </td>
                <td className="trace-table__ip">
                  {hop.ip ?? <span className="trace-muted">No reply</span>}
                  {nonPublic && hop.addressClass && (
                    <span className="trace-badge">{ADDRESS_CLASS_LABELS[hop.addressClass]}</span>
                  )}
                </td>
                {[0, 1, 2].map((index) => (
                  <td key={index} className="trace-table__rtt">
                    {formatRtt(hop.rtts[index] ?? null)}
                  </td>
                ))}
                <td className={lost > 0 ? 'trace-table__lost' : 'trace-muted'}>{lost}</td>
                <td>
                  {hop.location?.asn !== null && hop.location?.asn !== undefined ? (
                    <>
                      <span className="trace-muted">AS{hop.location.asn}</span> {hop.location.org}
                    </>
                  ) : (
                    <span className="trace-muted">—</span>
                  )}
                </td>
                <td>
                  {hop.location?.countryCode ? (
                    (hop.location.countryName ?? hop.location.countryCode)
                  ) : (
                    <span className="trace-muted">{nonPublic ? 'Not located' : '—'}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
