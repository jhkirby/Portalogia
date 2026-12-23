// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { clipboard, ipcMain, type WebContents } from 'electron';
import { IpcChannel, type SecretFillPayload, type SecretUpdateResult } from '@shared/ipc-contract';
import { runSystemPowerShell, writePrivateText } from '../platform/privateClipboard';
import {
  secretAddRequestSchema,
  secretFilledReportSchema,
  secretIdRequestSchema,
  secretSetFillRequestSchema,
  secretUpdateRequestSchema,
} from '@shared/ipc-schemas';
import { isFillableOrigin, isSamePage, secretOriginOf, secretPathOf, secretSourceOf } from '@shared/secrets';
import { MAX_PASSWORD_CHARS, type PasswordResult } from '@shared/passwordRules';
import { z } from 'zod';
import type { PasswordService } from '../security/PasswordService';
import type { SecretStore } from './SecretStore';
import type { SharedTabRegistry } from './SharedTabRegistry';

const unlockRequestSchema = z.object({ password: z.string().min(1).max(MAX_PASSWORD_CHARS * 2) });

/** What else the controller reports to and asks of the app. */
export interface SecretsControllerHooks {
  /** How long a copied secret stays on the clipboard before it's cleared (unless something else was copied since). */
  readonly clipboardClearMs: () => number;
  /** The user did something in a Secrets tab, or a secret was filled or copied: the idle lock starts again. */
  readonly onActivity: () => void;
  /** Security → When to fill: whether a page's login is filled as soon as it's ready. */
  readonly fillOnLoad: () => boolean;
}

/**
 * Owns secrets' cross-process wiring — one instance shared by every window's
 * `TabManager`, as `BookmarksController` is. It does three things:
 *
 * - **Serves** the secrets to every open Secrets tab, pushed whenever one is
 *   saved, changed or deleted.
 * - **Obeys** edits, deletes and copies from the Secrets page — only from a
 *   Secrets tab's own view, and only in edit mode for a change.
 * - **Fills** a web page's boxes with the secrets kept for its site, sent
 *   only to that page and only for its own origin.
 */
export class SecretsController {
  private clipboardTimer: NodeJS.Timeout | null = null;
  /** The secret last put on the clipboard, until its timer takes it off. */
  private copiedSecret: string | null = null;

