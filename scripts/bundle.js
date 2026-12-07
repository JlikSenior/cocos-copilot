/**
 * Bundles dist/main.js (tsc output) into a single self-contained file.
 *
 * Why: the store package must not ship node_modules. tsc leaves express / @modelcontextprotocol/sdk
 * as runtime requires, so an installed extension fails with "Cannot find module" unless the user
 * runs npm install. After this step dist/main.js contains every dependency inline and loads in
 * Cocos Creator with no node_modules folder present.
 *
 * Usage: node scripts/bundle.js   (normally chained after tsc by `npm run build`)
 */
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const entry = path.join(root, 'dist', 'main.js');
const tmp = path.join(root, 'dist', '.main.bundle.js');

if (!fs.existsSync(entry)) {
    console.error('[bundle] dist/main.js not found, run tsc first');
    process.exit(1);
}

const started = Date.now();

esbuild.buildSync({
    entryPoints: [entry],
    outfile: tmp,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    // Cocos Creator injects these into the extension sandbox at runtime.
    external: ['electron'],
    legalComments: 'none',
    logLevel: 'warning',
});

const before = fs.statSync(entry).size;
fs.renameSync(tmp, entry);
const after = fs.statSync(entry).size;

// A bundle that still requires express / the MCP SDK at runtime means bundling silently failed and
// the extension would crash on a machine without node_modules. Those two are the hard failure.
// Remaining bare requires are either optional (debug's try/catch around supports-color) or js-code
// strings emitted by ajv's standalone generator, not real load-time requires.
const source = fs.readFileSync(entry, 'utf8');
const bareRequires = [...source.matchAll(/(?<!['"])require\("([^"./][^"]*)"\)/g)]
    .map((m) => m[1])
    .filter((m) => !require('module').builtinModules.includes(m) && !m.startsWith('node:'));

const unique = [...new Set(bareRequires)];
const critical = unique.filter((m) =>
    /^(express|ws|zod|@modelcontextprotocol\/sdk|body-parser|cors|eventsource)$|^@modelcontextprotocol\//.test(m),
);
if (critical.length) {
    console.error('[bundle] critical modules were not inlined:', critical.join(', '));
    process.exit(1);
}
if (unique.length) {
    console.warn('[bundle] note: optional/late requires left unresolved:', unique.join(', '));
}

console.log(
    `[bundle] dist/main.js: ${(before / 1024).toFixed(0)} KB -> ${(after / 1024).toFixed(0)} KB, self-contained (${Date.now() - started} ms)`,
);
