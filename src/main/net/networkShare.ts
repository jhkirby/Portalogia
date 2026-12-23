// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

/**
 * Whether an address is a file on another computer: a `file:` address naming a host (`file://host/share/…`, which is
 * what a `\\host\share\…` path becomes) or one whose path starts with two separators however it's written
 * (`file:////host/…`, `file:///%5C%5Chost/…`, `file:////?/UNC/host/…`). Windows answers any request for one by
 * sending the user's sign-in (an NTLM hash) to that host, so none is ever requested (SEC-002). A file on this computer
 * (`file:///C:/…`, `file://localhost/…`) isn't one.
 * @param url Any address.
 * @returns `true` for a network share, and for a `file:` address too malformed to tell.
 */
export function isNetworkShareUrl(url: string): boolean {
  if (!/^file:/i.test(url)) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return true;
  }
  if (parsed.hostname !== '') {
    return true;
  }
  let path: string;
  try {
    path = decodeURIComponent(parsed.pathname);
  } catch {
    return true;
  }
  return path.replace(/\\/g, '/').startsWith('//');
}
