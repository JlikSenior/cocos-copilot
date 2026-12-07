/**
 * Builds the zip that is uploaded to the Cocos extension store.
 *
 * The store package must contain ONLY what the editor needs at runtime. Shipping the repository
 * as-is is what breaks review:
 *   - node_modules (~54 MB of third-party code),
 *   - TypeScript sources, dev scripts, .git, git-init-push.bat,
 *   - legacy dist/mcp/* that is not reachable from dist/main.js.
 *
 * dist/main.js is self-contained after `npm run build` (see scripts/bundle.js), so the package is
 * package.json + dist/main.js + i18n + license + readmes.
 *
 * Usage: npm run build:store     (runs tsc + bundle, then this)
 * Output: <repo parent>/cocos-mcp-bridge-<version>.zip, top-level folder = package name.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version || '0.0.0';
const outZip = path.join(path.dirname(root), `${pkg.name}-${version}.zip`);

const entry = path.join(root, 'dist', 'main.js');
if (!fs.existsSync(entry)) {
    console.error('[pack] dist/main.js missing, run `npm run build` first');
    process.exit(1);
}

// Guard: if the bundle still points at sibling files, shipping main.js alone would break it.
const bundle = fs.readFileSync(entry, 'utf8');
const siblingRequires = [
    ...new Set([...bundle.matchAll(/(?<!['"])require\("(\.{1,2}\/[^"]+)"\)/g)].map((m) => m[1])),
];
if (siblingRequires.length) {
    console.error('[pack] bundle still requires sibling files:', siblingRequires.join(', '));
    process.exit(1);
}

const INCLUDE = [
    'package.json',
    'dist/main.js',
    'i18n/en.js',
    'i18n/zh.js',
    'LICENSE',
    'README.md',
    'README.zh-CN.md',
];

const missing = INCLUDE.filter((rel) => !fs.existsSync(path.join(root, rel)));
if (missing.length) {
    console.error('[pack] missing required files:', missing.join(', '));
    process.exit(1);
}

const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'cocos-store-'));
const stageRoot = path.join(staging, pkg.name);
for (const rel of INCLUDE) {
    const dest = path.join(stageRoot, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(root, rel), dest);
}

// Sanity check: package.json must point at a file that exists inside the package.
const pkgMain = (pkg.main || 'main.js').replace(/^\.\//, '');
if (!fs.existsSync(path.join(stageRoot, pkgMain))) {
    console.error('[pack] package.json "main" points to a file not present in the package:', pkg.main);
    process.exit(1);
}

if (fs.existsSync(outZip)) fs.rmSync(outZip);
if (process.platform === 'win32') {
    execSync(
        `powershell -NoProfile -Command "Compress-Archive -Path '${stageRoot}' -DestinationPath '${outZip}' -CompressionLevel Optimal"`,
        { stdio: 'inherit' },
    );
} else {
    execSync(`cd "${staging}" && zip -qr "${outZip}" "${pkg.name}"`, { stdio: 'inherit' });
}

fs.rmSync(staging, { recursive: true, force: true });

const size = fs.statSync(outZip).size;
console.log(`[pack] ${path.basename(outZip)}  ${(size / 1024 / 1024).toFixed(2)} MB`);
console.log(`[pack] top-level folder: ${pkg.name}/`);
for (const rel of INCLUDE) console.log(`  - ${rel}`);
