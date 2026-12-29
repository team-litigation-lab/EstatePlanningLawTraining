// Single sign-on, straight against worker.js (no browser): the Portal's ticket signs a trainee in and approves
// them, a ticket signed with another secret or out of date is refused with its reason, an admin ticket works once,
// a name + batch typed here is refused, a missing PORTAL_SSO_SECRET says so, and a trainee reads and writes
// only their own records (never their approval).
// Usage: node .github/scripts/sso.cjs   (run from the repository root)
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const SECRET = 'portal-test-secret';
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ticket = (t, secret = SECRET) => { const p = b64u(JSON.stringify(t)); return `${p}.${b64u(crypto.createHmac('sha256', 'portal-sso:' + secret).update(p).digest())}`; };

(async () => {
  const worker = (await import(pathToFileURL(path.join(process.cwd(), 'worker.js')).href)).default;
  const store = new Map();
  const KV = { get: async (k) => store.get(k) ?? null, put: async (k, v) => { store.set(k, String(v)); }, delete: async (k) => { store.delete(k); },
    list: async ({ prefix = '' } = {}) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
  const ASSETS = { fetch: async () => new Response('<html>APP_BUILD = "test"</html>', { headers: { 'Content-Type': 'text/html' } }) };
  const base = { LSH_KV: KV, ASSETS, MASTER_ADMIN_PASSWORD: 'admin-pass', PORTAL_SSO_SECRET: SECRET };
  const call = async (env, p, body, tok) => {
    const r = await worker.fetch(new Request('http://x' + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: JSON.stringify(body || {}) }), env);
    return { status: r.status, j: await r.json() };
  };
  const exp = () => Date.now() + 5 * 60 * 1000;

  let r = await call(base, '/api/auth/status');
  assert.deepEqual(r.j, { secure: true, portalOnly: true, portalSecret: true });

  r = await call(base, '/api/auth/portal', { ticket: ticket({ first: 'Jane', last: 'Doe', b: 'B100926', exp: exp() }) });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  assert.equal(r.j.id, 'jane-doe--b100926');
  const tTok = r.j.token;
  const rec = JSON.parse(store.get('ep:trainee:jane-doe--b100926'));
  assert.equal(rec.approved, true, 'a trainee the Portal signs in is approved here');
  assert.ok([...store.keys()].every((k) => k.startsWith('ep:')), 'every key is under ep:');

  r = await call(base, '/api/auth/portal', { ticket: ticket({ first: 'Jane', last: 'Doe', b: 'B100926', exp: exp() }, 'other') });
  assert.equal(r.status, 401); assert.equal(r.j.code, 'signature');
  r = await call(base, '/api/auth/portal', { ticket: ticket({ first: 'Jane', last: 'Doe', b: 'B100926', exp: Date.now() - 1 }) });
  assert.equal(r.status, 401); assert.equal(r.j.code, 'expired');

  const aT = ticket({ r: 'a', n: 'Trainer', exp: exp() });
  r = await call(base, '/api/auth/portal', { ticket: aT });
  assert.equal(r.j.admin, true); const aTok = r.j.token;
  r = await call(base, '/api/auth/portal', { ticket: aT });
  assert.equal(r.status, 401); assert.equal(r.j.code, 'used', 'an admin ticket works once');

  // The Portal's contract (COURSE-PROGRAMS.md): a trainee ticket works once, a ticket made for another program is refused,
  // and a trainee on access:blocked is signed in no more and leaves every list.
  const tT = ticket({ first: 'Sam', last: 'Lee', b: 'B100926', p: 'ESTATE PLANNING', exp: exp() });
  r = await call(base, '/api/auth/portal', { ticket: tT }); assert.equal(r.status, 200, JSON.stringify(r.j));
  r = await call(base, '/api/auth/portal', { ticket: tT }); assert.equal(r.j.code, 'used', 'a trainee ticket works once');
  r = await call(base, '/api/auth/portal', { ticket: ticket({ first: 'Sam', last: 'Lee', b: 'B100926', p: 'HEALTH SUBRO', exp: exp() }) });
  assert.equal(r.status, 401); assert.equal(r.j.code, 'audience', 'a ticket for another program is refused');
  r = await call(Object.assign({}, base, { SSO_REQUIRE_AUDIENCE: '1' }), '/api/auth/portal', { ticket: ticket({ first: 'Sam', last: 'Lee', b: 'B100926', exp: exp() }) });
  assert.equal(r.j.code, 'audience', 'SSO_REQUIRE_AUDIENCE=1 refuses a ticket with no audience');
  store.set('ep:access:blocked', JSON.stringify({ ids: { 'sam-lee--b100926': { why: 'offboarded' } } }));
  r = await call(base, '/api/auth/portal', { ticket: ticket({ first: 'Sam', last: 'Lee', b: 'B100926', p: 'ESTATE PLANNING', exp: exp() }) });
  assert.equal(r.status, 403); assert.equal(r.j.code, 'access-offboarded', 'a blocked trainee is refused');
  r = await call(base, '/api/storage/list', { prefix: 'trainee:' }, aTok);
  assert.ok(!JSON.stringify(r.j).includes('sam-lee--b100926'), 'a blocked trainee leaves the lists');
  store.delete('ep:access:blocked');

  r = await call(base, '/api/auth/trainee', { name: 'Jane Doe', batch: 'B100926' });
  assert.equal(r.status, 403); assert.equal(r.j.error, 'portal-required');

  r = await call(Object.assign({}, base, { PORTAL_SSO_SECRET: '' }), '/api/auth/portal', { ticket: 'x.y' });
  assert.equal(r.status, 503); assert.equal(r.j.code, 'portal-secret-missing');

  r = await call(base, '/api/auth/admin', { passphrase: 'wrong' }); assert.equal(r.status, 401);
  r = await call(base, '/api/auth/admin', { passphrase: ' admin-pass ' }); assert.equal(r.status, 200);

  // A trainee writes their own progress but never their approval, and reads no one else's record.
  const mine = Object.assign({}, rec, { approved: false, archived: false, dayProgress: { 1: { deck: true, video: true, done: true } } });
  r = await call(base, '/api/storage/set', { key: 'trainee:jane-doe--b100926', value: JSON.stringify(mine) }, tTok);
  assert.equal(r.status, 200);
  const after = JSON.parse(store.get('ep:trainee:jane-doe--b100926'));
  assert.equal(after.approved, true); assert.equal(after.dayProgress[1].done, true);
  r = await call(base, '/api/storage/get', { key: 'trainee:someone-else--b100926' }, tTok); assert.equal(r.status, 403);
  r = await call(base, '/api/storage/set', { key: 'settings:course', value: '{}' }, tTok); assert.equal(r.status, 403);
  r = await call(base, '/api/storage/list', { prefix: 'trainee:' }, tTok); assert.deepEqual(r.j.keys, []);
  r = await call(base, '/api/storage/list', { prefix: 'trainee:' }, aTok); assert.deepEqual(r.j.keys, ['trainee:jane-doe--b100926']);
  r = await call(base, '/api/storage/get', { key: 'trainee:jane-doe--b100926' }); assert.equal(r.status, 401);

  // The Lien Desk: a trainer writes a trainee's case assignment and executed release; the trainee reads only their own.
  r = await call(base, '/api/storage/set', { key: 'assign:jane-doe--b100926', value: JSON.stringify({ caseId: 'miller' }) }, aTok); assert.equal(r.status, 200);
  r = await call(base, '/api/storage/get', { key: 'assign:jane-doe--b100926' }, tTok); assert.equal(JSON.parse(r.j.value).caseId, 'miller');
  r = await call(base, '/api/storage/get', { key: 'assign:someone-else--b100926' }, tTok); assert.equal(r.status, 403);
  r = await call(base, '/api/storage/set', { key: 'assign:jane-doe--b100926', value: '{"caseId":"other"}' }, tTok); assert.equal(r.status, 403, 'a trainee cannot pick their own case');
  r = await call(base, '/api/storage/set', { key: 'release:jane-doe--b100926', value: '{}' }, tTok); assert.equal(r.status, 403, 'a trainee cannot upload an executed release');
  r = await call(base, '/api/storage/get', { key: 'release:jane-doe--b100926' }, tTok); assert.equal(r.status, 200);
  r = await call(base, '/api/checkin', { training: 'Estate Planning Law Training' }, tTok);
  assert.equal(r.j.ok, true);
  // 🔓 A trainee is never signed out for being idle (a 30-day token, renewed while they use the course); an admin's sign-in lasts
  // until 8 hours with no activity: 7 hours old still works and is renewed by /api/auth/refresh, 9 hours idle is signed out.
  {
    const realNow = Date.now, t0 = realNow(), at = (h) => { Date.now = () => t0 + h * 3600 * 1000; };
    try {
      const own = (tok) => call(base, '/api/storage/get', { key: 'trainee:jane-doe--b100926' }, tok);
      at(7); assert.equal((await own(tTok)).status, 200, 'a trainee 7 hours idle is still signed in');
      r = await call(base, '/api/storage/list', { prefix: 'trainee:' }, aTok); assert.equal(r.status, 200, 'an admin 7 hours idle is still signed in');
      r = await call(base, '/api/auth/refresh', {}, tTok); assert.equal(r.status, 200); const tTok2 = r.j.token;
      r = await call(base, '/api/auth/refresh', {}, aTok); assert.equal(r.status, 200); const aTok2 = r.j.token;
      at(9);
      assert.equal((await own(tTok)).status, 200, 'a trainee 9 hours idle is still signed in');
      r = await call(base, '/api/storage/list', { prefix: 'trainee:' }, aTok); assert.equal(r.status, 401, 'an admin 9 hours idle is signed out');
      r = await call(base, '/api/auth/refresh', {}, aTok); assert.equal(r.status, 401, 'a token idle 9 hours cannot be renewed');
      assert.equal((await own(tTok2)).status, 200, 'a trainee active at hour 7 is still signed in at hour 9');
      r = await call(base, '/api/storage/list', { prefix: 'trainee:' }, aTok2); assert.equal(r.status, 200, 'an admin active at hour 7 is still signed in at hour 9');
      at(7 + 9); r = await call(base, '/api/storage/list', { prefix: 'trainee:' }, aTok2); assert.equal(r.status, 401, 'an admin is signed out 9 hours after the last renewal');
      at(29 * 24); assert.equal((await own(tTok)).status, 200, 'a trainee 29 days idle is still signed in');
      at(7 + 30 * 24 - 1); assert.equal((await own(tTok2)).status, 200, "a trainee's renewed sign-in lasts 30 days from the renewal");
      at(7 + 30 * 24 + 1); assert.equal((await own(tTok2)).status, 401, 'a token over 30 days old is refused');
    } finally { Date.now = realNow; }
  }
  // 🔓 the page's side (index.html renewSession): each sign-in is renewed when its last renewal is over 5 minutes old, against its own
  // length (a trainee's 30 days, an admin's 8 hours), so a fresh one isn't renewed again every minute; an admin's that ran out signs out.
  {
    const vm = require('node:vm'), html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../index.html'), 'utf8');
    const from = html.indexOf('const SESSION_IDLE_MS'), to = html.indexOf('setInterval(renewSession');
    assert.ok(from > 0 && to > from, 'renewSession is in index.html');
    const H = 3600e3, tok = (role, left) => `${role}.x.${Date.now() + left}.sig`, asked = []; let out = 0;
    const sb = { state: { secure: true }, window: {}, Date, Number, String, logout: async () => { out++; }, setAdminToken: (t) => { sb.state.adminToken = t; }, setTraineeToken: (t) => { sb.state.authToken = t; },
      fetch: async (u, o) => { const role = o.headers.Authorization[7]; asked.push(role); return { status: 200, json: async () => ({ token: tok(role, role === 't' ? 720 * H : 8 * H) }) }; } };
    vm.createContext(sb); vm.runInContext(html.slice(from, to) + ';this.renewSession = renewSession;', sb);
    const run = async (a, t) => { asked.length = 0; sb.state.adminToken = a; sb.state.authToken = t; await sb.renewSession(); return asked.join(''); };
    assert.equal(await run('', tok('t', 720 * H - 60e3)), '', "a trainee's sign-in renewed a minute ago isn't renewed again");
    assert.equal(await run('', tok('t', 720 * H - 6 * 60e3)), 't', "a trainee's sign-in renewed 6 minutes ago is renewed");
    assert.equal(await run('', tok('t', 7 * H)), 't', "a trainee's 8-hour sign-in from before is swapped for a 30-day one");
    assert.equal(await run(tok('a', 8 * H - 60e3), ''), '', "an admin's sign-in renewed a minute ago isn't renewed again");
    assert.equal(await run(tok('a', 7 * H), ''), 'a', "an admin's sign-in an hour old is renewed");
    assert.equal(out, 0); await run(tok('a', -H), ''); assert.equal(out, 1, "an admin's sign-in that ran out signs out");
  }
  console.log('OK: single sign-on and storage rules hold.');
})().catch((e) => { console.error(e); process.exit(1); });
