// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { MarkdownRunResult } from '@shared/ipc-contract';
import { findProgram } from '../platform/findProgram';
import { system32Path } from '../platform/systemPaths';

/** How long a block may run before it is stopped. */
const RUN_TIMEOUT_MS = 30_000;

/** The most output of each stream kept; the rest is dropped (and the result says so). */
const MAX_OUTPUT_CHARS = 200_000;

/** One way of starting a language's program on a script file; the first that exists on this machine is used. */
interface Launcher {
  readonly command: string;
  readonly args: (file: string) => readonly string[];
  /** Extra environment for the process, over this app's own. */
  readonly env?: Readonly<Record<string, string>>;
  /** Run in an Electron utility process (`utilityProcess.fork`) rather than as a program: `command` is ignored. */
  readonly utility?: boolean;
}

/** After a utility process exits, how long its last output may still take to arrive. */
const OUTPUT_GRACE_MS = 1_000;

/**
 * What a utility process runs: the block's script in a worker thread. A utility process stays alive after its script
 * is done (its link to the app keeps it), but a worker ends when it has nothing left to do, so the process exits with
 * the worker, with the script's exit code, once the worker's output has been passed on.
 */
const utilityHost = (script: string): string => `'use strict';
const { Worker } = require('node:worker_threads');
let failed = false;
let exitCode = 0;
let open = 3;
const done = () => {
  if (--open === 0) {
    process.stdout.write('', () => process.stderr.write('', () => process.exit(failed && exitCode === 0 ? 1 : exitCode)));
  }
};
const worker = new Worker(${JSON.stringify(script)}, { stdout: true, stderr: true });
worker.stdout.on('data', (chunk) => process.stdout.write(chunk));
worker.stderr.on('data', (chunk) => process.stderr.write(chunk));
worker.stdout.on('end', done);
worker.stderr.on('end', done);
worker.on('error', (error) => {
  failed = true;
  process.stderr.write((error && error.stack ? error.stack : String(error)) + '\\n');
});
worker.on('exit', (code) => {
  exitCode = code;
  done();
});
`;

/** Resolves when a stream ends, or right away if there is none. */
const ended = (stream: NodeJS.ReadableStream | null): Promise<void> =>
  new Promise((resolveEnd) => (stream ? stream.once('end', () => resolveEnd()) : resolveEnd()));

/** A started run, whatever started it: a program, or a utility process. */
interface RunningProcess {
  readonly pid: number | undefined;
  readonly stdout: NodeJS.ReadableStream | null;
  readonly stderr: NodeJS.ReadableStream | null;
  /** Called once with the exit code when it ends. */
  onExit(listener: (exitCode: number | null) => void): void;
}

/** A language a code block can be run in. */
interface Language {
  /** The names a fence may use for it (`python`, `py`, …), lower-case. */
  readonly names: readonly string[];
  /** What to call the script file's extension; may depend on the code (JavaScript modules vs scripts). */
  readonly extension: (code: string) => string;
  readonly launchers: readonly Launcher[];
  /** The script's text as written to disk — PowerShell 5.1 needs a byte-order mark to read UTF-8. */
  readonly prepare?: (code: string) => string;
}

const IS_WINDOWS = process.platform === 'win32';

/** Git for Windows' own bash, preferred over the `bash` on the path, which on Windows is often WSL (it can't see Windows paths). */
const GIT_BASH = 'C:\\Program Files\\Git\\bin\\bash.exe';

const shellLaunchers = (name: 'bash' | 'sh'): readonly Launcher[] =>
  IS_WINDOWS
    ? [
        ...(existsSync(GIT_BASH) ? [{ command: GIT_BASH, args: (file: string) => [file] }] : []),
        { command: name, args: (file) => [file] },
      ]
    : [{ command: name, args: (file) => [file] }];

