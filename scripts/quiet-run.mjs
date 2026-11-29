#!/usr/bin/env node
/**
 * Runs a command and fails it when its output holds a `WARN: ` or `ERROR: ` line, even when the
 * command itself passes.
 *
 * With one browser, Karma prints each `console.warn` and `console.error` a spec lets through as a
 * line of its own, `WARN: '…'` or `ERROR: '…'` (`<browser> WARN: '…'` with more than one), and still
 * exits 0 when every case passed, so a run could print a warning no spec expected and stay green.
 * npm's test:dates runs the zone-sensitive specs through this, and CI runs that under New York and
 * under Tokyo: a spec that warns on purpose expects its line through `quietConsole`
 * (src/app/core/services/testing/console-quiet.ts), and a line left over fails the run.
 *
 * The command is spawned as emulator-ticker.mjs's run() spawns its own: no shell, so each argument
 * reaches it as given and an `--include` glob stays literal, and SIGINT and SIGTERM are passed on to
 * it while it runs. Its stdout and stderr are piped apart, each echoed unchanged to ours, in its own
 * order, as it arrives, and each is read line by line on its own. Node offers no portable way to
 * hand the command one pipe for both without a shell, so the two reach ours in the order they
 * arrive here: lines the command writes to both at nearly the same time can come out grouped by
 * stream where a bare run would interleave them. The command sees pipes, not a terminal, so a tool
 * that looks for one prints as it would to a file: Angular's build spinner, drawn in place on a
 * terminal, comes out as plain `Building...` lines. Karma's reporter prints the same either way and
 * writes its lines, each browser's console line among them, to stdout, so they keep their order and
 * read as in a bare run. A line that arrives in two chunks is read once, whole, so a chunk boundary
 * neither hides a line nor makes one up. A line is read with its ANSI sequences taken out, and a
 * carriage return ends a line as a newline does, so nothing hides behind the progress line Karma
 * rewrites in place.
 *
 * A line's own level decides: the first `LOG: `, `INFO: `, `DEBUG: `, `WARN: ` or `ERROR: ` it
 * holds at its start or after white space, and the line is noise when that is `WARN: ` or `ERROR: `.
 * So a `LOG: `, `INFO: ` or `DEBUG: ` line passes, an `ERROR: ` its text quotes included. Karma's
 * own log lines put a bracket between the level and its colon, so `WARN [web-server]: 404` for the
 * three fonts Karma does not serve (docs/testing.md, ADR 0187) passes too.
 *
 * The verdict waits until the command's output streams close, not only until the command exits, so
 * a line written by a process it started that outlives it is read too, but for no more than
 * CLOSE_GRACE_MS after the exit: a stream still open then is closed, and a line written to it later
 * is not read. Once the command has exited, SIGINT and SIGTERM end the wrapper. The exit code is the
 * command's own when it fails, and 1, said, when a signal ended it; 1 when it passed but printed
 * noise, each noise line listed once, in the order first seen, after the command's output; 0
 * otherwise. A command that cannot be started is said and exits 127.
 *
 * Usage: node scripts/quiet-run.mjs <command> [args...]. `--self-test`, as the first argument, runs
 * the readers over canned output, and the run and this command line over small node children,
 * spawned from process.execPath with `-e`, never through a shell, leaving nothing behind; npm's
 * test:dates chains it first. As with the other scripts there is no .spec.ts: the self-test is the spec.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Writable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath, pathToFileURL } from 'node:url';

const USAGE = 'usage: node scripts/quiet-run.mjs <command> [args...], or --self-test';

/** What a run that printed noise says under its list. */
const ADVICE =
  'Each is a console.warn or console.error call a spec let reach the browser console; Karma does not say which spec, ' +
  'so find it by the text. In that spec, hold the line with quietConsole and read it with consoleLines, ' +
  'with expectEveryHeldLineRead in afterEach (src/app/core/services/testing/console-quiet.ts), or take its cause away.';

