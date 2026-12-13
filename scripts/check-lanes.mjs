#!/usr/bin/env node
/**
 * The gate of .github/workflows/ci.yml: reads the result of every job the
 * `ci` job needs and passes only when each one may stand.
 *
 * The pipeline runs in lanes, each its own job, and the `ci` job keeps the
 * name `Lint, Test & Build` and the id both deploy jobs need. It runs under
 * `if: always()`, because a job skipped for a failed need reads as passed
 * wherever its check is required, so the verdict cannot be left to GitHub's
 * own `needs`: this script gives it.
 *
 * The rule. Every lane named in `--lanes` must be in the results, and the
 * results may hold no other. A lane must be `success`. A lane named in
 * `--skippable` may instead be `skipped`, but only while the `changes` job
 * says the change cannot reach the suites: its `suites` output is `false`
 * (scripts/suites-needed.mjs decides that). `suites` must read `true` or
 * `false`; anything else fails, as does a `failure`, a `cancelled`, and a
 * lane skipped for any other reason.
 *
 * The results come in the NEEDS environment variable as the workflow's
 * `toJSON(needs)`: an object keyed by job id, each with a `result` and its
 * `outputs`.
 *
 * `--self-test` runs the evaluator over canned results and exits non-zero
 * if the checker itself is broken; npm's lanes:check runs it, and the gate
 * runs it before it reads the real results.
 */

const DECIDER = 'changes';
const DECISION = 'suites';

function listArgument(argv, flag) {
  const at = argv.indexOf(flag);
  if (at === -1 || at + 1 >= argv.length) return null;
  return argv[at + 1]
    .split(',')
    .map(name => name.trim())
    .filter(name => name.length > 0);
}

/** Pure evaluator over the raw NEEDS text, so selfTest() needs no workflow. */
function evaluate(needsText, lanes, skippableLanes) {
  const failures = [];
  const lines = [];
  const skippable = skippableLanes ?? [];

  if (!Array.isArray(lanes) || lanes.length === 0) {
    return { ok: false, lines, failures: ['--lanes names no lane.'] };
  }
  const unknownSkippable = skippable.filter(name => !lanes.includes(name));
  if (unknownSkippable.length > 0) {
    return {
      ok: false,
      lines,
      failures: [`--skippable names ${unknownSkippable.join(', ')}, which --lanes does not.`],
    };
  }

  let needs;
  try {
    needs = JSON.parse(needsText ?? '');
  } catch {
    return { ok: false, lines, failures: ['NEEDS is not JSON: the gate has no results to read.'] };
  }
  if (needs === null || typeof needs !== 'object' || Array.isArray(needs)) {
    return { ok: false, lines, failures: ['NEEDS is not an object keyed by job id.'] };
  }

  for (const name of Object.keys(needs)) {
    if (!lanes.includes(name)) {
      failures.push(`${name} is in the results and not in --lanes: the gate would not have read it.`);
    }
  }

  const decision = needs[DECIDER]?.outputs?.[DECISION];
  if (decision !== 'true' && decision !== 'false') {
    failures.push(
      `${DECIDER}.outputs.${DECISION} reads ${JSON.stringify(decision)}, neither "true" nor "false".`
    );
  }

  for (const name of lanes) {
    const lane = needs[name];
    if (lane === null || typeof lane !== 'object') {
      lines.push(`  missing    ${name}`);
      failures.push(`${name} is named in --lanes and absent from the results.`);
      continue;
    }
    const result = lane.result;
    lines.push(`  ${String(result).padEnd(10)} ${name}`);
    if (result === 'success') continue;
    if (result === 'skipped' && skippable.includes(name) && decision === 'false') {
      lines[lines.length - 1] += `  (the change cannot reach it)`;
      continue;
    }
    if (result === 'skipped' && skippable.includes(name)) {
      failures.push(`${name} was skipped while ${DECIDER}.outputs.${DECISION} is not "false".`);
    } else if (result === 'skipped') {
      failures.push(`${name} was skipped, and it may never be.`);
    } else {
      failures.push(`${name} ended as ${JSON.stringify(result)}.`);
    }
  }

  return { ok: failures.length === 0, lines, failures };
}

function run() {
  const argv = process.argv.slice(2);
  const lanes = listArgument(argv, '--lanes');
  const skippable = listArgument(argv, '--skippable') ?? [];
  const result = evaluate(process.env.NEEDS, lanes, skippable);

  for (const line of result.lines) console.log(line);
  if (!result.ok) {
    console.error('');
    for (const failure of result.failures) console.error(failure);
    console.error('\nThe gate fails: not every lane may stand.');
    process.exit(1);
  }
  console.log('\nEvery lane stands.');
}