/** The languages that can be run. Interpreters are the ones already on the machine; nothing is downloaded or installed. */
const LANGUAGES: readonly Language[] = [
  {
    names: ['js', 'javascript', 'node', 'mjs', 'cjs'],
    // `import`/`export` need a module; everything else runs as a CommonJS script, so `require` works.
    extension: (code) => (/^\s*(?:import\s|export\s)/m.test(code) ? '.mjs' : '.cjs'),
    // In the app, an Electron utility process: Node, without Node being installed, and without the `RunAsNode` fuse,
    // which the packaged app turns off (SEC-006). Outside Electron (the unit tests), the Node running them.
    launchers: process.versions['electron']
      ? [{ command: 'node (built in)', args: () => [], utility: true }]
      : [{ command: process.execPath, args: (file) => [file] }],
  },
  {
    names: ['python', 'py', 'python3'],
    extension: () => '.py',
    launchers: IS_WINDOWS
      ? [
          { command: 'python', args: (file) => ['-u', file] },
          { command: 'py', args: (file) => ['-3', '-u', file] },
        ]
      : [
          { command: 'python3', args: (file) => ['-u', file] },
          { command: 'python', args: (file) => ['-u', file] },
        ],
  },
  { names: ['bash', 'shell', 'zsh'], extension: () => '.sh', launchers: shellLaunchers('bash') },
  { names: ['sh'], extension: () => '.sh', launchers: shellLaunchers('sh') },
  {
    names: ['powershell', 'pwsh', 'ps1'],
    extension: () => '.ps1',
    launchers: [
      ...(IS_WINDOWS
        ? [
            {
              command: system32Path(['WindowsPowerShell', 'v1.0', 'powershell.exe']),
              args: (file: string) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file],
            },
          ]
        : []),
      { command: 'pwsh', args: (file) => ['-NoProfile', '-NonInteractive', '-File', file] },
    ],
    prepare: (code) => `\ufeff${code}`,
  },
  {
    names: ['cmd', 'bat', 'batch'],
    extension: () => '.bat',
    launchers: IS_WINDOWS ? [{ command: system32Path(['cmd.exe']), args: (file) => ['/d', '/c', file] }] : [],
  },
  { names: ['ruby', 'rb'], extension: () => '.rb', launchers: [{ command: 'ruby', args: (file) => [file] }] },
  { names: ['perl', 'pl'], extension: () => '.pl', launchers: [{ command: 'perl', args: (file) => [file] }] },
  { names: ['php'], extension: () => '.php', launchers: [{ command: 'php', args: (file) => [file] }] },
  { names: ['lua'], extension: () => '.lua', launchers: [{ command: 'lua', args: (file) => [file] }] },
  { names: ['go', 'golang'], extension: () => '.go', launchers: [{ command: 'go', args: (file) => ['run', file] }] },
];

/** @returns Every name a fence may use for a runnable language — what `RUNNABLE_LANGUAGE_NAMES` (shared with the page) must list. */
export function allRunnableNames(): string[] {
  return LANGUAGES.flatMap((language) => [...language.names]);
}

/** @returns The names code blocks can be run under, for telling a person what is supported. */
export function runnableLanguageNames(): string[] {
  return LANGUAGES.map((language) => language.names[0] as string);
}

/** @returns Whether a fence's language word names one that can be run. */
export function isRunnableLanguage(name: string): boolean {
  return findLanguage(name) !== undefined;
}

function findLanguage(name: string): Language | undefined {
  const wanted = name.trim().toLowerCase();
  return LANGUAGES.find((language) => language.names.includes(wanted));
}

/** The result for a run that never started. */
function notRun(error: string): MarkdownRunResult {
  return { ran: false, error, stdout: '', stderr: '', exitCode: null, timedOut: false, truncated: false, durationMs: 0 };
}

