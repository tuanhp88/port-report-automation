const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const isDev = process.env.NODE_ENV === 'development';

const TEMP_ENTRY_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const TEMP_FILE_PATTERNS = [
  /^job-/i,
  /\.tmp$/i,
  /\.temp$/i,
  /\.bak$/i,
  /\.part$/i,
  /\.crdownload$/i,
];

function safeReadJson(filePath, fallback = null) {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { return fallback; }
}

const DEFAULT_FILTER_CONFIG = {
  surchargeLift: ['PT NÂNG HẠ', 'PHỤ THU NÂNG HẠ'],
  layNguyen: ['LẤY NGUYÊN', 'NÂNG HÀNG'],
  haBai: ['HẠ BÃI', 'HẠ HÀNG'],
  capRong: ['CẤP RỖNG', 'NÂNG RỖNG'],
  traRong: ['TRẢ RỖNG', 'HẠ RỖNG'],
  shipsidePtgn: ['BÃI SALAN', 'BÃI-SALAN', 'BAI SALAN', 'BAI-SALAN'],
};

function filterConfigPath() {
  return path.join(appDataDir(), 'filter-config.json');
}

function normalizeFilterConfig(raw) {
  const result = JSON.parse(JSON.stringify(DEFAULT_FILTER_CONFIG));
  const filters = raw && typeof raw === 'object' ? (raw.filters || raw) : null;
  if (!filters || typeof filters !== 'object') return { filters: result };
  for (const key of Object.keys(result)) {
    const value = filters[key];
    const items = Array.isArray(value) ? value : typeof value === 'string' ? value.replace(/;/g, '\n').split(/\r?\n/) : null;
    if (!items) continue;
    const cleaned = [];
    const seen = new Set();
    for (const item of items) {
      const text = String(item || '').trim();
      const compact = text.toLocaleLowerCase('vi-VN').replace(/\s+/g, ' ');
      if (!text || seen.has(compact)) continue;
      cleaned.push(text);
      seen.add(compact);
    }
    if (cleaned.length) result[key] = cleaned;
  }
  return { filters: result };
}

function readFilterConfig() {
  return normalizeFilterConfig(safeReadJson(filterConfigPath(), null));
}

function writeFilterConfig(config) {
  const normalized = normalizeFilterConfig(config);
  fs.mkdirSync(path.dirname(filterConfigPath()), { recursive: true });
  fs.writeFileSync(filterConfigPath(), JSON.stringify(normalized, null, 2), 'utf8');
  return normalized;
}