/**
 * An ANSI escape: a control sequence (`ESC [`, as in Karma's cursor-up and erase-line), an operating
 * system command, a character-set choice or a two-character escape.
 */
const ANSI = /\x1B(?:\[[0-?]*[ -\/]*[@-~]|\][^\x07\x1B]*(?:\x07|\x1B\\)|[()*+][ -~]|[@-Z\\-_])/g;

/** A level word Karma prints before a browser's console line, at a line's start or after white space. */
const LEVEL = /(?:^|\s)(LOG|INFO|DEBUG|WARN|ERROR): /;

/** The levels that make a line noise. */
const NOISE_LEVELS = new Set(['WARN', 'ERROR']);

/**
 * How long, once the command has exited, the verdict waits for its output streams to close. A process
 * the command started may hold them open for as long as it lives, and the wrapper ends with the
 * command, not with that process.
 */
export const CLOSE_GRACE_MS = 2000;

/** A line's end: a newline, a carriage return or the two together. */
const LINE_END = /\r\n|\r|\n/;

/** `text` with its ANSI escapes taken out. */
export function stripAnsi(text) {
  return text.replace(ANSI, '');
}

/**
 * Whether a line, its ANSI escapes taken out, is noise: the first level word it holds decides, so a
 * `LOG: ` line that quotes an `ERROR: ` passes and an `ERROR: ` line that quotes a `LOG: ` does not.
 */
export function isNoise(line) {
  const level = LEVEL.exec(stripAnsi(line));
  return level !== null && NOISE_LEVELS.has(level[1]);
}

/**
 * The noise among `lines`, once each, in the order first seen. A line is read with its escapes taken
 * out and listed with its outer white space taken out too, so Karma's `WARN: ` for a `console.warn()`
 * with no arguments is read before its last space goes.
 */
export function noiseLines(lines) {
  const found = new Set();
  for (const line of lines) {
    const bare = stripAnsi(line);
    if (isNoise(bare)) found.add(bare.trim());
  }
  return [...found];
}

/**
 * Reads one stream's chunks as lines. `push(chunk)` returns the lines the chunk completed and keeps
 * the rest for the next; `end()` returns what is left. A carriage return at a chunk's end is kept
 * too, since the next chunk may start with its newline, and UTF-8 is decoded across chunks.
 */