function selfTest() {
  const cases = [];
  function check(name, actual, expected) {
    cases.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  }

  const LANES = ['changes', 'static', 'unit', 'dates', 'smoke', 'smoke-dates'];
  const SKIPPABLE = ['unit', 'dates', 'smoke', 'smoke-dates'];
  const needsWith = (suites, results = {}) => {
    const needs = {};
    for (const name of LANES) needs[name] = { result: results[name] ?? 'success', outputs: {} };
    needs.changes.outputs = suites === undefined ? {} : { web: 'false', functions: 'false', suites };
    return needs;
  };
  const verdict = (needs, lanes = LANES, skippable = SKIPPABLE) =>
    evaluate(typeof needs === 'string' ? needs : JSON.stringify(needs), lanes, skippable);
  const skippedSuites = { unit: 'skipped', dates: 'skipped', smoke: 'skipped', 'smoke-dates': 'skipped' };

  check('every lane a success passes', verdict(needsWith('true')).ok, true);
  check('every lane a success passes while suites is false', verdict(needsWith('false')).ok, true);

  const failed = verdict(needsWith('true', { static: 'failure' }));
  check('one failure fails', failed.ok, false);
  check('a failure names its lane', failed.failures.some(line => line.startsWith('static ')), true);

  const cancelled = verdict(needsWith('true', { smoke: 'cancelled' }));
  check('one cancelled lane fails', cancelled.ok, false);
  check('a cancelled lane is named', cancelled.failures.some(line => line.startsWith('smoke ')), true);

  check('the test lanes skipped pass while suites is false', verdict(needsWith('false', skippedSuites)).ok, true);
  check(
    'a lane let skip is printed with its reason',
    verdict(needsWith('false', skippedSuites)).lines.filter(line => line.includes('cannot reach')).length,
    4
  );
  check('one test lane skipped fails while suites is true', verdict(needsWith('true', { unit: 'skipped' })).ok, false);
  check('the test lanes skipped fail while suites is true', verdict(needsWith('true', skippedSuites)).ok, false);

  check('static skipped fails while suites is false', verdict(needsWith('false', { static: 'skipped' })).ok, false);
  check('static skipped fails while suites is true', verdict(needsWith('true', { static: 'skipped' })).ok, false);
  check('changes skipped fails', verdict(needsWith('false', { changes: 'skipped' })).ok, false);
  check('changes failed fails', verdict(needsWith('true', { changes: 'failure' })).ok, false);

  check('suites missing fails', verdict(needsWith(undefined)).ok, false);
  check('suites empty fails', verdict(needsWith('')).ok, false);
  check('suites neither true nor false fails', verdict(needsWith('yes')).ok, false);
  check('suites missing fails even with the test lanes skipped', verdict(needsWith(undefined, skippedSuites)).ok, false);

  const absent = needsWith('true');
  delete absent.dates;
  const absentVerdict = verdict(absent);
  check('a lane named and absent from the results fails', absentVerdict.ok, false);
  check('an absent lane is named', absentVerdict.failures.some(line => line.startsWith('dates ')), true);

  const extra = needsWith('true');
  extra.shards = { result: 'success', outputs: {} };
  const extraVerdict = verdict(extra);
  check('a lane in the results and not named fails', extraVerdict.ok, false);
  check('an unnamed lane is named', extraVerdict.failures.some(line => line.startsWith('shards ')), true);

  check('a result that is not a known word fails', verdict(needsWith('true', { unit: 'neutral' })).ok, false);
  check('a lane with no result fails', verdict({ ...needsWith('true'), unit: { outputs: {} } }).ok, false);

  check('empty input fails', verdict('').ok, false);
  check('unparsable input fails', verdict('{"changes":').ok, false);
  check('a list for an object fails', verdict('[]').ok, false);
  check('null fails', verdict('null').ok, false);
  check('missing NEEDS fails', evaluate(undefined, LANES, SKIPPABLE).ok, false);

  check('no --lanes fails', evaluate(JSON.stringify(needsWith('true')), null, SKIPPABLE).ok, false);
  check('an empty --lanes fails', verdict(needsWith('true'), []).ok, false);
  check('a skippable lane that is no lane fails', verdict(needsWith('true'), LANES, ['unit', 'shards']).ok, false);
  check('no --skippable lets nothing skip', verdict(needsWith('false', skippedSuites), LANES, []).ok, false);

  check('a list argument splits on commas', listArgument(['--lanes', 'a, b,,c'], '--lanes'), ['a', 'b', 'c']);
  check('a flag with no value reads as absent', listArgument(['--lanes'], '--lanes'), null);
  check('an absent flag reads as absent', listArgument(['--skippable', 'a'], '--lanes'), null);

  const failedCases = cases.filter(c => !c.ok);
  for (const c of cases) {
    console.log(`  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}`);
    if (!c.ok) {
      console.error(`       expected ${JSON.stringify(c.expected)}`);
      console.error(`       actual   ${JSON.stringify(c.actual)}`);
    }
  }
  if (failedCases.length > 0) {
    console.error(`\n${failedCases.length} self-test failure(s) — the checker itself is broken.`);
    process.exit(1);
  }
  console.log(`check-lanes self-test: ${cases.length} passed`);
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  run();
}