function removeLeftoverTempFiles() {
  const tempDir = path.join(appDataDir(), 'temp');
  const removed = [];
  const failed = [];
  const now = Date.now();
  let entries = [];

  try { entries = fs.readdirSync(tempDir, { withFileTypes: true }); } catch { return { removed, failed }; }

  for (const entry of entries) {
    const targetPath = path.join(tempDir, entry.name);
    let stat = null;
    try { stat = fs.statSync(targetPath); } catch { continue; }

    const isKnownTemp = entry.isDirectory() || TEMP_FILE_PATTERNS.some((pattern) => pattern.test(entry.name));
    const isOldEnough = now - stat.mtimeMs >= TEMP_ENTRY_MAX_AGE_MS;
    if (!isKnownTemp || !isOldEnough) continue;

    try {
      fs.rmSync(targetPath, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
      removed.push(targetPath);
    } catch (error) {
      failed.push({ path: targetPath, error: String(error.message || error) });
    }
  }

  return { removed, failed };
}

function normalizeManifestPath(filePath) {
  return filePath.split('/').filter(Boolean).join(path.sep);
}

function sha256File(filePath) {
  const crypto = require('crypto');
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function resolveManifestFile(file) {
  const relPath = normalizeManifestPath(file.path || '');
  if (file.location === 'resources') return path.join(process.resourcesPath, relPath);
  if (app.isPackaged) return path.join(app.getAppPath(), relPath);
  return path.join(__dirname, '..', relPath);
}

function checkSourceFiles() {
  const manifestPath = app.isPackaged
    ? path.join(app.getAppPath(), 'electron', 'source-manifest.json')
    : path.join(__dirname, 'source-manifest.json');
  const manifest = safeReadJson(manifestPath, null);
  const missing = [];
  const changed = [];

  if (!manifest || !Array.isArray(manifest.files)) {
    return { manifestPath, ok: false, missing, changed, error: 'Không tìm thấy danh sách kiểm tra file nguồn.' };
  }

  for (const file of manifest.files) {
    const targetPath = resolveManifestFile(file);
    if (!fs.existsSync(targetPath)) {
      missing.push(file.path);
      continue;
    }
    if (file.size != null) {
      try {
        const stat = fs.statSync(targetPath);
        if (stat.size !== file.size) {
          changed.push(file.path);
          continue;
        }
      } catch {
        missing.push(file.path);
        continue;
      }
    }
    if (file.sha256) {
      try {
        if (sha256File(targetPath) !== file.sha256) changed.push(file.path);
      } catch {
        changed.push(file.path);
      }
    }
  }

  return { manifestPath, ok: missing.length === 0 && changed.length === 0, missing, changed };
}

function startupHealthCheck() {
  const tempCleanup = removeLeftoverTempFiles();
  const sourceCheck = checkSourceFiles();
  const report = {
    checkedAt: new Date().toISOString(),
    tempCleanup,
    sourceCheck: { manifestPath: null, ok: true, missing: [], changed: [], skipped: true },
  };

  try {
    const reportPath = path.join(appDataDir(), 'startup-health-check.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
  } catch {}

  return report;
}

function showSourceProblemDialog(report) {
  const sourceCheck = report.sourceCheck || {};
  const lines = [];
  if (sourceCheck.error) lines.push(sourceCheck.error);
  if (sourceCheck.missing && sourceCheck.missing.length) {
    lines.push(`Thiếu ${sourceCheck.missing.length} file:`, ...sourceCheck.missing.slice(0, 20).map((p) => `- ${p}`));
  }
  if (sourceCheck.changed && sourceCheck.changed.length) {
    lines.push(`Có ${sourceCheck.changed.length} file bị thay đổi/hỏng:`, ...sourceCheck.changed.slice(0, 20).map((p) => `- ${p}`));
  }
  if ((sourceCheck.missing || []).length + (sourceCheck.changed || []).length > 20) {
    lines.push('...');
  }
  lines.push('', 'Nguyên nhân có thể là phần mềm diệt virus xoá file hoặc người dùng xoá nhầm. Hãy giải nén/copy lại đầy đủ thư mục win-unpacked trước khi chạy tiếp.');

  dialog.showErrorBox('Bộ file chương trình không đầy đủ', lines.join('\n'));
}

function showTempCleanupWarning(report) {
  const failed = report.tempCleanup && report.tempCleanup.failed;
  if (!failed || failed.length === 0) return;
  dialog.showMessageBox({
    type: 'warning',
    title: 'Không xoá được một số file tạm',
    message: `Đã phát hiện ${failed.length} file/thư mục tạm còn sót nhưng chưa xoá được.`,
    detail: failed.slice(0, 20).map((x) => `${x.path}: ${x.error}`).join('\n'),
  });
}

function appDataDir() {
  const dir = path.join(app.getPath('userData'));
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'history'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'temp'), { recursive: true });
  return dir;
}

function resourcePath(...parts) {
  if (app.isPackaged) return path.join(process.resourcesPath, ...parts);
  return path.join(__dirname, '..', ...parts);
}

function externalRootPath(...parts) {
  if (!app.isPackaged) return path.join(__dirname, '..', ...parts);
  return path.join(path.dirname(process.execPath), ...parts);
}

function employeeTemplatePath() {
  const exeDir = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..');
  const candidates = app.isPackaged
    ? [
        path.join(exeDir, 'nhanvien.xlsx'),
        path.join(exeDir, '..', 'nhanvien.xlsx'),
        path.join(exeDir, '..', '..', 'nhanvien.xlsx'),
      ]
    : [path.join(exeDir, 'nhanvien.xlsx')];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return resourcePath('templates', 'nhanvien.xlsx');
}

function workerCommand() {
  const exe = resourcePath('worker', 'khp-worker.exe');
  if (fs.existsSync(exe)) return { command: exe, prefixArgs: [] };
  return { command: process.platform === 'win32' ? 'py' : 'python3', prefixArgs: [path.join(__dirname, '..', 'worker', 'khp_worker.py')] };
}

function normalizeProgressMessage(message) {
  const fixes = {
    '?ang ki?m tra file ??u v?o...': 'Đang kiểm tra file đầu vào...',
    '?ang n?p m?u b?o c?o t?ng...': 'Đang nạp mẫu báo cáo tổng...',
    '?ang t?nh SMP...': 'Đang tính SMP...',
    '?ang t?nh CATOS/VTOS...': 'Đang tính CATOS/VTOS...',
    '?ang ghi b?o c?o t?ng...': 'Đang ghi báo cáo tổng...',
    'Ho?n th?nh b?o c?o t?ng': 'Hoàn thành báo cáo tổng',
  };
  return fixes[message] || message;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1100,
    minHeight: 720,
    title: 'Port Report Builder',
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    win.loadURL('http://localhost:3000');
  } else {
    const packagedOut = path.join(process.resourcesPath, 'out', 'index.html');
    const bundledOut = path.join(__dirname, '..', 'out', 'index.html');
    const fallbackNext = path.join(__dirname, '..', '.next', 'server', 'app', 'index.html');
    const entryPath = fs.existsSync(packagedOut) ? packagedOut : bundledOut;
    win.loadFile(entryPath).catch(() => {
      win.loadFile(fallbackNext);
    });
  }
}

