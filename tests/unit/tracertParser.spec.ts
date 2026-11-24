// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { test, expect } from '@playwright/test';
import { LineSplitter, parseTracertLine } from '../../src/main/net/tracertParser';

const ENGLISH = [
  '',
  'Tracing route to 8.8.8.8 over a maximum of 30 hops',
  '',
  '  1    <1 ms    <1 ms    <1 ms  192.168.1.1',
  '  2     9 ms     8 ms    10 ms  100.64.0.1',
  '  3     *        *        *     Request timed out.',
  '  4    12 ms     *       11 ms  72.14.215.85',
  ' 10    14 ms    13 ms    13 ms  8.8.8.8',
  '',
  'Trace complete.',
];

test.describe('parseTracertLine', () => {
  test('reads every hop of English output and nothing else', () => {
    const hops = ENGLISH.map(parseTracertLine).filter((hop) => hop !== null);
    expect(hops).toEqual([
      { hop: 1, rtts: [0, 0, 0], ip: '192.168.1.1' },
      { hop: 2, rtts: [9, 8, 10], ip: '100.64.0.1' },
      { hop: 3, rtts: [null, null, null], ip: null },
      { hop: 4, rtts: [12, null, 11], ip: '72.14.215.85' },
      { hop: 10, rtts: [14, 13, 13], ip: '8.8.8.8' },
    ]);
  });

  test('reads translated output by its structure (German, with its own words)', () => {
    expect(parseTracertLine('Routenverfolgung zu 8.8.8.8 über maximal 30 Hops')).toBeNull();
    expect(parseTracertLine('  2     9 ms     8 ms    10 ms  10.0.0.1')).toEqual({ hop: 2, rtts: [9, 8, 10], ip: '10.0.0.1' });
    expect(parseTracertLine('  3     *        *        *     Zeitüberschreitung der Anforderung.')).toEqual({
      hop: 3,
      rtts: [null, null, null],
      ip: null,
    });
    expect(parseTracertLine('Ablaufverfolgung beendet.')).toBeNull();
  });

  test('reads a unit word with no digits in it, and a unit joined to the number', () => {
    expect(parseTracertLine('  5    20 毫秒    21 毫秒    19 毫秒  203.0.113.9')).toEqual({
      hop: 5,
      rtts: [20, 21, 19],
      ip: '203.0.113.9',
    });
    expect(parseTracertLine('  5    20ms    21ms    <1ms  203.0.113.9')).toEqual({ hop: 5, rtts: [20, 21, 0], ip: '203.0.113.9' });
  });

  test('reads IPv6 hops, and the bracketed address after a name', () => {
    expect(parseTracertLine('  4    12 ms    11 ms    11 ms  2001:4860:0:1::1')).toEqual({
      hop: 4,
      rtts: [12, 11, 11],
      ip: '2001:4860:0:1::1',
    });
    expect(parseTracertLine('  6    30 ms    31 ms    30 ms  router.example.net [198.51.100.7]')?.ip).toBe('198.51.100.7');
  });

  test('a hop that reports itself unreachable keeps its address', () => {
    expect(parseTracertLine('  7    10 ms     9 ms    10 ms  10.9.9.9  reports: Destination net unreachable.')?.ip).toBe(
      '10.9.9.9',
    );
  });

  test('lines that only look like hops are ignored', () => {
    expect(parseTracertLine('0  1 ms 1 ms 1 ms 1.1.1.1')).toBeNull();
    expect(parseTracertLine('  2   9 ms   8 ms')).toBeNull();
    expect(parseTracertLine('over a maximum of 30 hops:')).toBeNull();
  });
});

test.describe('LineSplitter', () => {
  test('joins lines split across chunks and keeps the tail for flush', () => {
    const splitter = new LineSplitter();
    expect(splitter.push('  1    <1 ms  ')).toEqual([]);
    expect(splitter.push('  <1 ms    <1 ms  192.168.1.1\r\n  2  ')).toEqual(['  1    <1 ms    <1 ms    <1 ms  192.168.1.1']);
    expect(splitter.flush()).toEqual(['  2  ']);
    expect(splitter.flush()).toEqual([]);
  });
});