  /**
   * @param registry The shared tabs/views, used to tell which `webContents` are Secrets tabs and web pages.
   * @param store Where secrets are kept.
   */
  public constructor(
    private readonly registry: SharedTabRegistry,
    private readonly store: SecretStore,
    private readonly passwords: PasswordService,
    private readonly hooks: SecretsControllerHooks,
  ) {
    // Locked, unlocked, or the password changed or erased: every Secrets tab shows it at once.
    passwords.onStateChanged(() => this.pushToAll());
    ipcMain.handle(IpcChannel.SecretsPageUnlock, async (event, raw: unknown): Promise<PasswordResult> => {
      const parsed = unlockRequestSchema.safeParse(raw);
      if (!parsed.success || !this.secretsTabIdOf(event.sender)) {
        return { ok: false, message: 'That password is not right' };
      }
      const result = await this.passwords.unlock(parsed.data.password);
      if (result.ok) {
        this.hooks.onActivity();
      }
      return result;
    });
    ipcMain.on(IpcChannel.SecretsPageActivity, (event) => {
      if (this.secretsTabIdOf(event.sender) && !this.store.isLocked()) {
        this.hooks.onActivity();
      }
    });
    ipcMain.handle(IpcChannel.SecretsPageUpdate, (event, rawRequest: unknown): SecretUpdateResult => {
      const parsed = secretUpdateRequestSchema.safeParse(rawRequest);
      if (!parsed.success || !this.editingTabIdOf(event.sender)) {
        return { ok: false, field: 'name', message: 'That change could not be made' };
      }
      const { id, name, source, secret } = parsed.data;
      const result = this.store.update(id, name, source, secret);
      if (result.ok) {
        this.pushToAll();
      }
      return result;
    });
    ipcMain.handle(IpcChannel.SecretsPageAdd, (event, rawRequest: unknown): SecretUpdateResult => {
      const parsed = secretAddRequestSchema.safeParse(rawRequest);
      if (!parsed.success || !this.editingTabIdOf(event.sender)) {
        return { ok: false, field: 'name', message: 'That secret could not be added' };
      }
      const { name, source, element, secret } = parsed.data;
      const result = this.store.add(name, source, element, secret);
      if (result.ok) {
        this.pushToAll();
      }
      return result;
    });
    // Not deleted here: the window showing the tab asks for "DELETE" to be typed first, and its chrome then calls `remove`.
    ipcMain.on(IpcChannel.SecretsPageDelete, (event, rawRequest: unknown) => {
      const parsed = secretIdRequestSchema.safeParse(rawRequest);
      const tabId = parsed.success ? this.editingTabIdOf(event.sender) : null;
      const secret = parsed.success && tabId ? this.store.find(parsed.data.id) : undefined;
      if (tabId && secret) {
        this.registry.mountOwners.get(tabId)?.requestSecretDelete(tabId, secret.id, secret.name);
      }
    });
    // Copies what main has stored for this id, never text the page sends — as the Bookmarks page's copy does.
    ipcMain.on(IpcChannel.SecretsPageCopy, (event, rawRequest: unknown) => {
      const parsed = secretIdRequestSchema.safeParse(rawRequest);
      const secret = parsed.success && this.secretsTabIdOf(event.sender) ? this.store.find(parsed.data.id) : undefined;
      if (secret) {
        this.copyForAWhile(secret.secret);
      }
    });
    // A page names the secret it filled and the box's kind. Kept only for a secret saved for that very page, filling on,
    // in a tab whose autofill is on: a page can't teach another page's secret anything.
    ipcMain.on(IpcChannel.TabSecretsFilled, (event, rawRequest: unknown) => {
      const parsed = secretFilledReportSchema.safeParse(rawRequest);
      const tabId = parsed.success ? this.browserTabIdOf(event.sender) : null;
      const state = tabId ? this.registry.states.get(tabId) : undefined;
      const page = secretSourceOf(event.sender.getURL());
      const secret = parsed.success ? this.store.find(parsed.data.id) : undefined;
      if (
        parsed.success &&
        state?.kind === 'browser' &&
        state.autofill &&
        page &&
        secret?.fill &&
        isSamePage(secret.source, page) &&
        this.store.learnBox(secret.id, parsed.data.box)
      ) {
        this.pushToAll();
      }
    });
    // A switch beside each element, in view mode as well as edit: it changes no field, only whether the page is filled.
    ipcMain.on(IpcChannel.SecretsPageSetFill, (event, rawRequest: unknown) => {
      const parsed = secretSetFillRequestSchema.safeParse(rawRequest);
      if (parsed.success && this.secretsTabIdOf(event.sender) && this.store.setFill(parsed.data.id, parsed.data.fill)) {
        this.pushToAll();
      }
    });
  }

  /**
   * Deletes a secret once its popup was confirmed — only for a Secrets tab
   * still in edit mode, as the page's own delete was.
   * @param tabId The Secrets tab the delete was asked from.
   * @param secretId The secret.
   */
  public remove(tabId: string, secretId: string): void {
    const state = this.registry.states.get(tabId);
    if (state?.kind === 'secrets' && state.mode === 'edit' && this.store.remove(secretId)) {
      this.pushToAll();
    }
  }

  /** Sends the current list to one Secrets tab — call once its page has loaded, since a fresh page has never been sent anything. */
  public pushTo(tabId: string): void {
    const view = this.registry.views.get(tabId);
    if (view && !view.webContents.isDestroyed() && this.registry.states.get(tabId)?.kind === 'secrets') {
      // The lock state first, so a locked page never shows a list for a moment (it's empty while locked anyway).
      view.webContents.send(IpcChannel.SecretsPageLockState, this.store.isLocked());
      view.webContents.send(IpcChannel.SecretsPageList, this.store.list());
    }
  }

  /** Re-sends the list to every open Secrets tab — call whenever a secret changes. */
  public pushToAll(): void {
    for (const [tabId, state] of this.registry.states) {
      if (state.kind === 'secrets') {
        this.pushTo(tabId);
      }
    }
  }

