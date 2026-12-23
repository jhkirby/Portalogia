// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { spawn } from 'node:child_process';
import { system32Path } from './systemPaths';

/** How long the helper may take before the copy is given up on. */
const HELPER_TIMEOUT_MS = 5_000;

/**
 * Puts the text on the clipboard with Windows' three "keep this private" formats beside it, each a 4-byte zero:
 * clipboard history (Win+V) and the cloud clipboard leave it out, and clipboard monitors are asked to ignore it.
 * Electron can only write formats one call at a time, each emptying the clipboard first, so they're written together
 * from Windows' own clipboard object instead. The text comes in on standard input, base64 of UTF-8 — never on the
 * command line, where other programs could read it, and never in the console's code page, which would mangle accents.
 */
const HELPER_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()))
$data = New-Object System.Windows.Forms.DataObject
$data.SetData([System.Windows.Forms.DataFormats]::UnicodeText, $text)
foreach ($name in 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard', 'ExcludeClipboardContentFromMonitorProcessing') {
  $data.SetData($name, (New-Object System.IO.MemoryStream (, [byte[]](0, 0, 0, 0))))
}
[System.Windows.Forms.Clipboard]::SetDataObject($data, $true, 10, 50)
`;

/** What the helper needs from the system, injectable for tests. */
export interface PrivateClipboardDeps {
  readonly platform: NodeJS.Platform;
  /** Runs PowerShell with these arguments, writes `input` to it, and resolves with whether it exited cleanly. */
  readonly runPowerShell: (args: readonly string[], input: string) => Promise<boolean>;
  /** The ordinary copy, for anywhere but Windows (or if the helper fails). */
  readonly writeText: (text: string) => void;
}

/**
 * Copies a secret so it stays out of Windows' clipboard history and cloud clipboard (SEC-013). Elsewhere, or if the
 * helper can't run, it's copied the ordinary way — a copy that fails outright would leave the user stuck.
 * @param text The secret.
 * @param deps How it's written.
 * @returns Whether it went in privately.
 */
export async function writePrivateText(text: string, deps: PrivateClipboardDeps): Promise<boolean> {
  if (deps.platform === 'win32') {
    const args = [
      '-NoProfile',
      '-NonInteractive',
      '-STA',
      '-ExecutionPolicy',
      'Bypass',
      '-EncodedCommand',
      Buffer.from(HELPER_SCRIPT, 'utf16le').toString('base64'),
    ];
    if (await deps.runPowerShell(args, Buffer.from(text, 'utf-8').toString('base64'))) {
      return true;
    }
    console.warn('[privateClipboard] the private copy failed; copied the ordinary way');
  }
  deps.writeText(text);
  return false;
}

/**
 * Runs Windows PowerShell from System32 (never a `powershell.exe` found on the search path), with no window.
 * @param args Its arguments.
 * @param input What to write to its standard input.
 */
export function runSystemPowerShell(args: readonly string[], input: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(system32Path(['WindowsPowerShell', 'v1.0', 'powershell.exe']), [...args], {
      windowsHide: true,
      stdio: ['pipe', 'ignore', 'ignore'],
    });
    const timer = setTimeout(() => {
      child.kill();
      resolve(false);
    }, HELPER_TIMEOUT_MS);
    child.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
    child.stdin.end(input);
  });
}
