// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { test, expect } from '@playwright/test';
import type { TraceRun } from '../../src/shared/trace';
import { traceToCsv, traceToHtml, traceToJson } from '../../src/shared/traceExport';

const RUN: TraceRun = {
  host: 'example.com',
  targetIp: '93.184.215.14',
  family: 4,
  status: 'done',
  hops: [
    { hop: 1, rtts: [0, 1, null], ip: '192.168.1.1', addressClass: 'private', location: null },
    { hop: 2, rtts: [null, null, null], ip: null, addressClass: null, location: null },
    {
      hop: 3,
      rtts: [12, 11, 13],
      ip: '93.184.215.14',
      addressClass: 'public',
      location: { countryCode: 'US', countryName: 'United States', asn: 15133, org: '=HYPERLINK("http://x"),"Edgecast"' },
    },
  ],
  message: null,
  startedAt: Date.UTC(2026, 10, 23, 12, 0, 0),
  finishedAt: Date.UTC(2026, 10, 23, 12, 0, 20),
  reachedTarget: true,
  targetLocation: null,
  cdn: null,
};

test.describe('trace export', () => {
  test('CSV has a row per hop, with lost probes and the estimate wording', () => {
    const lines = traceToCsv(RUN).trimEnd().split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe('1,192.168.1.1,0,1,,1,private,,,,,');
    expect(lines[2]).toBe('2,,,,,3,,,,,,');
    expect(lines[3]).toContain('country-level estimate');
  });

  test('a cell that would run as a spreadsheet formula is defused and quoted', () => {
    const row = traceToCsv(RUN).split('\r\n')[3]!;
    expect(row).toContain(`"'=HYPERLINK(""http://x""),""Edgecast"""`);
  });

  test('JSON says what it is, and where its locations come from', () => {
    const json = JSON.parse(traceToJson(RUN, 'https://example.com/', 'November 2026')) as Record<string, unknown>;
    expect(json['host']).toBe('example.com');
    expect(json['finishedAt']).toBe('2026-11-23T12:00:20.000Z');
    expect(json['locationData']).toMatchObject({ edition: 'November 2026', accuracy: 'country-level estimate' });
    expect(String(json['description'])).toContain('return path');
  });

  test('the PDF report has a row per hop, runs nothing, and escapes what the network named', () => {
    const hostile: TraceRun = {
      ...RUN,
      host: '<img src=x onerror=alert(1)>.example',
      hops: [
        ...RUN.hops,
        {
          hop: 4,
          rtts: [5, 5, 5],
          ip: '203.0.113.9',
          addressClass: 'public',
          location: { countryCode: 'GB', countryName: '<script>alert(1)</script>', asn: 1, org: '"><b>owned</b>' },
        },
      ],
    };
    const html = traceToHtml(hostile, 'https://example.com/?q=<x>', 'November 2026');
    expect(html.match(/<tr>/g)).toHaveLength(4 + 1);
    expect(html).toContain("default-src 'none'");
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<b>owned</b>');
    expect(html).toContain('Private network');
    expect(html).toContain('No reply');
    expect(html).toContain('&lt;1 ms');
    expect(html).toContain('Round Trips');
    expect(html).toContain('Estimated Country');
    expect(html).toContain('DB-IP');
  });
});
