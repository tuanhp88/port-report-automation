const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const sourceDir = path.join(root, 'dist', 'win-unpacked');
const outputDir = path.join(root, 'dist-home-landing-synced-slimportable');
const outputAppDir = path.join(outputDir, 'app');
const launcherSourceCandidates = [
  path.join(outputDir, 'Port Report Builder.exe'),
  path.join(root, 'dist-launcher-portable-slim', 'Port Report Builder.exe'),
];
const employeeSourceCandidates = [
  path.join(outputDir, 'nhanvien.xlsx'),
  path.join(root, 'dist-launcher-exe-portable-20260506-slim', 'nhanvien.xlsx'),
  path.join(sourceDir, 'resources', 'worker', 'nhanvien.xlsx'),
];

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function firstExisting(paths) {
  return paths.find((p) => fs.existsSync(p));
}

if (!fs.existsSync(sourceDir)) {
  throw new Error(`Missing Electron build folder: ${sourceDir}`);
}

const launcherSource = firstExisting(launcherSourceCandidates);
if (!launcherSource) {
  throw new Error('Missing slim launcher Port Report Builder.exe. Build launcher-src or restore the existing launcher first.');
}

const employeeSource = firstExisting(employeeSourceCandidates);
if (!employeeSource) {
  throw new Error('Missing nhanvien.xlsx for slim portable root.');
}

fs.rmSync(outputAppDir, { recursive: true, force: true });
fs.mkdirSync(outputAppDir, { recursive: true });
copyRecursive(sourceDir, outputAppDir);

fs.mkdirSync(outputDir, { recursive: true });
fs.copyFileSync(launcherSource, path.join(outputDir, 'Port Report Builder.exe'));
fs.copyFileSync(employeeSource, path.join(outputDir, 'nhanvien.xlsx'));

const strayWorker = path.join(root, 'dist', 'khp-worker.exe');
if (fs.existsSync(strayWorker)) fs.rmSync(strayWorker, { force: true });

const allowedRootEntries = new Set(['app', 'Port Report Builder.exe', 'nhanvien.xlsx']);
const rootEntries = fs.readdirSync(outputDir);
const extraRootEntries = rootEntries.filter((entry) => !allowedRootEntries.has(entry));
if (extraRootEntries.length > 0) {
  throw new Error(`Unexpected entries in slim portable root: ${extraRootEntries.join(', ')}`);
}

const workerExe = path.join(outputAppDir, 'resources', 'worker', 'khp-worker.exe');
if (!fs.existsSync(workerExe)) {
  throw new Error(`Missing packaged worker: ${workerExe}`);
}

console.log(`[package-slim-portable] OK ${outputDir}`);
console.log('[package-slim-portable] root entries:', rootEntries.join(', '));
