// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { test, expect } from '@playwright/test';
import { MAX_LOGGED_REQUESTS, SiteRequestLog, type LoggedRequestDetails } from '../../src/main/browser/SiteRequestLog';

let nextId = 100;
function request(url: string, overrides: Partial<LoggedRequestDetails> = {}): LoggedRequestDetails {
  nextId += 1;
  return { id: nextId, url, webContentsId: 7, resourceType: 'image', statusCode: 200, ip: '93.184.215.14', fromCache: false, ...overrides };
}

test.describe('SiteRequestLog', () => {
  test('groups a page’s requests by host, its own host first', () => {
    const log = new SiteRequestLog();
    log.recordCompleted(request('https://example.com/', { id: 1, resourceType: 'mainFrame' }));
    log.recordCompleted(request('https://cdn.example.net/a.js', { ip: '151.101.1.1' }));
    log.recordCompleted(request('https://cdn.example.net/b.js', { ip: '151.101.1.1' }));
    log.recordCompleted(request('https://example.com/style.css'));
    log.recordCompleted(request('https://fonts.example.org/f.woff2', { ip: '[2a00:1450::1]' }));
    const hosts = log.hostsFor(7);
    expect(hosts.map((host) => [host.host, host.requestCount, host.isMainHost])).toEqual([
      ['example.com', 2, true],
      ['cdn.example.net', 2, false],
      ['fonts.example.org', 1, false],
    ]);
    expect(hosts[2]?.addresses).toEqual(['2a00:1450::1']);
  });

  test('keeps only the headers that reveal a CDN', () => {
    const log = new SiteRequestLog();
    log.recordCompleted(
      request('https://example.com/', {
        id: 1,
        resourceType: 'mainFrame',
        responseHeaders: { 'CF-RAY': ['8abc-IAD'], 'Set-Cookie': ['secret=1'], Server: ['cloudflare'] },
      }),
    );
    expect(log.hostsFor(7)[0]?.headers).toEqual({ 'cf-ray': '8abc-IAD', server: 'cloudflare' });
  });

  test('a new document request starts the page’s log over', () => {
    const log = new SiteRequestLog();
    log.recordCompleted(request('https://one.example/', { id: 1, resourceType: 'mainFrame' }));
    log.recordCompleted(request('https://cdn.one.example/x.png'));
    log.recordCompleted(request('https://two.example/', { id: 2, resourceType: 'mainFrame' }));
    expect(log.hostsFor(7).map((host) => host.host)).toEqual(['two.example']);
  });

  test('a request served from the cache, with no address, still counts', () => {
    const log = new SiteRequestLog();
    const cached: Partial<LoggedRequestDetails> = request('https://example.com/', { id: 1, resourceType: 'mainFrame', fromCache: true });
    delete cached.ip;
    log.recordCompleted(cached as LoggedRequestDetails);
    expect(log.hostsFor(7)[0]).toMatchObject({ host: 'example.com', addresses: [], requestCount: 1 });
  });

  test('stops logging past its cap, and ignores what isn’t a web page’s', () => {
    const log = new SiteRequestLog();
    log.recordCompleted(request('https://example.com/', { id: 1, resourceType: 'mainFrame' }));
    for (let index = 0; index < MAX_LOGGED_REQUESTS + 50; index += 1) {
      log.recordCompleted(request(`https://example.com/${index}`));
    }
    expect(log.hostsFor(7)[0]?.requestCount).toBe(MAX_LOGGED_REQUESTS);
    const noPage: Partial<LoggedRequestDetails> = request('https://example.com/x');
    delete noPage.webContentsId;
    log.recordCompleted(noPage as LoggedRequestDetails);
    log.recordCompleted(request('portalogia://home/', { webContentsId: 9 }));
    expect(log.has(9)).toBe(false);
  });

  test('forget drops a closed tab’s log', () => {
    const log = new SiteRequestLog();
    log.recordCompleted(request('https://example.com/', { id: 1, resourceType: 'mainFrame' }));
    log.forget(7);
    expect(log.hostsFor(7)).toEqual([]);
    expect(log.has(7)).toBe(false);
  });

  test('keeps each host’s origin for its link, preferring https, port and all', () => {
    const log = new SiteRequestLog();
    log.recordCompleted(request('https://example.com/', { id: 1, resourceType: 'mainFrame' }));
    log.recordCompleted(request('http://cdn.example.net:8080/a.js'));
    log.recordCompleted(request('http://mixed.example.org/a.js'));
    log.recordCompleted(request('https://mixed.example.org/b.js'));
    log.recordCompleted(request('http://mixed.example.org/c.js'));
    const origins = Object.fromEntries(log.hostsFor(7).map((host) => [host.host, host.origin]));
    expect(origins).toEqual({
      'example.com': 'https://example.com',
      'cdn.example.net': 'http://cdn.example.net:8080',
      'mixed.example.org': 'https://mixed.example.org',
    });
  });
});