app.whenReady().then(() => {
  appDataDir();
  const report = startupHealthCheck();
  if (!isDev && report.sourceCheck && !report.sourceCheck.ok) {
    showSourceProblemDialog(report);
    app.quit();
    return;
  }
  showTempCleanupWarning(report);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('select-input-file', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Chọn file XLSX',
    properties: ['openFile'],
    filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0];
  if (!isXlsxPath(filePath)) {
    return { error: 'Chỉ hỗ trợ file .xlsx', path: filePath };
  }
  return { path: filePath, name: path.basename(filePath) };
});

function isXlsxPath(filePath) {
  return typeof filePath === 'string' && path.extname(filePath).toLowerCase() === '.xlsx';
}

function isExistingFile(filePath) {
  try { return typeof filePath === 'string' && fs.statSync(filePath).isFile(); } catch { return false; }
}

function isPathInside(parentPath, targetPath) {
  const relative = path.relative(path.resolve(parentPath), path.resolve(targetPath));
  return relative === '' || (!!relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}

function normalizeAllowedOutputPath(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) return null;
  const normalized = path.resolve(filePath);
  if (path.extname(normalized).toLowerCase() !== '.xlsx') return null;
  const blockedRoots = [app.getAppPath(), process.resourcesPath].filter(Boolean);
  if (blockedRoots.some((root) => isPathInside(root, normalized))) return null;
  return normalized;
}

function isSafeOpenPath(targetPath) {
  if (typeof targetPath !== 'string' || !targetPath.trim()) return false;
  const normalized = path.resolve(targetPath);
  if (!isExistingFile(normalized)) return false;
  const dataDir = appDataDir();
  if (isPathInside(path.join(dataDir, 'history'), normalized)) return true;
  if (normalized === historyPath()) return true;
  return path.extname(normalized).toLowerCase() === '.xlsx';
}

function normHeader(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]/g, '');
}

