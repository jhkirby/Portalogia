// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { isIP } from 'node:net';

/** One hop line of `tracert` output, before it is located. */
export interface ParsedHop {
  readonly hop: number;
  /** Each probe's round-trip time in ms (`<1 ms` reads as 0), `null` for a `*`. */
  readonly rtts: readonly (number | null)[];
  readonly ip: string | null;
}

/** How many probes `tracert` sends per hop by default. */
const PROBES_PER_HOP = 3;

/**
 * Reads one line of Windows `tracert -d` output. Matched by structure, not words, because `tracert`'s messages are
 * translated: a hop number, three probes (`<1 ms`, `12 ms` or `*`, the unit in whatever the system language calls
 * it), then the replying address, if any. Header, footer and blank lines return `null`.
 *
 *     1    <1 ms    <1 ms    <1 ms  192.168.1.1
 *     3     *        *        *     Request timed out.
 *     4    12 ms     *       11 ms  2001:4860:0:1::1
 * @param line One line, with or without its line ending.
 * @returns The hop, or `null` if the line isn't one.
 */
export function parseTracertLine(line: string): ParsedHop | null {
  const tokens = line.trim().split(/\s+/);
  const first = tokens[0];
  if (first === undefined || !/^\d{1,3}$/.test(first)) {
    return null;
  }
  const hop = Number(first);
  let index = 1;
  const rtts: (number | null)[] = [];
  while (rtts.length < PROBES_PER_HOP && index < tokens.length) {
    const token = tokens[index]!;
    if (token === '*') {
      rtts.push(null);
      index += 1;
      continue;
    }
    // `12ms` written as one token, or `12` then its unit (`ms`, or the translated word) as the next.
    const joined = /^(<?)(\d+)(\D*)$/.exec(token);
    if (!joined) {
      return null;
    }
    // `<1 ms`: under a millisecond, which reads as 0.
    rtts.push(joined[1] === '<' ? 0 : Number(joined[2]));
    index += 1;
    const next = tokens[index];
    if (joined[3] === '' && next !== undefined && next !== '*' && !/\d/.test(next)) {
      index += 1;
    }
  }
  if (hop < 1 || rtts.length < PROBES_PER_HOP) {
    return null;
  }
  // The address is the first remaining token that is one: bare with `-d`, or `[1.2.3.4]` after a name without it.
  let ip: string | null = null;
  for (const token of tokens.slice(index)) {
    const bare = token.replace(/^\[|\]$/g, '');
    if (isIP(bare) !== 0) {
      ip = bare;
      break;
    }
  }
  return { hop, rtts, ip };
}

/**
 * Splits streamed output into whole lines: `push` takes each chunk and returns the lines it completed, keeping the
 * unfinished tail for the next chunk.
 */
export class LineSplitter {
  private tail = '';

  /**
   * @param chunk The next piece of output.
   * @returns The lines it finished.
   */
  public push(chunk: string): string[] {
    const text = this.tail + chunk;
    const lines = text.split(/\r?\n/);
    this.tail = lines.pop() ?? '';
    return lines;
  }

  /** @returns The last line, if output ended without a line break. */
  public flush(): string[] {
    const rest = this.tail;
    this.tail = '';
    return rest.trim() === '' ? [] : [rest];
  }
}
