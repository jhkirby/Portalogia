// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MarkdownRunResult } from '../../src/shared/ipc-contract';
import { test, expect, openNote } from './fixtures';

// JavaScript code blocks run in an Electron utility process, not through `ELECTRON_RUN_AS_NODE`, which the packaged
// app's `RunAsNode` fuse turns off (SEC-006): as a script, as a module, in the note's folder, with their exit codes.

const NOTE = `# Code

\`\`\`js
const { writeFileSync } = require('node:fs');
console.log('script ran in ' + process.cwd());
console.error('to stderr');
writeFileSync('made-by-block.txt', 'yes');
\`\`\`

\`\`\`js
import { platform } from 'node:os';
console.log('module ran on ' + platform());
\`\`\`

\`\`\`js
process.exit(3);
\`\`\`
`;

test.describe('code blocks', () => {
  test('JavaScript runs as a script and as a module, in the note’s folder, with its exit code', async ({ electronApp, window }) => {
    const folder = realpathSync(mkdtempSync(join(tmpdir(), 'portalogia-e2e-code-')));
    try {
      const notePath = join(folder, 'code.md');
      writeFileSync(notePath, NOTE);
      const note = await openNote(electronApp, window, notePath);
      await expect(note.getByText('module ran on')).toBeVisible();
      // "Run" is confirmed in a dialog: answered yes, as the user would.
      await electronApp.evaluate(({ dialog }) => {
        dialog.showMessageBox = (async () => ({ response: 0, checkboxChecked: false })) as typeof dialog.showMessageBox;
      });
      const run = (index: number): Promise<MarkdownRunResult> =>
        note.evaluate((block) => (window as unknown as { portalogiaMarkdown: { runCode(i: number): Promise<MarkdownRunResult> } }).portalogiaMarkdown.runCode(block), index);

      const script = await run(0);
      expect(script).toMatchObject({ ran: true, exitCode: 0, timedOut: false });
      expect(script.stdout.trim().toLowerCase()).toBe(`script ran in ${folder}`.toLowerCase());
      expect(script.stderr.trim()).toBe('to stderr');

      const module = await run(1);
      expect(module).toMatchObject({ ran: true, exitCode: 0 });
      expect(module.stdout.trim()).toBe(`module ran on ${process.platform}`);

      expect(await run(2)).toMatchObject({ ran: true, exitCode: 3 });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
