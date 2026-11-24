// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import type { TraceRun } from '@shared/trace';
import { ADDRESS_CLASS_LABELS, hopColor, medianRtt } from './traceFormat';

interface TraceGraphProps {
  readonly run: TraceRun;
  readonly slots: ReadonlyMap<number, number>;
  readonly highlightedHop: number | null;
  readonly onHighlight: (hop: number | null) => void;
}

/** Space per hop, left to right. */
const COLUMN_PX = 72;
const NODE_RADIUS_PX = 9;
const HEIGHT_PX = 116;
const NODE_Y = 44;
const SIDE_PX = 36;

/**
 * The path as a network graph: you, then each hop in its own column, then the target. A node is coloured by the
 * network that runs it (the same colours as the table's swatches), grey for a private hop, and dashed for one that
 * didn't reply, so the gaps stay visible rather than being closed up. A target the trace didn't reach is drawn
 * dashed at the end. Drawn as plain SVG: there is nothing to load.
 */
export function TraceGraph({ run, slots, highlightedHop, onHighlight }: TraceGraphProps) {
  const showUnreachedTarget = run.status !== 'running' && !run.reachedTarget && run.targetIp !== null;
  const columns = run.hops.length + 1 + (showUnreachedTarget ? 1 : 0);
  const width = SIDE_PX * 2 + Math.max(1, columns - 1) * COLUMN_PX;
  const x = (column: number): number => SIDE_PX + column * COLUMN_PX;

  return (
    <div className="trace-graph" role="group" aria-label={`Network graph of the path to ${run.host}`}>
      <svg width={width} height={HEIGHT_PX} viewBox={`0 0 ${width} ${HEIGHT_PX}`}>
        {/* Edges first, so the nodes sit on top of them. */}
        {Array.from({ length: columns - 1 }, (_, index) => {
          const toHop = run.hops[index];
          const silent = (toHop && toHop.ip === null) || (index === columns - 2 && showUnreachedTarget);
          return (
            <line
              key={`edge-${index}`}
              className={`trace-graph__edge${silent ? ' trace-graph__edge--silent' : ''}`}
              x1={x(index) + NODE_RADIUS_PX}
              y1={NODE_Y}
              x2={x(index + 1) - NODE_RADIUS_PX}
              y2={NODE_Y}
            />
          );
        })}

        <g className="trace-graph__node trace-graph__node--you">
          <circle cx={x(0)} cy={NODE_Y} r={NODE_RADIUS_PX} />
          <text x={x(0)} y={NODE_Y + 28} textAnchor="middle">
            You
          </text>
        </g>

        {run.hops.map((hop, index) => {
          const column = index + 1;
          const rtt = medianRtt(hop.rtts);
          const highlighted = hop.hop === highlightedHop;
          const what =
            hop.ip === null
              ? 'no reply'
              : `${hop.ip}${hop.location?.org ? `, ${hop.location.org}` : ''}${
                  hop.location?.countryName ? `, ${hop.location.countryName} (estimate)` : ''
                }${hop.addressClass && hop.addressClass !== 'public' ? `, ${ADDRESS_CLASS_LABELS[hop.addressClass]}` : ''}`;
          return (
            <g
              key={hop.hop}
              className={`trace-graph__node chrome-tooltip${hop.ip === null ? ' trace-graph__node--silent' : ''}${
                highlighted ? ' trace-graph__node--highlighted' : ''
              }`}
              data-tooltip={`Hop ${hop.hop}: ${what}`}
              tabIndex={0}
              role="img"
              aria-label={`Hop ${hop.hop}: ${what}`}
              onMouseEnter={() => onHighlight(hop.hop)}
              onMouseLeave={() => onHighlight(null)}
              onFocus={() => onHighlight(hop.hop)}
              onBlur={() => onHighlight(null)}
            >
              <circle
                cx={x(column)}
                cy={NODE_Y}
                r={NODE_RADIUS_PX}
                style={hop.ip === null ? { stroke: hopColor(hop, slots) } : { fill: hopColor(hop, slots) }}
              />
              <text x={x(column)} y={NODE_Y - 16} textAnchor="middle" className="trace-graph__rtt">
                {rtt === null ? '' : rtt === 0 ? '<1' : rtt}
              </text>
              <text x={x(column)} y={NODE_Y + 28} textAnchor="middle">
                {hop.hop}
              </text>
              <text x={x(column)} y={NODE_Y + 44} textAnchor="middle" className="trace-graph__country">
                {hop.location?.countryCode ?? (hop.addressClass && hop.addressClass !== 'public' ? 'LAN' : '')}
              </text>
            </g>
          );
        })}

        {showUnreachedTarget && (
          <g
            className="trace-graph__node trace-graph__node--target chrome-tooltip"
            data-tooltip={`${run.host} (${run.targetIp ?? ''}): not reached`}
          >
            <circle cx={x(columns - 1)} cy={NODE_Y} r={NODE_RADIUS_PX} />
            <text x={x(columns - 1)} y={NODE_Y + 28} textAnchor="middle">
              Target
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
