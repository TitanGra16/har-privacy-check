import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { inspect } from '../src/check.ts';

function clean() { return JSON.parse(readFileSync('examples/clean.har', 'utf8')); }
const dirty = readFileSync('examples/synthetic-sensitive.json', 'utf8');
test('synthetic profile passes', () => assert.deepEqual(inspect(clean()), []));
test('sensitive JSON fields are reported without values', () => {
  const result = inspect(JSON.parse(dirty));
  assert.equal(result.length, 2);
  assert.ok(result.every(row => row.area === 'response body'));
  assert.doesNotMatch(JSON.stringify(result), /SENTINEL|student@/);
});
test('headers, duplicate URL representations and cookies are checked', () => {
  const har = clean();
  const req = har.log.entries[0].request;
  req.url += '?token=sample';
  req.queryString.push({name:'token', value:'sample'});
  req.headers.push({name:'Authorization', value:'sample'});
  req.cookies.push({name:'example', value:'sample'});
  assert.equal(inspect(har).length, 4);
});
test('encoded bodies require review', () => {
  const har = clean();
  har.log.entries[0].response.content.encoding = 'base64';
  assert.match(inspect(har)[0].reason, /review/);
});
test('malformed HAR stops the CLI without dumping input', () => {
  const dir = mkdtempSync(join(tmpdir(), 'har-malformed-'));
  try {
    const file = join(dir, 'example.har');
    writeFileSync(file, '{DEMO_ONLY_SENTINEL');
    const run = spawnSync(process.execPath, ['src/cli.ts', file], {encoding:'utf8'});
    assert.equal(run.status, 2);
    assert.doesNotMatch(run.stdout + run.stderr, /SENTINEL/);
  } finally { rmSync(dir, {recursive:true, force:true}); }
});
test('index uses staged bytes, even after the working copy is cleaned', () => {
  const dir = mkdtempSync(join(tmpdir(), 'har-index-'));
  const cli = resolve('src/cli.ts');
  try {
    execFileSync('git', ['init', '-q'], {cwd:dir});
    const file = join(dir, 'example.har');
    writeFileSync(file, dirty);
    execFileSync('git', ['add', 'example.har'], {cwd:dir});
    writeFileSync(file, JSON.stringify(clean()));
    const run = spawnSync(process.execPath, [cli, '--index'], {cwd:dir, encoding:'utf8'});
    assert.equal(run.status, 1);
    assert.doesNotMatch(run.stdout + run.stderr, /SENTINEL|student@/);
  } finally { rmSync(dir, {recursive:true, force:true}); }
});

test('flags sensitive query parameters in absolute and relative redirects', () => {
  for (const redirect of [
    'https://demo.invalid/next?access_token=DEMO_ONLY_SENTINEL',
    '/next?access_token=DEMO_ONLY_SENTINEL',
    '?access_token=DEMO_ONLY_SENTINEL',
  ]) {
    const har = clean();
    har.log.entries[0].response.redirectURL = redirect;

    assert.deepEqual(inspect(har), [
      {
        entry: 1,
        area: 'response redirect query',
        reason: 'sensitive field',
      },
    ]);
  }
});

test('accepts absent, empty, ordinary and redacted redirect targets', () => {
  const har = clean();
  const response = har.log.entries[0].response;

  delete response.redirectURL;
  assert.deepEqual(inspect(har), []);

  for (const redirect of [
    '',
    '/next?page=2',
    '/next?token=',
    '/next?token=%5BREDACTED%5D',
  ]) {
    response.redirectURL = redirect;
    assert.deepEqual(inspect(har), []);
  }
});

test('does not count the original query again on a fragment-only redirect', () => {
  const har = clean();
  const entry = har.log.entries[0];
  entry.request.url = 'https://demo.invalid/start?token=DEMO_ONLY_SENTINEL';
  entry.response.redirectURL = '#details';

  const before = clean();
  before.log.entries[0].request.url = entry.request.url;

  assert.deepEqual(inspect(har), inspect(before));
});

test('reports malformed redirect targets without exposing their contents', () => {
  const har = clean();
  har.log.entries[0].response.redirectURL =
    'https://[invalid-host/next?token=DEMO_ONLY_SENTINEL';

  assert.deepEqual(inspect(har), [
    {
      entry: 1,
      area: 'response redirect URL',
      reason: 'review malformed redirect',
    },
  ]);
});