  /**
   * Sends a web page the secrets saved for it, ready to fill — call once its
   * document is ready. Only a browser tab's own page, only an `https:` one
   * (or this computer's own), and only the secrets saved for that very page.
   * Nothing is filled until a box of theirs is clicked or tabbed into
   * (`tabSecrets.ts`).
   * @param contents The page's `webContents`.
   */
  public fill(contents: WebContents): void {
    if (contents.isDestroyed() || !this.isBrowserTab(contents)) {
      return;
    }
    const source = secretSourceOf(contents.getURL());
    const origin = source ? secretOriginOf(source) : null;
    if (!source || !origin || !isFillableOrigin(origin)) {
      return;
    }
    const secrets = this.store.forPage(source);
    if (secrets.length > 0) {
      const payload: SecretFillPayload = {
        origin,
        path: secretPathOf(new URL(source).pathname),
        fills: secrets.map(({ id, element, secret, box }) => ({ id, element, value: secret, box })),
        onLoad: this.hooks.fillOnLoad(),
      };
      contents.send(IpcChannel.TabSecretsFill, payload);
      this.hooks.onActivity();
    }
  }

  /** Puts a secret on the clipboard, and takes it off again after a while if nothing else was copied since. */
  private copyForAWhile(text: string): void {
    // Kept out of Windows' clipboard history and cloud clipboard (SEC-013); the timer below still takes it off.
    void writePrivateText(text, {
      platform: process.platform,
      runPowerShell: runSystemPowerShell,
      writeText: (plain) => clipboard.writeText(plain),
    });
    this.copiedSecret = text;
    this.hooks.onActivity();
    if (this.clipboardTimer) {
      clearTimeout(this.clipboardTimer);
    }
    this.clipboardTimer = setTimeout(() => {
      this.clipboardTimer = null;
      this.copiedSecret = null;
      void Promise.resolve(clipboard.readText()).then((current) => {
        if (current === text) {
          clipboard.clear();
        }
      });
    }, this.hooks.clipboardClearMs());
  }

  /**
   * Takes a copied secret off the clipboard at once, if nothing else was copied since — call as the app quits, which
   * would otherwise leave it there for good, its timer gone with the app.
   */
  public async clearCopiedSecret(): Promise<void> {
    if (this.clipboardTimer) {
      clearTimeout(this.clipboardTimer);
      this.clipboardTimer = null;
    }
    const secret = this.copiedSecret;
    this.copiedSecret = null;
    if (secret !== null && (await clipboard.readText()) === secret) {
      clipboard.clear();
    }
  }

  /** Whether a copied secret is still waiting for its timer (`clearCopiedSecret`). */
  public get hasCopiedSecret(): boolean {
    return this.copiedSecret !== null;
  }

  /** The tab a `webContents` is the page of, if any. */
  private tabIdOf(sender: WebContents): string | null {
    for (const [tabId, view] of this.registry.views) {
      if (view.webContents === sender) {
        return tabId;
      }
    }
    return null;
  }

  /** Whether a `webContents` is a browser tab's own page. */
  private isBrowserTab(sender: WebContents): boolean {
    return this.browserTabIdOf(sender) !== null;
  }

  /** As `tabIdOf`, but only for a browser tab: no app page (a note, the History table) offers or is filled. */
  private browserTabIdOf(sender: WebContents): string | null {
    const tabId = this.tabIdOf(sender);
    return tabId && this.registry.states.get(tabId)?.kind === 'browser' ? tabId : null;
  }

  /** As `tabIdOf`, but only for a Secrets tab's page. */
  private secretsTabIdOf(sender: WebContents): string | null {
    const tabId = this.tabIdOf(sender);
    return tabId && this.registry.states.get(tabId)?.kind === 'secrets' ? tabId : null;
  }

  /** As `secretsTabIdOf`, but only for a tab in edit mode: a viewed table offers no way to change anything. */
  private editingTabIdOf(sender: WebContents): string | null {
    const tabId = this.secretsTabIdOf(sender);
    const state = tabId ? this.registry.states.get(tabId) : undefined;
    return state?.kind === 'secrets' && state.mode === 'edit' ? tabId : null;
  }
}