/** Stops a process and everything it started — a script's own children would otherwise outlive a timeout. */
function killTree(pid: number | undefined): void {
  if (pid === undefined) {
    return;
  }
  if (IS_WINDOWS) {
    // By full path: a bare `taskkill` would be searched for in the working directory first (`system32Path`).
    spawn(system32Path(['taskkill.exe']), ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on(
      'error',
      () => undefined,
    );
  } else {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
}

/**
 * Starts a launcher on a script file.
 * @returns The running process; `'missing'` if its program isn't installed; or the message of a start that failed.
 */
async function start(launcher: Launcher, file: string, cwd: string): Promise<RunningProcess | 'missing' | string> {
  const env = { ...process.env, ...launcher.env };
  if (launcher.utility) {
    // Loaded only here: outside Electron there's no such module to load.
    const { utilityProcess } = await import('electron');
    const host = join(dirname(file), 'host.cjs');
    await writeFile(host, utilityHost(file), 'utf-8');
    const child = utilityProcess.fork(host, [], {
      cwd,
      // Plain output, as from a program: a worker's console otherwise colours what it prints.
      env: { ...env, FORCE_COLOR: '0' },
      stdio: 'pipe',
      serviceName: 'Portalogia code block',
    });
    const outputEnded = Promise.all([ended(child.stdout), ended(child.stderr)]);
    return {
      get pid() {
        return child.pid;
      },
      stdout: child.stdout,
      stderr: child.stderr,
      // The exit can be reported before the last output arrives: wait for both streams to end, but not for ever
      // (the first utility process of a session has been seen never to end its streams).
      onExit: (listener) =>
        child.once('exit', (code) => {
          const grace = new Promise<void>((resolveGrace) => setTimeout(resolveGrace, OUTPUT_GRACE_MS));
          void Promise.race([outputEnded, grace]).then(() => listener(code));
        }),
    };
  }
  // By full path: a bare name is looked for in the note's folder first, where a same-named program could be waiting.
  const program = findProgram(launcher.command);
  if (program === null) {
    return 'missing';
  }
  const child = spawn(program, [...launcher.args(file)], {
    cwd,
    env,
    windowsHide: true,
    // Nothing is typed to a block: a script that reads input gets the end of it at once instead of hanging.
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((resolveStart) => {
    child.once('spawn', () =>
      resolveStart({
        pid: child.pid,
        stdout: child.stdout,
        stderr: child.stderr,
        // `close`, not `exit`: it waits for the output streams to finish too.
        onExit: (listener) => child.once('close', (code) => listener(code)),
      }),
    );
    child.once('error', (error: NodeJS.ErrnoException) => {
      resolveStart(error.code === 'ENOENT' ? 'missing' : `Could not start ${launcher.command}: ${error.message}`);
    });
  });
}

/**
 * Starts one launcher on a script and collects what it prints.
 * @returns The result, or `'missing'` if the program isn't installed (so the next launcher can be tried).
 */
async function runLauncher(
  launcher: Launcher,
  file: string,
  cwd: string,
  timeoutMs: number,
): Promise<MarkdownRunResult | 'missing'> {
  const startedAt = Date.now();
  const child = await start(launcher, file, cwd);
  if (child === 'missing') {
    return 'missing';
  }
  if (typeof child === 'string') {
    return notRun(child);
  }
  return new Promise((resolveRun) => {
    let stdout = '';
    let stderr = '';
    let truncated = false;
    let timedOut = false;
    const take = (current: string, chunk: Buffer): string => {
      const room = MAX_OUTPUT_CHARS - current.length;
      if (room <= 0) {
        truncated = true;
        return current;
      }
      const text = chunk.toString('utf-8');
      if (text.length > room) {
        truncated = true;
        return current + text.slice(0, room);
      }
      return current + text;
    };
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout = take(stdout, chunk);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = take(stderr, chunk);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, timeoutMs);
    child.onExit((exitCode) => {
      clearTimeout(timer);
      resolveRun({ ran: true, error: null, stdout, stderr, exitCode, timedOut, truncated, durationMs: Date.now() - startedAt });
    });
  });
}

/**
 * Runs a code block in its language's interpreter on this machine, with the
 * note's folder as the working directory, and returns what it printed. Stops
 * it after `RUN_TIMEOUT_MS` and keeps at most `MAX_OUTPUT_CHARS` of each stream.
 * The code runs with the user's own permissions — callers get consent first.
 * @param languageName The word after the block's opening fence.
 * @param code The block's source.
 * @param cwd The folder to run in.
 * @param timeoutMs Override of the time limit, for tests.
 */
export async function runCodeBlock(
  languageName: string,
  code: string,
  cwd: string,
  timeoutMs: number = RUN_TIMEOUT_MS,
): Promise<MarkdownRunResult> {
  const language = findLanguage(languageName);
  if (!language) {
    const shown = languageName.trim() === '' ? 'This block has no language, so it' : `"${languageName}" code`;
    return notRun(`${shown} can't be run. Runnable languages: ${runnableLanguageNames().join(', ')}.`);
  }
  if (language.launchers.length === 0) {
    return notRun(`${language.names[0]} code can't be run on this system.`);
  }
  const directory = join(tmpdir(), `portalogia-run-${randomUUID()}`);
  try {
    // Owner-only, so on a shared POSIX /tmp no other user can read or swap the script before it runs.
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const file = join(directory, `snippet${language.extension(code)}`);
    await writeFile(file, language.prepare ? language.prepare(code) : code, 'utf-8');
    for (const launcher of language.launchers) {
      const result = await runLauncher(launcher, file, cwd, timeoutMs);
      if (result !== 'missing') {
        return result;
      }
    }
    return notRun(`${language.names[0]} isn't installed (looked for ${language.launchers.map((l) => l.command).join(', ')}).`);
  } catch (error) {
    return notRun(error instanceof Error ? error.message : String(error));
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
}
