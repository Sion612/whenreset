import { expect, it } from 'vitest';
import { bodyKey, findBody, fingerprint } from '../../src/tool/post-index';
import dates from '../../src/tool/post-dates.json';
import { postStub } from '../fixtures/public-post';

const now = Date.parse('2026-12-19T20:48:00Z');
const a = postStub('2026-12-15T06:45:30.000Z',3);
const b = postStub('2026-12-17T09:15:00.000Z',2);
const body = 'A new livestream at 11am PST. Faster rendering.';

it('keys normalize whitespace, case and trailing short links without accepting fragments or other URLs',()=>{
  expect(bodyKey('  A NEW livestream\n at 11am PST.  Faster rendering. https://t.co/abc')).toBe(bodyKey(body));
  for(const raw of ['11am PST', 'Livestream at 11am PST.', body+' '+a.url, a.url, 'A'.repeat(2001)]) expect(bodyKey(raw)).toBe('');
  expect(bodyKey(body.replace('11am','1am'))).not.toBe(bodyKey(body));
});

it('the snapshot only contains normalized digests and public numeric IDs or a duplicate marker',()=>{
  expect(Object.keys(dates).length).toBeGreaterThan(1);
  for (const [key,value] of Object.entries(dates)) {
    expect(key).toMatch(/^[\da-f]{64}$/);
    if (value!==null) expect(value).toMatch(/^[1-9]\d{16,18}$/);
  }
});

it('the ID supplies a publication instant, never a stored event date',async()=>{
  const key=bodyKey(body);
  const index={[await fingerprint(key)]:a.id};
  const link=await findBody(key,now,[],index);
  expect(link?.url).toBe(a.url);
  expect(link?.time.toString()).toBe(a.instant);
  expect(await findBody(bodyKey(body.slice(0,-1)),now,[],index)).toBeNull();
  expect(await findBody(key,now-86_400_000*7,[],index)).toBeNull();
});

it('multiple distinct dates for identical wording require a permalink',async()=>{
  const key=bodyKey(body);
  const hash=await fingerprint(key);
  expect((await findBody(key,now,[a.id],{}))?.url).toBe(a.url);
  expect((await findBody(key,now,[a.id],{[hash]:a.id}))?.url).toBe(a.url);
  expect(await findBody(key,now,[a.id],{[hash]:b.id})).toBeNull();
  expect(await findBody(key,now,[a.id,b.id],{})).toBeNull();
  expect(await findBody(key,now,[a.id],{[hash]:null})).toBeNull();
});
