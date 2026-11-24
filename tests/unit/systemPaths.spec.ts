// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { test, expect } from '@playwright/test';
import { system32Path } from '../../src/main/platform/systemPaths';

test.describe('system32Path', () => {
  test('a tool is named by its full path under System32, never a bare name', () => {
    expect(system32Path(['tracert.exe'], 'C:\\Windows')).toBe('C:\\Windows\\System32\\tracert.exe');
    expect(system32Path(['taskkill.exe'], 'D:\\WINNT')).toBe('D:\\WINNT\\System32\\taskkill.exe');
  });

  test('a missing or relative system folder falls back to C:\\Windows rather than to a search', () => {
    expect(system32Path(['tracert.exe'], '')).toBe('C:\\Windows\\System32\\tracert.exe');
    expect(system32Path(['tracert.exe'], 'Windows')).toBe('C:\\Windows\\System32\\tracert.exe');
    expect(system32Path(['tracert.exe'], '.\\planted')).toBe('C:\\Windows\\System32\\tracert.exe');
  });
});
