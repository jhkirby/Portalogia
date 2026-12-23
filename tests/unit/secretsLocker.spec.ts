// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { test, expect } from '@playwright/test';
import { SecretsLocker, type SecretsLockSettings } from '../../src/main/security/SecretsLocker';

// When the secrets lock again: idle, the computer locking, the last Secrets tab closing.

function setup(settings: Partial<SecretsLockSettings> = {}) {
  let clock = 0;
  let locks = 0;
  let osLock: () => void = () => undefined;
  const current: SecretsLockSettings = {
    secretsLockMinutes: 15,
    lockOnOsLock: true,
    lockWhenLastSecretsTabCloses: false,
    ...settings,
  };
  const locker = new SecretsLocker({
    lock: () => {
      locks += 1;
    },
    settings: () => current,
    onOsLock: (listener) => {
      osLock = listener;
    },
    now: () => clock,
    setInterval: () => undefined,
  });
  return {
    locker,
    advance: (ms: number) => {
      clock += ms;
    },
    osLock: () => osLock(),
    locks: () => locks,
  };
}

test('locks once unused for the set time, and use starts the time again', () => {
  const run = setup({ secretsLockMinutes: 5 });
  run.advance(4 * 60_000);
  run.locker.check();
  expect(run.locks()).toBe(0);
  run.locker.noteActivity();
  run.advance(4 * 60_000);
  run.locker.check();
  expect(run.locks()).toBe(0);
  run.advance(60_000);
  run.locker.check();
  expect(run.locks()).toBe(1);
});

test('never locks for being idle when set to never', () => {
  const run = setup({ secretsLockMinutes: 0 });
  run.advance(24 * 60 * 60_000);
  run.locker.check();
  expect(run.locks()).toBe(0);
});

test('locks when the computer locks or sleeps, only if that setting is on', () => {
  const on = setup();
  on.osLock();
  expect(on.locks()).toBe(1);
  const off = setup({ lockOnOsLock: false });
  off.osLock();
  expect(off.locks()).toBe(0);
});

test('locks when the last Secrets tab closes, only if that setting is on', () => {
  const on = setup({ lockWhenLastSecretsTabCloses: true });
  on.locker.secretsTabCount(2);
  on.locker.secretsTabCount(1);
  expect(on.locks()).toBe(0);
  on.locker.secretsTabCount(0);
  expect(on.locks()).toBe(1);
  // None open to begin with isn't a tab closing.
  on.locker.secretsTabCount(0);
  expect(on.locks()).toBe(1);
  const off = setup();
  off.locker.secretsTabCount(1);
  off.locker.secretsTabCount(0);
  expect(off.locks()).toBe(0);
});
