// Tauri refuses to build when a JavaScript package and its Rust crate are on different
// major.minor versions (e.g. @tauri-apps/api 2.13 with the tauri crate 2.12). Dependabot updates
// the two sides separately, so check it on every PR instead of finding out in the release build.
// Run by `bun run check:rust` (CI runs it after installing the JavaScript packages).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const lock = readFileSync(join(root, 'src-tauri/Cargo.lock'), 'utf8');

/** Crate versions from Cargo.lock (the first entry for each name). */
const crates = new Map();
for (const [, name, version] of lock.matchAll(
  /\[\[package\]\]\nname = "([^"]+)"\nversion = "([^"]+)"/g,
)) {
  if (!crates.has(name)) crates.set(name, version);
}

const majorMinor = (v) => v.split('.').slice(0, 2).join('.');
const scope = join(root, 'node_modules/@tauri-apps');
if (!existsSync(scope)) {
  console.error('JavaScript packages aren’t installed: run `bun install` first.');
  process.exit(1);
}

const mismatches = [];
for (const pkg of readdirSync(scope)) {
  // The CLI has its own versioning; everything else pairs with a crate.
  if (pkg === 'cli' || pkg.startsWith('cli-')) continue;
  const crate = pkg === 'api' ? 'tauri' : pkg.startsWith('plugin-') ? `tauri-${pkg}` : null;
  const crateVersion = crate && crates.get(crate);
  if (!crateVersion) continue;
  const { version } = JSON.parse(readFileSync(join(scope, pkg, 'package.json'), 'utf8'));
  if (majorMinor(version) !== majorMinor(crateVersion)) {
    mismatches.push(`  @tauri-apps/${pkg} ${version}  vs  ${crate} ${crateVersion}`);
  }
}

if (mismatches.length > 0) {
  console.error(
    [
      'Tauri JavaScript packages and Rust crates are on different versions; the release build would fail:',
      ...mismatches,
      'Update the crates (cargo update --manifest-path src-tauri/Cargo.toml -p <crate>) or the packages so major.minor match.',
    ].join('\n'),
  );
  process.exit(1);
}
console.log('Tauri JavaScript packages and Rust crates match.');
