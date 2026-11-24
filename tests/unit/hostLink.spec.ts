// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { test, expect } from '@playwright/test';
import { openableHostLink } from '../../src/main/net/hostLink';

test.describe('openableHostLink', () => {
  test('a public https host opens where the page reached it, port and all', () => {
    expect(openableHostLink('https://cdn.example.net', ['151.101.1.1'])).toBe('https://cdn.example.net/');
    expect(openableHostLink('https://cdn.example.net:8443', ['151.101.1.1'])).toBe('https://cdn.example.net:8443/');
    expect(openableHostLink('https://[2a00:1450::1]', [])).toBe('https://[2a00:1450::1]/');
  });

  test('a host reached only over http opens at https on the default port', () => {
    expect(openableHostLink('http://ads.example.com', ['93.184.215.14'])).toBe('https://ads.example.com/');
    expect(openableHostLink('http://ads.example.com:8080', ['93.184.215.14'])).toBe('https://ads.example.com/');
  });

  test('a device on this computer or the local network is refused, by name, by IP, or by where it answered', () => {
    for (const origin of [
      'http://localhost:3000',
      'https://printer.local',
      'http://router',
      'https://nas.home.arpa',
      'http://files.lan',
      'https://wiki.corp',
      'http://127.0.0.1',
      'http://192.168.1.1',
      'http://10.0.0.5:8080',
      'http://[::1]',
      'http://[fe80::1]',
      'http://100.64.0.1',
    ]) {
      expect(openableHostLink(origin, []), origin).toBeNull();
    }
    // A public-looking name the page reached at a private address is still a local device.
    expect(openableHostLink('https://intranet.example.com', ['10.1.2.3'])).toBeNull();
    expect(openableHostLink('https://split.example.com', ['93.184.215.14', '192.168.0.10'])).toBeNull();
  });

  test('anything that is not an http(s) origin is refused', () => {
    expect(openableHostLink('javascript:alert(1)', [])).toBeNull();
    expect(openableHostLink('file:///C:/Windows', [])).toBeNull();
    expect(openableHostLink('not a url', [])).toBeNull();
  });
});
