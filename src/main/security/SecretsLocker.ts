// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

/** The settings the locker follows (`security` in `@shared/settings`). */
export interface SecretsLockSettings {
  /** Minutes without use before the secrets lock again; 0 for never. */
  readonly secretsLockMinutes: number;
  readonly lockOnOsLock: boolean;
  readonly lockWhenLastSecretsTabCloses: boolean;
}

/** What the locker needs from the app (Electron's `powerMonitor` and the clock, in it). */
export interface SecretsLockerDeps {
  readonly lock: () => void;
  readonly settings: () => SecretsLockSettings;
  /** Subscribes to the computer locking its screen or going to sleep. */
  readonly onOsLock: (listener: () => void) => void;
  readonly now: () => number;
  readonly setInterval: (callback: () => void, ms: number) => unknown;
}

/** How often the idle time is looked at. */
const CHECK_EVERY_MS = 15_000;

/**
 * Locks the secrets again (settings.md, Security › "When it locks again"): after a while without use, when the
 * computer locks or sleeps, and when the last Secrets tab closes. Each is a setting. Locking as the app closes is
 * always done, by main, not here. "Use" is anything done with the secrets: working in a Secrets tab, a secret filled
 * into a page or copied.
 */
export class SecretsLocker {
  private lastActivity: number;
  private secretsTabs = 0;

  public constructor(private readonly deps: SecretsLockerDeps) {
    this.lastActivity = deps.now();
    deps.onOsLock(() => {
      if (this.deps.settings().lockOnOsLock) {
        this.deps.lock();
      }
    });
    deps.setInterval(() => this.check(), CHECK_EVERY_MS);
  }

  /** The secrets were used (or just unlocked): the idle time starts again. */
  public noteActivity(): void {
    this.lastActivity = this.deps.now();
  }

  /**
   * How many Secrets tabs are open now; call on every change of the tabs. Going from some to none locks, when that
   * setting is on.
   * @param count Open Secrets tabs, in every window.
   */
  public secretsTabCount(count: number): void {
    const before = this.secretsTabs;
    this.secretsTabs = count;
    if (before > 0 && count === 0 && this.deps.settings().lockWhenLastSecretsTabCloses) {
      this.deps.lock();
    }
  }

  /** Locks once the secrets have gone unused for the set time. Also run by the interval; exposed for tests. */
  public check(): void {
    const minutes = this.deps.settings().secretsLockMinutes;
    if (minutes > 0 && this.deps.now() - this.lastActivity >= minutes * 60_000) {
      this.deps.lock();
    }
  }
}
