// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { ADDRESS_CLASS_LABELS, type TraceRun } from './trace';

/**
 * One CSV cell: quoted when it holds a comma, quote or line break, and guarded against spreadsheet formulas (a cell
 * starting `=`, `+`, `-` or `@` would run as one when the file is opened in Excel).
 * @param value The cell's value.
 */
function csvCell(value: string | number | null): string {
  if (value === null) {
    return '';
  }
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * The trace table as CSV, one row per hop.
 * @param run The trace.
 */
export function traceToCsv(run: TraceRun): string {
  const header = ['hop', 'ip', 'rtt1_ms', 'rtt2_ms', 'rtt3_ms', 'timeouts', 'address_type', 'asn', 'network', 'country_code', 'country', 'location_accuracy'];
  const rows = run.hops.map((hop) => [
    hop.hop,
    hop.ip,
    hop.rtts[0] ?? null,
    hop.rtts[1] ?? null,
    hop.rtts[2] ?? null,
    hop.rtts.filter((rtt) => rtt === null).length,
    hop.addressClass,
    hop.location?.asn ?? null,
    hop.location?.org ?? null,
    hop.location?.countryCode ?? null,
    hop.location?.countryName ?? null,
    hop.location ? 'country-level estimate' : null,
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/**
 * The trace as JSON, with what it is and how sure its locations are.
 * @param run The trace.
 * @param pageUrl The page it was traced from.
 * @param geoEdition The location databases' edition.
 */
export function traceToJson(run: TraceRun, pageUrl: string, geoEdition: string | null): string {
  return JSON.stringify(
    {
      description: 'Path from this computer to the host (the return path is not visible from here).',
      pageUrl,
      host: run.host,
      targetIp: run.targetIp,
      status: run.status,
      reachedTarget: run.reachedTarget,
      startedAt: new Date(run.startedAt).toISOString(),
      finishedAt: run.finishedAt === null ? null : new Date(run.finishedAt).toISOString(),
      cdn: run.cdn,
      locationData: {
        source: 'IP Geolocation by DB-IP (https://db-ip.com), CC BY 4.0',
        edition: geoEdition,
        accuracy: 'country-level estimate',
      },
      hops: run.hops,
    },
    null,
    2,
  );
}

/**
 * Text made safe to put in HTML, as an element's content or a quoted attribute's value.
 * @param value The text.
 */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/**
 * One round trip as the report writes it: `—` for a probe that timed out, `<1 ms` for under a millisecond.
 * @param rtt Milliseconds, or `null`.
 */
function reportRtt(rtt: number | null): string {
  return rtt === null ? '—' : rtt === 0 ? '&lt;1 ms' : `${rtt} ms`;
}

/**
 * The trace as a self-contained printable page, for saving as a PDF: what was traced and when, then the hop table as
 * the view shows it. No script and nothing fetched (its CSP says so); every value from the trace is escaped, since
 * names and networks come from the network.
 * @param run The trace.
 * @param pageUrl The page it was traced from.
 * @param geoEdition The location databases' edition.
 */
export function traceToHtml(run: TraceRun, pageUrl: string, geoEdition: string | null): string {
  const when = new Date(run.finishedAt ?? run.startedAt);
  const outcome =
    run.status === 'running'
      ? 'Still running when saved'
      : run.reachedTarget
        ? `Reached in ${run.hops.length} hops`
        : `Didn't reach the host in ${run.hops.length} hops`;
  const rows = run.hops
    .map((hop) => {
      const lost = hop.rtts.filter((rtt) => rtt === null).length;
      const kind =
        hop.addressClass !== null && hop.addressClass !== 'public' ? ` <span class="muted">(${escapeHtml(ADDRESS_CLASS_LABELS[hop.addressClass])})</span>` : '';
      const network =
        hop.location?.asn !== null && hop.location?.asn !== undefined
          ? `AS${hop.location.asn} ${escapeHtml(hop.location.org ?? '')}`
          : '—';
      const country = hop.location?.countryName ?? hop.location?.countryCode ?? '—';
      return `<tr>
  <td>${hop.hop}</td>
  <td>${hop.ip === null ? '<span class="muted">No reply</span>' : escapeHtml(hop.ip)}${kind}</td>
  <td class="num">${reportRtt(hop.rtts[0] ?? null)}</td>
  <td class="num">${reportRtt(hop.rtts[1] ?? null)}</td>
  <td class="num">${reportRtt(hop.rtts[2] ?? null)}</td>
  <td class="num">${lost}</td>
  <td>${network}</td>
  <td>${escapeHtml(country)}</td>
</tr>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'" />
<title>Site Trace: ${escapeHtml(run.host)}</title>
<style>
  @page { size: A4 landscape; margin: 14mm; }
  body { font: 11px -apple-system, 'Segoe UI', Roboto, sans-serif; color: #202124; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .page { font-style: italic; color: #5f6368; margin: 0 0 12px; word-break: break-all; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 0 0 14px; }
  dt { color: #5f6368; }
  dd { margin: 0; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 4px 6px; border-bottom: 1px solid #dadce0; text-align: left; vertical-align: top; }
  th { font-weight: 600; color: #5f6368; }
  .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .muted { color: #5f6368; }
  footer { margin-top: 14px; color: #5f6368; font-size: 9px; }
</style>
</head>
<body>
<h1>Site Trace: ${escapeHtml(run.host)}</h1>
<p class="page">${escapeHtml(pageUrl)}</p>
<dl>
  <dt>Traced to</dt><dd>${escapeHtml(run.targetIp ?? run.host)}</dd>
  <dt>Outcome</dt><dd>${escapeHtml(outcome)}</dd>
  <dt>When</dt><dd>${escapeHtml(when.toLocaleString())}</dd>
  ${run.cdn ? `<dt>Served by</dt><dd>${escapeHtml(run.cdn.name)}</dd>` : ''}
</dl>
<table>
<thead>
<tr><th>Hop</th><th>Address</th><th colspan="3">Round Trips</th><th>Lost</th><th>Network</th><th>Estimated Country</th></tr>
</thead>
<tbody>
${rows}
</tbody>
</table>
<footer>
  The path from this computer to the host; the way back can differ. Countries are country-level estimates.
  Location data: IP Geolocation by DB-IP (https://db-ip.com)${geoEdition ? `, ${escapeHtml(geoEdition)}` : ''}, CC BY 4.0.
</footer>
</body>
</html>
`;
}
