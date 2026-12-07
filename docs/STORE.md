# Store submission notes

What the Cocos extension store receives, and why the package looks the way it does.

## Build the upload package

```bash
npm install
npm run build:store
```

Produces `cocos-mcp-bridge-<version>.zip` in the parent directory.

## Package contents

```
cocos-mcp-bridge/
  package.json      # package_version 2, main = dist/main.js
  dist/main.js      # self-contained bundle (~2.7 MB), no runtime requires outside Node builtins
  i18n/en.js
  i18n/zh.js
  LICENSE
  README.md
  README.zh-CN.md
```

Deliberately excluded: `node_modules`, `source/`, `scripts/`, `@types/`, `.git`, `package-lock.json`.

## Why no node_modules

`dist/main.js` is produced by `tsc` followed by `scripts/bundle.js`, which inlines `express` and
`@modelcontextprotocol/sdk` into a single file. `package.json` therefore declares them under
`devDependencies` only: there is no runtime dependency to install, and the installed extension
unpacks to ~2.7 MB instead of carrying a 50 MB+ dependency tree.

`scripts/bundle.js` fails the build if `express` or the MCP SDK were not inlined, and
`scripts/pack-for-store.js` fails if the bundle still points at sibling files, so a package that
would break after installation cannot be produced silently.

## Verify before uploading

```bash
# expand the zip somewhere with no node_modules above it, then:
CC_MCP_PORT=18888 node -e "require('./dist/main.js').load()"
curl http://127.0.0.1:18888/health     # {"status":"ok",...,"auth":"none"}
curl http://127.0.0.1:18888/actions    # 57 actions
```

A `Cannot find module` error here means the bundle step was skipped — rebuild with `npm run build`.

## Checklist

- [ ] `npm run build:store` completed and the zip is ~0.5 MB
- [ ] zip has exactly one top-level folder named after `package.json` `name`
- [ ] extracted folder loads in the editor and prints the listening line
- [ ] version in `package.json` bumped (store rejects re-uploads of the same version)
- [ ] `README.md` and `README.zh-CN.md` screenshots/description match the listing text
- [ ] no `.git`, `node_modules`, TypeScript sources or dev scripts inside the zip
