// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { test, expect } from '@playwright/test';
import { AppLocker } from '../../src/main/security/AppLocker';

// The whole app locked after a while idle, with app login on.

function setup(appLogin: boolean, appIdleLockMinutes: number) {
  let idle = 0;
  let covered = false;
  let locks = 0;
  const locker = new AppLocker({
    settings: () => ({ appLogin, appIdleLockMinutes }),
    systemIdleSeconds: () => idle,
    covered: () => covered,
    lockApp: () => {
      locks += 1;
      covered = true;
    },
    setInterval: () => undefined,
  });
  return {
    check: () => locker.check(),
    idleFor: (seconds: number) => {
      idle = seconds;
    },
    locks: () => locks,
  };
}

test('locks once the computer has been idle for the set minutes', () => {
  const run = setup(true, 5);
  run.idleFor(4 * 60 + 59);
  run.check();
  expect(run.locks()).toBe(0);
  run.idleFor(5 * 60);
  run.check();
  expect(run.locks()).toBe(1);
  // Covered already: not covered again.
  run.check();
  expect(run.locks()).toBe(1);
});

test('never locks without app login, or when set to never', () => {
  const noLogin = setup(false, 5);
  noLogin.idleFor(3600);
  noLogin.check();
  expect(noLogin.locks()).toBe(0);
  const never = setup(true, 0);
  never.idleFor(3600);
  never.check();
  expect(never.locks()).toBe(0);
});
