const { execFileSync } = require('child_process');
const { createHash } = require('crypto');
const { readFileSync, statSync, existsSync } = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const workerPy = path.join(root, 'worker', 'khp_worker.py');
const workerExe = path.join(root, 'worker', 'khp-worker.exe');

function hash(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

if (!existsSync(workerPy)) {
  console.error(`[verify-worker-fresh] Missing ${workerPy}`);
  process.exit(1);
}

if (!existsSync(workerExe)) {
  console.error(`[verify-worker-fresh] Missing ${workerExe}. Run: pnpm build:worker`);
  process.exit(1);
}

const pyStat = statSync(workerPy);
const exeStat = statSync(workerExe);

if (exeStat.mtimeMs + 1000 < pyStat.mtimeMs) {
  console.error('[verify-worker-fresh] worker/khp-worker.exe is older than worker/khp_worker.py. Run: pnpm build:worker');
  console.error(`  py : ${pyStat.mtime.toISOString()} ${hash(workerPy)}`);
  console.error(`  exe: ${exeStat.mtime.toISOString()} ${hash(workerExe)}`);
  process.exit(1);
}

try {
  const help = execFileSync(workerExe, ['--help'], { encoding: 'utf8', timeout: 15000, windowsHide: true });
  if (!help.includes('--template') || !help.includes('--output') || !help.includes('--report-json')) {
    throw new Error('unexpected --help output');
  }
} catch (error) {
  console.error(`[verify-worker-fresh] worker exe smoke check failed: ${error.message}`);
  process.exit(1);
}

console.log(`[verify-worker-fresh] OK ${path.relative(root, workerExe)} ${Math.round(exeStat.size / 1024 / 1024 * 100) / 100} MB ${hash(workerExe)}`);
