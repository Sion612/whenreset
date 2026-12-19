// Optional, offline maintenance task. Inputs are saved public JSON responses,
// never browsing data, user drafts or secrets. No network is used in builds.
import { readFile, writeFile } from 'node:fs/promises';
import { readArchive, readFeed } from '../src/tool/feed';
import { bodyKey, fingerprint, type PostDates } from '../src/tool/post-index';
import { communityPost, readEmbed, tiboLink } from '../src/tool/x-post';

const paths = process.argv.slice(2);
if (!paths.length) throw Error('Supply public status, archive or X oEmbed JSON files.');
const next: PostDates = {};
async function add(id: string, text: string) {
  const key = bodyKey(text);
  if (!key) return;
  const hash = await fingerprint(key);
  next[hash] = Object.hasOwn(next,hash) && next[hash] !== id ? null : id;
}
const now = Date.now();
for (const path of paths) {
  const data = JSON.parse(await readFile(path,'utf8'));
  if (typeof data.url === 'string' && typeof data.html === 'string') {
    const link = tiboLink(data.url,now);
    const post = link && readEmbed(data,link);
    if (!post || post.partial) throw Error('Invalid or truncated public post in ' + path);
    await add(link.id,post.text);
    continue;
  }
  const feed = readFeed(data);
  const archive = readArchive(data);
  if (!feed && !archive) throw Error('Unrecognized public input in ' + path);
  for (const record of [feed?.scheduled,feed?.latest,...archive?.entries ?? []]) {
    if (!record) continue;
    const link = tiboLink(record.link,now);
    if (!link || link.id !== record.id || !communityPost(record,link)) continue;
    await add(link.id,record.text);
  }
}
const sorted = Object.fromEntries(Object.entries(next).sort(([a],[b])=>a.localeCompare(b,'en')));
const count = Object.values(sorted).filter(Boolean).length;
if (!count) throw Error('No unique posts. Keeping the existing index.');
await writeFile('src/tool/post-dates.json',JSON.stringify(sorted,null,2)+'\n');
console.log('Indexed '+count+' public post IDs. Ambiguous entries: '+(Object.keys(sorted).length-count)+'.');
