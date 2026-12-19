import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { unzipSync, zipSync } from 'fflate';

const read = file => readFile(file, 'utf8');
const pkg = JSON.parse(await read('package.json'));
const manifest = JSON.parse(await read('manifest.json'));
assert.equal(manifest.version_name, pkg.version);
assert.equal(manifest.manifest_version, 3);
assert.deepEqual(manifest.permissions, ['storage']);
assert.deepEqual(manifest.content_scripts, [{
  matches: ['https://chatgpt.com/*'], run_at: 'document_idle',
  all_frames: false, js: ['content.js'], css: ['labels.css'],
}]);
for (const key of ['host_permissions', 'optional_permissions',
  'background', 'externally_connectable', 'web_accessible_resources']) assert(!(key in manifest));

assert.deepEqual(manifest.optional_host_permissions, ['https://tibo.cc/*']);
const postPaths = ' https://publish.x.com/oembed https://api.fxtwitter.com/2/status/';
const hosts = 'https://tibo.cc/api/v1/status https://tibo.cc/api/v1/resets' + postPaths;
assert(manifest.content_security_policy.extension_pages.includes("connect-src " + hosts + ";"));

const copies = {
  'manifest.json': 'manifest.json',
  'labels.css': 'src/content/labels.css',
  'options.html': 'src/options/options.html',
  'options.css': 'src/options/options.css',
  'tool.html': 'src/tool/tool.html',
  LICENSE: 'LICENSE',
};
for (const file of Object.values(manifest.icons)) copies[file] = `assets/${file}`;
for (const [name, source] of Object.entries(copies)) await copyFile(source, 'dist/' + name);
const template = await read('dist/tool.html');
assert(template.includes('__PREVIEW__'));
await writeFile('dist/tool.html', template.replace('__PREVIEW__',pkg.version));

const names = ['@js-temporal/polyfill', 'jsbi'];
const notices = await Promise.all(names.map(async name => {
  const base = 'node_modules/' + name;
  const { version, license } = JSON.parse(await read(base + '/package.json'));
  const text = await read(base + '/LICENSE');
  return `${name} ${version} (${license})\n\n${text.trim()}\n`;
}));
const notice = notices.join('\n' + '-'.repeat(72) + '\n\n');
await writeFile('dist/THIRD_PARTY_NOTICES.txt', notice);
await writeFile('preview/THIRD_PARTY_NOTICES.txt', notice);
await copyFile('LICENSE', 'preview/LICENSE');
await copyFile('assets/icon128.png', 'preview/icon128.png');

// The extension uses packaged external code. Standalone copies use CSP hashes
// over the exact inline bytes. The strict offline build omits the network module.
const icon = (await readFile('dist/icon128.png')).toString('base64');
const digest = text => createHash('sha256').update(text).digest('base64');
const escapeText = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const licenses = escapeText(await read('LICENSE') + '\n' + notice);
const files = [...Object.keys(copies), 'THIRD_PARTY_NOTICES.txt', 'content.js', 'options.js', 'tool.js', 'tool.css'].sort();
assert.deepEqual((await readdir('dist')).sort(), files, 'Unexpected file in extension');
await mkdir('artifacts', { recursive: true });

async function pack(offline) {
  const suffix = offline ? '-offline' : '';
  const toolDir = offline ? 'node_modules/.vite/whenreset-offline' : 'dist';
  const js = await read(toolDir + '/tool.js');
  const css = await read(toolDir + '/tool.css');
  assert.doesNotMatch(js, /<\/script/i);
  assert.doesNotMatch(css, /<\/style/i);
  const allowed = offline ? "'none'" : 'https://codex-resets.com/api/v1/status https://codex-resets.com/api/v1/resets' + postPaths;
  const csp = `default-src 'none'; script-src 'sha256-${digest(js)}'; style-src 'sha256-${digest(css)}'; img-src data:; connect-src ${allowed}; form-action 'none'; base-uri 'none'`;
  const portable = (await read('dist/tool.html'))
    .replace('<meta charset="utf-8">', match => `${match}\n  <meta http-equiv="Content-Security-Policy" content="${csp}">`)
    .replaceAll('icon128.png', 'data:image/png;base64,' + icon)
    .replace('<link rel="stylesheet" href="tool.css">', () => `<style>${css}</style>`)
    .replace('<script defer src="tool.js"></script>', '')
    .replace('</body>', () => `<template id="licenses">${licenses}</template>\n<script>${js}</script>\n</body>`);
  assert(!portable.includes('src="tool.js"') && portable.includes(js) && portable.includes(css));

  const metadata = structuredClone(manifest);
  if (offline) {
    delete metadata.optional_host_permissions;
    metadata.name = 'WhenReset Offline';
    metadata.description = 'Offline local times and countdowns for Codex usage notices.';
    metadata.content_security_policy.extension_pages =
      metadata.content_security_policy.extension_pages.replace(hosts, "'none'");
  }

  const entries = {};
  for (const name of files) {
    let data = await readFile((/^tool\.(js|css)$/.test(name) ? toolDir : 'dist') + '/' + name);
    if (name === 'manifest.json' && offline) data = Buffer.from(JSON.stringify(metadata, null, 2));
    if (/\.(json|css|js|html)$/.test(name)) {
      const code = data.toString();
      assert.doesNotMatch(code, /127\.0\.0\.1|localhost|\.test\b(?=[:\/"'])|demo\.js|https?:\/\/[^\s"']+\.invalid/);
      assert.doesNotMatch(code, /\b(XMLHttpRequest|WebSocket|sendBeacon|eval|importScripts)\s*\(/);
      if (offline || name !== 'tool.js') assert.doesNotMatch(code, /\bfetch\s*\(/);
      if (offline || !['manifest.json','tool.js'].includes(name)) assert.doesNotMatch(code, /tibo\.cc|codex-resets\.com|publish\.x\.com|api\.fxtwitter\.com/);
      if (!offline && name === 'tool.js') assert.equal(code.match(/\bfetch\s*\(/g)?.length, 1);
    }
    entries[name] = data;
  }
  const bytes = zipSync(entries, { level: 9, mtime: new Date(2000, 0, 1) });
  const unpacked = unzipSync(bytes);
  assert.deepEqual(Object.keys(unpacked).sort(), files);
  for (const [name, data] of Object.entries(entries)) assert(data.equals(unpacked[name]));
  const file = `whenreset-${pkg.version}${suffix}.zip`;
  const hash = createHash('sha256').update(bytes).digest('hex');
  await writeFile('artifacts/' + file, bytes);
  await writeFile('artifacts/' + file + '.sha256', `${hash}  ${file}\n`);
  await writeFile('WhenReset' + suffix + '.html', portable);
  console.log(`Verified ${files.length} files, ${bytes.length} bytes. SHA-256  ${hash}  ${file}`);
}

await pack(false);
await pack(true);
