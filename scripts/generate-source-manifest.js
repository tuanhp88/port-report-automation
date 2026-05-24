const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const manifestPath = path.join(root, 'electron', 'source-manifest.json');

const appInputs = [
  'electron',
  'out',
  '.next',
  'package.json',
];

const resourceInputs = [
  'templates',
  'worker',
];

const skipNames = new Set([
  'source-manifest.json',
  '.DS_Store',
  'Thumbs.db',
]);

const skipDirNames = new Set([
  'node_modules',
  '.git',
]);

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function sha256(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function addFile(files, location, relPath) {
  const fullPath = path.join(root, relPath);
  const stat = fs.statSync(fullPath);
  files.push({
    location,
    path: toPosix(relPath),
    size: stat.size,
    sha256: sha256(fullPath),
  });
}

function walk(files, location, relPath) {
  const fullPath = path.join(root, relPath);
  if (!fs.existsSync(fullPath)) return;
  const stat = fs.statSync(fullPath);
  if (stat.isFile()) {
    if (!skipNames.has(path.basename(relPath))) addFile(files, location, relPath);
    return;
  }
  if (!stat.isDirectory()) return;
  if (skipDirNames.has(path.basename(relPath))) return;

  for (const name of fs.readdirSync(fullPath)) {
    if (skipNames.has(name)) continue;
    walk(files, location, path.join(relPath, name));
  }
}

function main() {
  const files = [];
  for (const relPath of appInputs) walk(files, 'app', relPath);
  for (const relPath of resourceInputs) walk(files, 'resources', relPath);
  files.sort((a, b) => `${a.location}:${a.path}`.localeCompare(`${b.location}:${b.path}`));

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    files,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`Wrote ${manifestPath} with ${files.length} files.`);
}

main();
