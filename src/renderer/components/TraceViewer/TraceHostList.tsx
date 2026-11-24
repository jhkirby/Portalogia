// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { useEffect, useRef, useState } from 'react';
import type { TraceHost } from '@shared/trace';
import { CheckIcon, CopyIcon, OpenInNewTabIcon } from '../icons';

/** How long a row's copy button shows its checkmark after copying (as the History page's rows do). */
const COPIED_FEEDBACK_MS = 1200;

interface TraceHostListProps {
  readonly hosts: readonly TraceHost[];
  readonly selected: string | null;
  readonly onSelect: (host: string) => void;
}

/**
 * The hosts the page loaded anything from, its own first: pick one to trace it. Each shows the address the page
 * reached it at and how many requests went there, and, while the pointer is over it, buttons to open its site in a
 * new tab or copy its link, as the History page's rows have. Main builds the link from what the page fetched, so
 * these only ever name a host; Open always uses https and is off for a device on the local network.
 */
export function TraceHostList({ hosts, selected, onSelect }: TraceHostListProps) {
  const api = window.portalogiaTrace;
  const [copiedHost, setCopiedHost] = useState<string | null>(null);
  const copiedTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copiedTimer.current !== null) {
        window.clearTimeout(copiedTimer.current);
      }
    },
    [],
  );

  const copy = (host: string): void => {
    api.copyHost(host);
    setCopiedHost(host);
    if (copiedTimer.current !== null) {
      window.clearTimeout(copiedTimer.current);
    }
    copiedTimer.current = window.setTimeout(() => setCopiedHost(null), COPIED_FEEDBACK_MS);
  };

  if (hosts.length === 0) {
    return (
      <p className="trace-hosts__empty">
        No requests were seen for this page yet. Reload it, then open the trace again.
      </p>
    );
  }
  return (
    <ul className="trace-hosts" aria-label="Hosts this page loaded from">
      {hosts.map((host) => {
        const isCopied = copiedHost === host.host;
        return (
          <li key={host.host} className={`trace-hosts__item${host.host === selected ? ' trace-hosts__item--selected' : ''}`}>
            <button
              type="button"
              className="trace-hosts__row"
              aria-pressed={host.host === selected}
              onClick={() => onSelect(host.host)}
            >
              <span className="trace-hosts__name">{host.host}</span>
              <span className="trace-hosts__meta">
                {host.addresses[0] ?? 'address not reported'}
                {host.addresses.length > 1 && ` +${host.addresses.length - 1}`}
                {' · '}
                {host.requestCount} {host.requestCount === 1 ? 'request' : 'requests'}
              </span>
            </button>
            <div className="trace-hosts__actions">
              {/* A device on this computer or the local network isn't opened (main refuses it too). The tooltip sits on a
                  wrapper: a disabled button gets no pointer events, so it couldn't say why. */}
              <span
                className="trace-hosts__action-slot chrome-tooltip"
                data-tooltip={host.canOpen ? 'Open in new tab' : "A local address: it isn't opened"}
              >
                <button
                  type="button"
                  className="trace-hosts__action hover-grow"
                  aria-label={host.canOpen ? `Open ${host.host} in a new tab` : `${host.host} is a local address and can't be opened`}
                  disabled={!host.canOpen}
                  onClick={() => api.openHost(host.host)}
                >
                  <OpenInNewTabIcon />
                </button>
              </span>
              <button
                type="button"
                className={`trace-hosts__action hover-grow chrome-tooltip${isCopied ? ' trace-hosts__action--done' : ''}`}
                aria-label={`Copy ${host.host}'s link`}
                data-tooltip={isCopied ? 'Copied' : 'Copy link'}
                onClick={() => copy(host.host)}
              >
                {isCopied ? <CheckIcon /> : <CopyIcon />}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
