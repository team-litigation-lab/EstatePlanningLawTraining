// 🧑‍💼 The staff edition's records and the trainees' never mix (worker.js, editionEnv): the same person in both has two records,
// a session of one opens nothing of the other, an admin sees the list of the card they opened, and trainees are exactly as before.
// Usage: node .github/scripts/staff-records.mjs   (from the repository root)
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const src = fs.readFileSync('worker.js', 'utf8'), pick = (re) => re.exec(src)[1];
const P = pick(/const KV_PREFIX = "([^"]+)"/), SP = pick(/STAFF_PREFIX = "([^"]+)"/), ST = pick(/STAFF_TOPIC = "([^"]+)"/), T = ST.replace(/^STAFF /, "");
const worker = (await import(pathToFileURL('worker.js').href)).default, store = new Map();
const env = { MASTER_ADMIN_PASSWORD: 'x-admin', PORTAL_SSO_SECRET: 'x-portal', ASSETS: { fetch: async () => new Response('') }, LSH_KV: {
  get: async (k) => store.get(k) ?? null, put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); },
  list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
const b64 = (b) => Buffer.from(b).toString('base64url');
const ticket = (t, key = 'x-portal') => { const p = b64(JSON.stringify({ exp: Date.now() + 2e5, j: Math.random(), ...t })); return p + '.' + crypto.createHmac('sha256', 'portal-sso:' + key).update(p).digest('base64url'); };
const call = async (path, body, tok) => { const r = await worker.fetch(new Request('https://c.test' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(body || {}) }), env, { waitUntil() {} }); return { s: r.status, j: await r.json() }; };
const who = { first: 'Jane', last: 'Doe', b: 'B100926' };
const t = (await call('/api/auth/portal', { ticket: ticket({ ...who, p: T }) })).j, s = (await call('/api/auth/portal', { ticket: ticket({ ...who, p: ST }) })).j;
assert.ok(t.token && s.token); assert.equal(t.id, s.id); const key = 'trainee:' + t.id;
assert.ok(!t.token.includes('.staff-') && s.token.split('.')[3].startsWith('staff-'));
const save = async (tok, w) => { const rec = JSON.parse((await call('/api/storage/get', { key }, tok)).j.value); rec.dayProgress = { 1: { step: w } }; assert.equal((await call('/api/storage/set', { key, value: JSON.stringify(rec) }, tok)).s, 200); };
await save(t.token, 3); await save(s.token, 9);
assert.equal(JSON.parse(store.get(P + key)).dayProgress[1].step, 3); assert.equal(JSON.parse(store.get(SP + key)).dayProgress[1].step, 9);
// a token can't be carried over by adding or dropping the mark
const [r, i, e, sig] = t.token.split('.');
assert.equal((await call('/api/storage/get', { key }, [r, i, e, 'staff-' + sig].join('.'))).s, 401);
assert.equal((await call('/api/storage/get', { key }, s.token.replace('.staff-', '.'))).s, 401);
assert.ok((await call('/api/auth/portal', { ticket: ticket({ ...who, p: ST }, 'wrong') })).s >= 400, 'a forged staff ticket');
const re = (await call('/api/auth/refresh', {}, s.token)).j.token; assert.ok(re.split('.')[3].startsWith('staff-'), 'a renewed staff session stays staff');
// attendance: trainees only
assert.notEqual((await call('/api/checkin', {}, s.token)).j.ok, true); assert.ok(![...store.keys()].some((k) => k.startsWith(SP + 'checkin')));
// an admin: each card's own people; the course links are one set
await call('/api/auth/portal', { ticket: ticket({ first: 'Only', last: 'Staff', b: 'B100926', p: ST }) });
const aT = (await call('/api/auth/portal', { ticket: ticket({ r: 'a', n: 'A', p: T }) })).j.token, aS = (await call('/api/auth/portal', { ticket: ticket({ r: 'a', n: 'A', p: ST }) })).j.token;
const list = async (tok) => JSON.stringify((await call('/api/storage/list', { prefix: 'trainee:' }, tok)).j.keys);
assert.ok(!(await list(aT)).includes('only-staff')); assert.ok((await list(aS)).includes('only-staff')); assert.ok(!(await list(aS)).includes(SP));
await call('/api/storage/set', { key: 'settings:course', value: '{"m":{"link":"z"}}' }, aT); assert.match((await call('/api/storage/get', { key: 'settings:course' }, s.token)).j.value, /z/);
// access closed in one stays open in the other
store.set(SP + 'access:blocked', JSON.stringify({ ids: { [t.id]: { why: 'offboarded' } } }));
assert.equal((await call('/api/auth/portal', { ticket: ticket({ ...who, p: ST }) })).s, 403); assert.equal((await call('/api/auth/portal', { ticket: ticket({ ...who, p: T }) })).s, 200);
assert.equal((await call('/api/storage/get', { key }, t.token)).s, 200); assert.ok((await call('/api/storage/get', { key: 'progress:' + t.id }, s.token)).s >= 401);
assert.ok([...store.keys()].every((k) => k.startsWith(P) || k.startsWith(SP)));
console.log('OK: the staff edition and the trainees keep separate records, sessions and access.');