function zipEntryMap(buffer) {
  const entries = new Map();
  const eocdSig = 0x06054b50;
  const cenSig = 0x02014b50;
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 66000); i--) {
    if (buffer.readUInt32LE(i) === eocdSig) { eocd = i; break; }
  }
  if (eocd >= 0) {
    const total = buffer.readUInt16LE(eocd + 10);
    let offset = buffer.readUInt32LE(eocd + 16);
    for (let i = 0; i < total && offset + 46 < buffer.length && buffer.readUInt32LE(offset) === cenSig; i++) {
      const method = buffer.readUInt16LE(offset + 10);
      const compressedSize = buffer.readUInt32LE(offset + 20);
      const fileNameLength = buffer.readUInt16LE(offset + 28);
      const extraLength = buffer.readUInt16LE(offset + 30);
      const commentLength = buffer.readUInt16LE(offset + 32);
      const localOffset = buffer.readUInt32LE(offset + 42);
      const nameStart = offset + 46;
      const name = buffer.slice(nameStart, nameStart + fileNameLength).toString('utf8').replace(/\\/g, '/');
      let data = Buffer.alloc(0);
      if (buffer.readUInt32LE(localOffset) === 0x04034b50) {
        const localNameLength = buffer.readUInt16LE(localOffset + 26);
        const localExtraLength = buffer.readUInt16LE(localOffset + 28);
        const dataStart = localOffset + 30 + localNameLength + localExtraLength;
        data = buffer.slice(dataStart, dataStart + compressedSize);
      }
      entries.set(name.toLowerCase(), { name, method, data });
      offset = nameStart + fileNameLength + extraLength + commentLength;
    }
    return entries;
  }

  let offset = 0;
  const sig = 0x04034b50;
  while (offset + 30 < buffer.length && buffer.readUInt32LE(offset) === sig) {
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const fileNameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = buffer.slice(nameStart, nameStart + fileNameLength).toString('utf8').replace(/\\/g, '/');
    const dataStart = nameStart + fileNameLength + extraLength;
    const data = buffer.slice(dataStart, dataStart + compressedSize);
    entries.set(name.toLowerCase(), { name, method, data });
    offset = dataStart + compressedSize;
  }
  return entries;
}

function inflateZipEntry(entry) {
  if (!entry) return '';
  if (entry.method === 0) return entry.data.toString('utf8');
  if (entry.method === 8) return require('zlib').inflateRawSync(entry.data).toString('utf8');
  return '';
}

function textRuns(xml) {
  let out = '';
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gi;
  let m;
  while ((m = re.exec(xml))) out += m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  return out;
}

