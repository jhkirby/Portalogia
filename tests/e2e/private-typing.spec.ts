// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { test, expect, openInActiveTab, setTabState } from './fixtures';

// What is typed into a private comment or text box never reaches the page it sits on (SEC-011): the page hears no
// key, no text going in and no paste, from any listener it can add. Typing still works: the comment and the text box
// are saved with what was typed.

/** What the page has heard, from its own listeners. */
const heard = (page: import('@playwright/test').Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { heard: string[] }).heard);

test.describe('private typing', () => {
  test('a comment and a text box take typing that the page never hears', async ({ electronApp, window, server }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/eavesdrop?private-typing'));
    // What the editors save, as main receives it (an extra listener; the app's own still runs).
    await electronApp.evaluate(({ ipcMain }) => {
      const saved: unknown[] = [];
      (globalThis as unknown as { savedNotes: unknown[] }).savedNotes = saved;
      ipcMain.on('comment-tool:op', (_event, op) => saved.push({ tool: 'comment', ...op }));
      ipcMain.on('text-tool:op', (_event, op) => saved.push({ tool: 'text', ...op }));
    });
    const saved = (): Promise<{ tool: string; kind: string; text?: string }[]> =>
      electronApp.evaluate(() => (globalThis as unknown as { savedNotes: { tool: string; kind: string; text?: string }[] }).savedNotes);

    // The annotation tools work on a tab being edited.
    await setTabState(electronApp, window, 'editing');

    // A comment: dropped with a click, typed into, saved with Enter.
    await window.evaluate(() => window.portalogia.setCommentTool(true));
    await page.mouse.click(300, 200);
    await page.keyboard.type('my secret comment');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    await expect.poll(saved).toContainEqual(expect.objectContaining({ tool: 'comment', kind: 'add', text: 'my secret commen' }));
    await window.evaluate(() => window.portalogia.setCommentTool(false));

    // A text box: dropped with a click, typed into, pasted into, saved when focus leaves it.
    await electronApp.evaluate(({ clipboard }) => clipboard.writeText(' pasted'));
    await window.evaluate(() => window.portalogia.setTextTool(true));
    await page.mouse.click(300, 400);
    await page.keyboard.type('boxed words');
    await page.keyboard.press('Control+V');
    await page.evaluate(() => document.getElementById('other')?.focus());
    await expect.poll(saved).toContainEqual(expect.objectContaining({ tool: 'text', kind: 'add', text: 'boxed words pasted' }));
    await window.evaluate(() => window.portalogia.setTextTool(false));

    expect(await heard(page)).toEqual([]);

    // The page's listeners do work: its own text box is heard.
    await page.keyboard.type('x');
    await expect.poll(() => heard(page)).toContain('window:keydown:x');
  });
});
