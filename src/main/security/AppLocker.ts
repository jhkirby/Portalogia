// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

/** What the locker needs from the app. */
export interface AppLockerDeps {
  /** Whether app login is on, and the minutes idle before locking (0 for never). */
  readonly settings: () => { readonly appLogin: boolean; readonly appIdleLockMinutes: number };
  /** Seconds since the user last used the computer at all (Electron's `powerMonitor.getSystemIdleTime`). */
  readonly systemIdleSeconds: () => number;
  /** Whether the app is covered already. */
  readonly covered: () => boolean;
  /** Locks the secrets and covers every window with the password screen. */
  readonly lockApp: () => void;
  readonly setInterval: (callback: () => void, ms: number) => unknown;
}

/** How often the idle time is looked at. */
const CHECK_EVERY_MS = 15_000;

/**
 * Locks the whole app after a while idle (settings.md, Security › App login): only with app login on, and only once
 * the computer itself has gone unused for the set time, so reading a long page without touching anything still
 * counts as idle, as it would for Windows' own screen lock.
 */
export class AppLocker {
  public constructor(private readonly deps: AppLockerDeps) {
    deps.setInterval(() => this.check(), CHECK_EVERY_MS);
  }

  /** Locks the app once it's been idle long enough. Run by the interval; exposed for tests. */
  public check(): void {
    const { appLogin, appIdleLockMinutes } = this.deps.settings();
    if (!appLogin || appIdleLockMinutes <= 0 || this.deps.covered()) {
      return;
    }
    if (this.deps.systemIdleSeconds() >= appIdleLockMinutes * 60) {
      this.deps.lockApp();
    }
  }
}
