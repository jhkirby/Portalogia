// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import { request } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { Readable } from 'node:stream';
import { resolvePublicAddresses, resolveWithDns, type HostResolver } from './publicAddress';

/**
 * A host-name lookup that answers only with public addresses (`resolvePublicAddresses`), and fails for any other.
 * Given to the connection itself, it checks the very address connected to: a check made before the request, with
 * its own lookup, can be passed by a host that changes its answer in between (DNS rebinding).
 * @param resolveHost Resolves a host name.
 */
export function publicOnlyLookup(resolveHost: HostResolver = resolveWithDns): LookupFunction {
  const lookup = (
    hostname: string,
    options: { all?: boolean },
    callback: (error: NodeJS.ErrnoException | null, address: unknown, family?: number) => void,
  ): void => {
    void resolvePublicAddresses(hostname, resolveHost).then((result) => {
      if (!result.ok) {
        const error: NodeJS.ErrnoException = new Error(`${hostname} is not a public address`);
        error.code = 'ENOTFOUND';
        callback(error, options.all ? [] : '', 4);
        return;
      }
      if (options.all) {
        callback(null, result.addresses.map((address) => ({ address, family: isIP(address) })));
        return;
      }
      const [address = ''] = result.addresses;
      callback(null, address, isIP(address));
    });
  };
  return lookup as unknown as LookupFunction;
}

/**
 * A plain `GET` over `https:` that connects to public addresses only (`publicOnlyLookup`). Sends no cookies, follows
 * no redirects (the caller checks and follows each), and asks for no compression, so the body arrives as sent.
 * @param url The address.
 * @param init Only `signal` is used, to give up on a slow reply.
 * @returns The reply, its body still streaming.
 */
export function publicOnlyFetch(url: string, init: { readonly signal?: AbortSignal | null } = {}): Promise<Response> {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      url,
      { method: 'GET', lookup: publicOnlyLookup(), ...(init.signal ? { signal: init.signal } : {}) },
      (incoming) => {
        const headers = new Headers();
        for (const [name, value] of Object.entries(incoming.headers)) {
          for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
            headers.append(name, item);
          }
        }
        const status = incoming.statusCode ?? 502;
        const empty = status === 204 || status === 205 || status === 304;
        if (empty) {
          incoming.resume();
        }
        const body = empty ? null : (Readable.toWeb(incoming) as unknown as ReadableStream<Uint8Array>);
        resolve(new Response(body, { status, headers }));
      },
    );
    outgoing.on('error', reject);
    outgoing.end();
  });
}