function readXlsxHeaders(filePath) {
  const entries = zipEntryMap(fs.readFileSync(filePath));
  const sharedXml = inflateZipEntry(entries.get('xl/sharedstrings.xml')) || inflateZipEntry(entries.get('xl/sharedStrings.xml'.toLowerCase()));
  const shared = [];
  if (sharedXml) {
    const re = /<si[\s\S]*?<\/si>/gi;
    let m;
    while ((m = re.exec(sharedXml))) shared.push(textRuns(m[0]));
  }
  const headers = new Set();
  const sheetNames = [...entries.keys()].filter((x) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(x)).sort();
  for (const sheetName of sheetNames) {
    const xml = inflateZipEntry(entries.get(sheetName));
    const rows = xml.match(/<row[\s\S]*?<\/row>/gi) || [];
    for (const rowXml of rows.slice(0, 20)) {
      const cells = rowXml.match(/<c[\s\S]*?<\/c>/gi) || [];
      for (const cell of cells) {
        let value = '';
        if (/t=["']s["']/i.test(cell)) {
          const vm = cell.match(/<v[^>]*>([\s\S]*?)<\/v>/i);
          const idx = vm ? Number(vm[1]) : -1;
          value = Number.isInteger(idx) && idx >= 0 ? shared[idx] || '' : '';
        } else if (/t=["']inlineStr["']/i.test(cell)) {
          value = textRuns(cell);
        } else {
          const vm = cell.match(/<v[^>]*>([\s\S]*?)<\/v>/i);
          value = vm ? vm[1] : textRuns(cell);
        }
        if (value.trim()) headers.add(normHeader(value));
      }
    }
    if (headers.size) break;
  }
  return headers;
}

function missingHeaders(headers, names) {
  return names.filter((name) => !headers.has(normHeader(name)));
}

function hasHeaders(headers, names) {
  return names.every((name) => headers.has(normHeader(name)));
}

async function detectSmpCatosSlots(filePaths) {
  const dataDir = appDataDir();
  const jobId = new Date().toISOString().replace(/[:.]/g, '-');
  const jobTemp = path.join(dataDir, 'temp', `detect-${jobId}`);
  fs.mkdirSync(jobTemp, { recursive: true });
  const worker = workerCommand();
  const args = [
    ...worker.prefixArgs,
    '--template', resourcePath('templates', 'Tổng sản lượng KHP.xlsx'),
    '--output', path.join(jobTemp, 'detect-output.xlsx'),
    '--report-json', path.join(jobTemp, 'detect-report.json'),
    '--job-temp', jobTemp,
    '--detect-files', ...filePaths,
  ];

  return await new Promise((resolve, reject) => {
    const child = spawn(worker.command, args, {
      cwd: jobTemp,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('close', (code) => {
      try { fs.rmSync(jobTemp, { recursive: true, force: true }); } catch {}
      if (code !== 0) return reject(new Error(stderr || `worker exited ${code}`));
      try { return resolve(JSON.parse(stdout).files || []); } catch { return reject(new Error(stdout || 'Không đọc được kết quả nhận diện')); }
    });
    child.on('error', (error) => {
      try { fs.rmSync(jobTemp, { recursive: true, force: true }); } catch {}
      reject(error);
    });
  });
}

ipcMain.handle('select-smp-catos-files', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Chọn file SMP/CATOS để tự nhận diện',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths.map((filePath) => ({ path: filePath, name: path.basename(filePath) }));
});

ipcMain.handle('auto-detect-smp-catos-files', async (_event, filePaths) => {
  if (!filePaths || !filePaths.length) return null;
  const assigned = {};
  const unknown = [];
  const duplicates = [];
  const xlsxPaths = [];
  for (const filePath of filePaths) {
    if (!isXlsxPath(filePath) || !isExistingFile(filePath)) unknown.push(path.basename(String(filePath || '')) || 'File không hợp lệ');
    else xlsxPaths.push(filePath);
  }
  let detectedRows = [];
  try { detectedRows = await detectSmpCatosSlots(xlsxPaths); } catch (error) { return { assigned, unknown: [`Không đọc được header (${error.message || error})`], duplicates }; }
  for (const detected of detectedRows) {
    const filePath = detected.path;
    const key = detected && detected.key;
    if (!key) {
      const sample = (detected?.headers || []).slice(0, 12).join(', ');
      unknown.push(`${path.basename(filePath)}: chưa khớp cột${sample ? ` (${sample})` : ''}`);
      continue;
    }
    if (assigned[key]) {
      duplicates.push(`${path.basename(filePath)} → ${key}`);
      continue;
    }
    assigned[key] = { path: filePath, name: path.basename(filePath) };
  }
  return { assigned, unknown, duplicates };
});

ipcMain.handle('select-output-file', async (_event, defaultName) => {
  const result = await dialog.showSaveDialog({
    title: 'Chọn nơi lưu báo cáo',
    defaultPath: defaultName || 'Tổng sản lượng KHP - output.xlsx',
    filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
  });
  if (result.canceled || !result.filePath) return null;
  const filePath = normalizeAllowedOutputPath(result.filePath);
  return filePath;
});

ipcMain.handle('get-filter-config', async () => readFilterConfig());

ipcMain.handle('save-filter-config', async (_event, config) => writeFilterConfig(config));

ipcMain.handle('reset-filter-config', async () => writeFilterConfig({ filters: DEFAULT_FILTER_CONFIG }));

ipcMain.handle('run-report', async (_event, payload) => {
  const dataDir = appDataDir();
  const jobId = new Date().toISOString().replace(/[:.]/g, '-');
  const jobTemp = path.join(dataDir, 'temp', `job-${jobId}`);
  fs.mkdirSync(jobTemp, { recursive: true });
  const reportType = payload.reportType === 'total' ? 'total' : 'khp';
  const logPath = path.join(dataDir, 'history', `khp-report-${reportType}-${jobId}.json`);
  const template = reportType === 'total'
    ? resourcePath('templates', 'BAO CAO TONG.xlsx')
    : resourcePath('templates', 'Tổng sản lượng KHP.xlsx');
  const employeeTemplate = employeeTemplatePath();
  const payloadInputs = payload && typeof payload === 'object' ? payload.inputs || {} : {};
  const output = normalizeAllowedOutputPath(payload && payload.outputPath);
  if (!output) {
    return { ok: false, error: 'Đường dẫn lưu báo cáo không hợp lệ. Hãy chọn file .xlsx ngoài thư mục chương trình.' };
  }
  for (const [key, filePath] of Object.entries(payloadInputs)) {
    if (!isXlsxPath(filePath) || !isExistingFile(filePath)) {
      return { ok: false, error: `File đầu vào không hợp lệ (${key})` };
    }
  }

  const inputsPath = path.join(jobTemp, 'inputs.json');
  const filterConfig = readFilterConfig();
  const filterConfigPathForJob = path.join(jobTemp, 'filter-config.json');
  fs.writeFileSync(inputsPath, JSON.stringify(payloadInputs, null, 2), 'utf8');
  fs.writeFileSync(filterConfigPathForJob, JSON.stringify(filterConfig, null, 2), 'utf8');

  const worker = workerCommand();
  const args = [
    ...worker.prefixArgs,
    '--template', template,
    '--report-type', reportType,
    ...(reportType === 'total' ? ['--employee-template', employeeTemplate] : []),
    '--output', output,
    '--report-json', logPath,
    '--job-temp', jobTemp,
    '--inputs-file', inputsPath,
    '--filter-config-file', filterConfigPathForJob,
  ];

  const startedAt = new Date().toISOString();
  const recordBase = { jobId, reportType, startedAt, output, logPath, inputs: payloadInputs };

  return await new Promise((resolve) => {
    const child = spawn(worker.command, args, {
      cwd: jobTemp,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => {
      const text = d.toString('utf8');
      for (const line of text.split(/\r?\n/)) {
        if (!line) continue;
        if (line.startsWith('__KHP_PROGRESS__')) {
          const payload = line.slice('__KHP_PROGRESS__'.length);
          const sep = payload.indexOf('|');
          if (sep > 0) {
            const percent = Math.max(0, Math.min(100, Number(payload.slice(0, sep)) || 0));
            const message = normalizeProgressMessage(payload.slice(sep + 1));
            _event.sender.send('report-progress', { percent, message });
          }
        } else {
          stderr += line + '\n';
        }
      }
    });
    child.on('close', (code) => {
      let parsed = null;
      try { parsed = JSON.parse(stdout); } catch {}
      try { fs.rmSync(jobTemp, { recursive: true, force: true }); } catch {}

      const ok = code === 0 && (!parsed || parsed.ok !== false);
      const historyRecord = {
        ...recordBase,
        finishedAt: new Date().toISOString(),
        ok,
        code,
        stdout,
        stderr,
        result: parsed,
      };
      appendHistory(historyRecord);
      resolve(historyRecord);
    });
    child.on('error', (error) => {
      try { fs.rmSync(jobTemp, { recursive: true, force: true }); } catch {}
      const historyRecord = {
        ...recordBase,
        finishedAt: new Date().toISOString(),
        ok: false,
        error: String(error),
      };
      appendHistory(historyRecord);
      resolve(historyRecord);
    });
  });
});

function historyPath() {
  return path.join(appDataDir(), 'history.json');
}

function appendHistory(record) {
  const p = historyPath();
  let rows = [];
  try { rows = JSON.parse(fs.readFileSync(p, 'utf8')); } catch {}
  rows.unshift(record);
  rows = rows.slice(0, 100);
  fs.writeFileSync(p, JSON.stringify(rows, null, 2), 'utf8');
}

ipcMain.handle('get-history', async () => {
  try { return JSON.parse(fs.readFileSync(historyPath(), 'utf8')); } catch { return []; }
});

ipcMain.handle('open-path', async (_event, targetPath) => {
  if (!isSafeOpenPath(targetPath)) return false;
  await shell.openPath(path.resolve(targetPath));
  return true;
});