export function createLineReader() {
  const decoder = new StringDecoder('utf8');
  let pending = '';
  const take = final => {
    const held = !final && pending.endsWith('\r') ? '\r' : '';
    const parts = pending.slice(0, pending.length - held.length).split(LINE_END);
    if (final) {
      pending = '';
      if (parts.at(-1) === '') parts.pop();
      return parts;
    }
    pending = parts.pop() + held;
    return parts;
  };
  return {
    push: chunk => {
      pending += decoder.write(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      return take(false);
    },
    end: () => {
      pending += decoder.end();
      return take(true);
    },
  };
}

/** `count` noise line(s), in words. */
function noiseCount(count) {
  return `${count} WARN: or ERROR: line${count === 1 ? '' : 's'}`;
}

/**
 * How a run of `command` ends, from its exit `code` or the `signal` that ended it, the `error` that
 * kept it from starting, and the `noise` it printed: the exit code and the text said after the
 * command's output.
 */
export function verdict({ command, code = null, signal = null, error = null, noise = [] }) {
  const listed = noise.map(line => `  ${line}`);
  const also = noise.length > 0 ? [`It also printed ${noiseCount(noise.length)}:`, ...listed] : [];
  if (error !== null) return { code: 127, text: `quiet-run: could not start ${command}: ${error}` };
  if (signal !== null) return { code: 1, text: [`quiet-run: ${command} ended on ${signal}.`, ...also].join('\n') };
  if (code !== 0) return { code: code ?? 1, text: [`quiet-run: ${command} exited ${code}.`, ...also].join('\n') };
  if (noise.length > 0) {
    return { code: 1, text: [`quiet-run: ${command} passed but printed ${noiseCount(noise.length)}:`, ...listed, ADVICE].join('\n') };
  }
  return { code: 0, text: `quiet-run: ${command} passed and printed no WARN: or ERROR: line.` };
}

/** Resolves once what `stream` was given before has been handed on. */
function flushed(stream) {
  return new Promise(resolve => stream.write('', resolve));
}

/**
 * Runs the command, its output echoed to `out` and `err` and read for noise; once it has exited and
 * its output streams have closed, or CLOSE_GRACE_MS after it exited with a stream still open, which
 * is then closed and what it held read, writes the verdict, to `out` on a pass and `err` otherwise,
 * and resolves with the exit code and the noise found. SIGINT and SIGTERM are passed on to the
 * command until it exits, and from then on end this process as they would any other.
 */
export function run(argv, { env = process.env, out = process.stdout, err = process.stderr } = {}) {
  if (argv.length === 0) return Promise.reject(new Error(USAGE));
  const [command, ...args] = argv;
  const child = spawn(command, args, { stdio: ['inherit', 'pipe', 'pipe'], env });
  const found = new Set();
  const read = lines => {
    for (const line of noiseLines(lines)) found.add(line);
  };
  const readers = [];
  for (const [stream, sink] of [
    [child.stdout, out],
    [child.stderr, err],
  ]) {
    const reader = { stream, lines: createLineReader(), ended: false };
    readers.push(reader);
    stream.pipe(sink, { end: false });
    stream.on('data', chunk => read(reader.lines.push(chunk)));
    stream.on('end', () => {
      reader.ended = true;
      read(reader.lines.end());
    });
  }
  const forwarded = ['SIGINT', 'SIGTERM'].map(signal => [signal, () => child.kill(signal)]);
  for (const [signal, handler] of forwarded) process.on(signal, handler);
  const unforward = () => {
    for (const [name, handler] of forwarded) process.off(name, handler);
  };
  return new Promise(resolve => {
    let started = false;
    let settled = false;
    let grace;
    const finish = async ({ code = null, signal = null, error = null }) => {
      if (settled) return;
      settled = true;
      clearTimeout(grace);
      unforward();
      const noise = [...found];
      const result = verdict({ command, code, signal, error, noise });
      await flushed(out);
      await flushed(err);
      (result.code === 0 ? out : err).write(`${result.text}\n`);
      resolve({ code: result.code, noise });
    };
    child.on('spawn', () => {
      started = true;
    });
    child.on('error', error => {
      if (!started) finish({ error: error.message });
    });
    child.on('exit', (code, signal) => {
      unforward();
      grace = setTimeout(() => {
        for (const reader of readers.filter(({ ended }) => !ended)) {
          reader.ended = true;
          reader.stream.destroy();
          read(reader.lines.end());
        }
        finish({ code, signal });
      }, CLOSE_GRACE_MS);
    });
    child.on('close', (code, signal) => finish({ code, signal }));
  });
}

/** A writable that keeps what it is given, `onText` told the whole text after each write. */
function collector(onText = () => {}) {
  const chunks = [];
  const sink = new Writable({
    write(chunk, encoding, callback) {
      chunks.push(Buffer.from(chunk));
      onText(Buffer.concat(chunks).toString('utf8'));
      callback();
    },
  });
  sink.text = () => Buffer.concat(chunks).toString('utf8');
  return sink;
}

/**
 * Runs `source` as a node child through run(), never a shell, each stream into a sink of its own.
 * `args` follow a `--`, so node hands an option-like one to the source.
 */
async function runNode(source, { args = [], onOut } = {}) {
  const out = collector(onOut);
  const err = collector();
  const { code, noise } = await run([process.execPath, '-e', source, ...(args.length > 0 ? ['--', ...args] : [])], { out, err });
  return { code, noise, out: out.text(), err: err.text() };
}

/**
 * Runs this script's command line on `args`, never through a shell, and returns its exit status with
 * all it wrote to stdout and stderr, read once the process has ended. A node `-e` child imports the
 * script with the script's own path as its first argument, so the entry guard holds and main() runs on
 * `args` as it does for `node scripts/quiet-run.mjs …`.
 */
function runCommandLine(args) {
  const loader = 'import(require("node:url").pathToFileURL(process.argv[1]).href);';
  const self = fileURLToPath(import.meta.url);
  const { status, stdout, stderr } = spawnSync(process.execPath, ['-e', loader, '--', self, ...args], { encoding: 'utf8', timeout: 10000 });
  return { status, stdout, stderr };
}

/** What run() prints for a command that passed and printed no noise. */
function passed(command) {
  return `quiet-run: ${command} passed and printed no WARN: or ERROR: line.\n`;
}

async function selfTest() {
  const cases = [];
  function check(name, actual, expected) {
    cases.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  }
  const node = process.execPath;

  const warned = await runNode(`console.log("WARN: 'a warning no spec expected'");`);
  check('fails a run that prints a WARN: line', [warned.code, warned.noise], [1, ["WARN: 'a warning no spec expected'"]]);

  const rewritten = await runNode(
    String.raw`process.stdout.write("Chrome: Executed 1 of 2 SUCCESS\n\x1B[1A\x1B[2KERROR: 'boom'\nChrome: Executed 2 of 2 SUCCESS\n");`,
  );
  check('fails an ERROR: line behind an ANSI rewrite', [rewritten.code, rewritten.noise], [1, ["ERROR: 'boom'"]]);

  const returned = await runNode(String.raw`process.stdout.write("- Building...\rWARN: 'late'\n");`);
  check('fails a WARN: line a carriage return wrote over a progress line', [returned.code, returned.noise], [1, ["WARN: 'late'"]]);

  const fonts = await runNode(
    `console.log('23 11 2026 23:52:05.007:WARN [web-server]: 404: /assets/fonts/material-icons.woff2');`,
  );
  check("passes Karma's WARN [web-server]: 404 line", [fonts.code, fonts.noise], [0, []]);

  const logged = await runNode(`console.log("LOG: 'a note'"); console.log("INFO: 'an aside'"); console.log("DEBUG: 'a detail'");`);
  check(
    'passes LOG:, INFO: and DEBUG: lines, and says so on stdout',
    [logged.code, logged.noise, logged.out],
    [0, [], `LOG: 'a note'\nINFO: 'an aside'\nDEBUG: 'a detail'\n${passed(node)}`],
  );

  check(
    "takes a line as noise when its first level word, at its start or after white space, is WARN: or ERROR:",
    noiseLines([
      "WARN: 'a'",
      "  ERROR: 'b'",
      "Chrome Headless 157.0.0.0 (Mac OS 10.15.7) WARN: 'c'",
      "ERROR: 'quotes LOG: d'",
      "PREWARN: 'e'",
      "LOG: 'xERROR: f'",
      "LOG: 'retry after ERROR: timeout'",
      "Chrome Headless 157.0.0.0 (Mac OS 10.15.7) LOG: 'saw WARN: x'",
      "INFO: 'an aside on WARN: y'",
      'WARN [web-server]: 404: /assets/fonts/pt-sans-latin-400-normal.woff2',
    ]),
    ["WARN: 'a'", "ERROR: 'b'", "Chrome Headless 157.0.0.0 (Mac OS 10.15.7) WARN: 'c'", "ERROR: 'quotes LOG: d'"],
  );

  check(
    "fails Karma's bare WARN: line for a console.warn() with no arguments",
    noiseLines(['WARN: ', '\x1B[1A\x1B[2KERROR: ', 'Chrome Headless 157.0.0.0 (Mac OS 10.15.7) WARN: ']),
    ['WARN:', 'ERROR:', 'Chrome Headless 157.0.0.0 (Mac OS 10.15.7) WARN:'],
  );

  const helperFile = 'src/app/core/services/testing/console-quiet.ts';
  const helperSource = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', helperFile), 'utf8');
  const helpers = ['quietConsole', 'consoleLines', 'expectEveryHeldLineRead'];
  check(
    'advises a noisy run with the helper file and each helper a spec needs to expect its line, each exported there',
    [ADVICE.includes(helperFile), ...helpers.map(name => ADVICE.includes(name) && new RegExp(`export function ${name}\\b`).test(helperSource))],
    [true, true, true, true],
  );

  const failing = await runNode(`console.log("WARN: 'x'"); process.exitCode = 3;`);
  check(
    "keeps a failing command's exit code",
    [failing.code, failing.err],
    [3, `quiet-run: ${node} exited 3.\nIt also printed 1 WARN: or ERROR: line:\n  WARN: 'x'\n`],
  );

  const killed = await runNode(`process.kill(process.pid, 'SIGTERM'); setTimeout(() => {}, 1000);`);
  check('fails a command a signal ended, and says which', [killed.code, killed.err], [1, `quiet-run: ${node} ended on SIGTERM.\n`]);

  const missing = join(tmpdir(), `quiet-run-missing-${process.pid}-${Date.now()}`);
  const unstarted = runCommandLine([missing]);
  check(
    'says a command that cannot be started, once, and exits non-zero',
    [unstarted.status, unstarted.stdout, unstarted.stderr, existsSync(missing)],
    [127, '', `quiet-run: could not start ${missing}: spawn ${missing} ENOENT\n`, false],
  );

  const refused = await run([]).then(
    () => 'ran',
    error => error.message,
  );
  check('refuses to run without a command', refused, USAGE);

  check(
    "exits from the command line with run()'s code: 1 on noise, the command's own on failure, 0 when quiet, 2 without a command",
    [
      runCommandLine([node, '-e', `console.log("WARN: 'x'")`]).status,
      runCommandLine([node, '-e', 'process.exitCode = 4']).status,
      runCommandLine([node, '-e', '']).status,
      runCommandLine([]).status,
    ],
    [1, 4, 0, 2],
  );

  const echoed = await runNode(String.raw`process.stdout.write('\x1B[1A\x1B[2Kprogress\r\n'); process.stderr.write("ERROR: 'on stderr'\n");`);
  check(
    'echoes stdout and stderr as given, each to its own, and reads both',
    [echoed.out, echoed.err, echoed.noise],
    [
      '\x1B[1A\x1B[2Kprogress\r\n',
      `ERROR: 'on stderr'\nquiet-run: ${node} passed but printed 1 WARN: or ERROR: line:\n  ERROR: 'on stderr'\n${ADVICE}\n`,
      ["ERROR: 'on stderr'"],
    ],
  );

  const merged = [];
  const slowOut = new Writable({
    write(chunk, encoding, callback) {
      setTimeout(() => {
        merged.push(Buffer.from(chunk));
        callback();
      }, 10);
    },
  });
  const quickErr = new Writable({
    write(chunk, encoding, callback) {
      merged.push(Buffer.from(chunk));
      callback();
    },
  });
  const repeated = await run(
    [node, '-e', `console.log("WARN: 'b'"); console.log('LOG: between'); console.log("ERROR: 'a'"); console.log("WARN: 'b'");`],
    { out: slowOut, err: quickErr },
  );
  check(
    "lists each noise line once, in the order first seen, after the command's output, a stdout that writes slowly included",
    [repeated.code, Buffer.concat(merged).toString('utf8')],
    [
      1,
      "WARN: 'b'\nLOG: between\nERROR: 'a'\nWARN: 'b'\n" +
        `quiet-run: ${node} passed but printed 2 WARN: or ERROR: lines:\n  WARN: 'b'\n  ERROR: 'a'\n${ADVICE}\n`,
    ],
  );

  const order = [];
  const quickOut = new Writable({
    write(chunk, encoding, callback) {
      order.push(Buffer.from(chunk));
      callback();
    },
  });
  const slowErr = new Writable({
    write(chunk, encoding, callback) {
      setTimeout(() => {
        order.push(Buffer.from(chunk));
        callback();
      }, 10);
    },
  });
  const quietPass = await run([node, '-e', `process.stderr.write('on stderr\\n');`], { out: quickOut, err: slowErr });
  check(
    'says a pass after what the command wrote to stderr, a stderr that writes slowly included',
    [quietPass.code, Buffer.concat(order).toString('utf8')],
    [0, `on stderr\n${passed(node)}`],
  );

  check(
    'reads a repeated noise line once, its escapes and outer white space aside',
    noiseLines(["WARN: 'b'", "ERROR: 'a'", "\x1B[1A\x1B[2KWARN: 'b'", "  WARN: 'b'  "]),
    ["WARN: 'b'", "ERROR: 'a'"],
  );

  check(
    'reads a line as noise with each kind of escape taken out: a control sequence, an operating system command, a character-set choice and a two-character escape',
    [
      isNoise('\x1B[2KWARN: a'),
      isNoise('\x1B]0;title\x07ERROR: b'),
      isNoise('\x1B]0;title\x1B\\WARN: c'),
      isNoise('\x1B(BERROR: d'),
      isNoise('\x1BMWARN: e'),
    ],
    [true, true, true, true, true],
  );

  const after = await runNode(
    `require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => console.log("WARN: \\'after the command\\'"), 200)'],` +
      ` { stdio: ['ignore', 'inherit', 'inherit'] }).unref();`,
  );
  check('reads what a process the command started writes after the command exits', [after.code, after.noise], [1, ["WARN: 'after the command'"]]);

  const listening = ['SIGINT', 'SIGTERM'].map(signal => process.listenerCount(signal));
  const meanwhile = [];
  let holder = null;
  let shownAt = 0;
  try {
    const held = await runNode(
      `const held = require('node:child_process').spawn(process.execPath, ['-e', 'process.stdout.write("WARN: unfinished"); setTimeout(() => {}, 30000)'],` +
        ` { stdio: ['ignore', 'inherit', 'inherit'] }); held.unref(); console.log('holder ' + held.pid);`,
      {
        onOut: seen => {
          const shown = /holder (\d+)/.exec(seen);
          if (shown === null || holder !== null) return;
          holder = Number(shown[1]);
          shownAt = Date.now();
          setTimeout(() => meanwhile.push(...['SIGINT', 'SIGTERM'].map(signal => process.listenerCount(signal))), CLOSE_GRACE_MS / 2);
        },
      },
    );
    const waited = Date.now() - shownAt;
    check(
      'ends when the command ends though a process it started holds its output open, and reads the line that process left unfinished',
      [held.code, held.noise, waited < CLOSE_GRACE_MS + 1000 ? 'in time' : `after ${waited} ms`],
      [1, ['WARN: unfinished'], 'in time'],
    );
    check('takes its signal handlers off once the command exits, its output still open', meanwhile, listening);
  } finally {
    if (holder !== null) {
      try {
        process.kill(holder);
      } catch {}
    }
  }

  const text = Buffer.from("WARN: split\nLOG: 'xERROR: made up'\r\nERROR: 'café'", 'utf8');
  const cuts = [3, text.indexOf("ERROR: made"), text.indexOf('\n', text.indexOf('\r')), text.length - 2];
  const reader = createLineReader();
  const lines = [];
  let from = 0;
  for (const cut of [...cuts, text.length]) {
    lines.push(...reader.push(text.subarray(from, cut)));
    from = cut;
  }
  lines.push(...reader.end());
  check(
    'reads a line split across chunks once, hiding none and making none up',
    [lines, noiseLines(lines)],
    [["WARN: split", "LOG: 'xERROR: made up'", "ERROR: 'café'"], ["WARN: split", "ERROR: 'café'"]],
  );

  const ended = createLineReader();
  const returnEnded = createLineReader();
  check(
    'makes up no empty line after a final line end, a newline or a carriage return',
    [ended.push('WARN: x\n'), ended.end(), returnEnded.push('WARN: y\r'), returnEnded.end()],
    [['WARN: x'], [], [], ['WARN: y']],
  );

  const halves = await runNode(`process.stdout.write('WAR'); setTimeout(() => process.stdout.write("N: 'late half'"), 100);`);
  check('reads a line the command wrote in two parts, the last with no line end', [halves.code, halves.noise], [1, ["WARN: 'late half'"]]);

  const given = ['--include=**/x.spec.ts', '$HOME', 'a b'];
  const argued = await runNode('console.log(JSON.stringify(process.argv.slice(1)));', { args: given });
  check(
    'hands each argument to the command as given, a glob and a $ unexpanded',
    argued.out.split('\n')[0],
    JSON.stringify(given),
  );

  const signalled = [];
  for (const signal of ['SIGINT', 'SIGTERM']) {
    const before = process.listenerCount(signal);
    let sent = false;
    const source =
      `process.on('${signal}', () => { console.log('LOG: ${signal} reached the command'); process.exit(0); });` +
      ` console.log('ready'); setTimeout(() => process.exit(9), 60000);`;
    const result = await runNode(source, {
      onOut: seen => {
        if (sent || !seen.includes('ready')) return;
        sent = true;
        setImmediate(() => process.emit(signal, signal));
      },
    });
    signalled.push([result.code, result.out.includes(`LOG: ${signal} reached the command`), process.listenerCount(signal) === before]);
  }
  check('passes SIGINT and SIGTERM on to the command, and takes its handlers off when it ends', signalled, [
    [0, true, true],
    [0, true, true],
  ]);

  const scratch = mkdtempSync(join(tmpdir(), 'quiet-run '));
  try {
    mkdirSync(join(scratch, 'gate'));
    writeFileSync(join(scratch, 'gate/run.mjs'), '');
    symlinkSync(join(scratch, 'gate'), join(scratch, 'linked'), 'dir');
    const loaded = pathToFileURL(realpathSync(join(scratch, 'gate/run.mjs'))).href;
    check(
      'runs when node is asked for it through a symlink, and not for another file',
      [join(scratch, 'linked/run.mjs'), join(scratch, 'gate/run.mjs'), join(scratch, 'gate'), join(scratch, 'gate/gone.mjs'), undefined].map(argv1 =>
        isEntryPoint(loaded, argv1),
      ),
      [true, true, false, false, false],
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  check('leaves no scratch directory behind', existsSync(scratch), false);

  const failed = cases.filter(c => !c.ok);
  for (const c of cases) {
    console.log(`  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}`);
    if (!c.ok) {
      console.error(`       expected ${JSON.stringify(c.expected)}`);
      console.error(`       actual   ${JSON.stringify(c.actual)}`);
    }
  }
  if (failed.length > 0) {
    console.error(`\n${failed.length} self-test failure(s) — the wrapper itself is broken.`);
    return 1;
  }
  console.log(`quiet-run self-test: ${cases.length} passed`);
  return 0;
}

/**
 * The command line: `--self-test` as the first argument, or the command to run with its own
 * arguments, whatever they hold; no command exits 2 with the usage.
 */
async function main(argv) {
  if (argv[0] === '--self-test') {
    process.exitCode = await selfTest();
    return;
  }
  try {
    process.exitCode = (await run(argv)).code;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}

/**
 * Whether `argv1`, the path node was asked to run, names the module at `moduleUrl`, compared as real
 * paths: node loads a module from its real path, so a run through a symlinked checkout would otherwise
 * run nothing and exit 0. A path that does not exist names no module.
 */
export function isEntryPoint(moduleUrl, argv1) {
  if (argv1 === undefined) return false;
  try {
    return realpathSync(fileURLToPath(moduleUrl)) === realpathSync(resolve(argv1));
  } catch {
    return false;
  }
}

if (isEntryPoint(import.meta.url, process.argv[1])) await main(process.argv.slice(2));
