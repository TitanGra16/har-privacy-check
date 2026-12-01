import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { inspect } from './check.ts';

const limit = 8 * 1024 * 1024;
function git(args: string[]) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: limit, stdio: ['ignore', 'pipe', 'pipe'] });
}

function run(args: string[]): number {
  let warnings = 0;
  let files = 0;
  function scan(text: string) {
    files++;
    for (const item of inspect(JSON.parse(text))) {
      warnings++;
      if (warnings <= 30) console.log('HAR %d | entry %d | %s | %s', files, item.entry, item.area, item.reason);
    }
  }
  if (args.length === 1 && args[0] === '--index') {
    // Read the staged blobs, including partially staged files. Never follow symlinks.
    const entries = git(['ls-files', '--stage', '-z', '--full-name']).split('\0');
    for (const item of entries) {
      const split = item.indexOf('\t');
      if (split < 0 || !item.slice(split + 1).toLowerCase().endsWith('.har')) continue;
      const [mode, oid, stage] = item.slice(0, split).split(' ');
      if (!['100644', '100755'].includes(mode) || stage !== '0') throw Error('Unsupported index entry');
      if (Number(git(['cat-file', '-s', oid])) > limit) throw Error('Large file');
      scan(git(['cat-file', 'blob', oid]));
    }
  } else if (args.length === 1 && !args[0].startsWith('--')) {
    const info = statSync(args[0]);
    if (!info.isFile() || info.size > limit) throw Error('Unsupported file');
    scan(readFileSync(args[0], 'utf8'));
  } else {
    console.error('Usage: npm run check -- <file> or npm run check:index');
    return 2;
  }
  console.log('%d HAR file(s), %d finding(s). Coverage: supported fields only.', files, warnings);
  return warnings ? 1 : 0;
}
try { process.exitCode = run(process.argv.slice(2)); }
catch { console.error('Check incomplete. Check HAR 1.2 structure, file size (8 MiB), or Git index.'); process.exitCode = 2; }
