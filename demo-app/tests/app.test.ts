import assert from 'node:assert/strict';
import { test } from 'node:test';
import { screens } from '../src/screens/index.js';
import { behaviourFor } from '../src/releases/index.js';
import { ENVIRONMENTS, type Environment } from '../src/versions.js';
import { concrete, start } from './harness.js';

const pages = screens.filter((s) => s.kind !== 'post');

test('every screen renders on every environment', async (t) => {
  for (const env of Object.keys(ENVIRONMENTS) as Environment[]) {
    const app = await start(undefined, env);
    t.after(app.close);
    const admin = await app.as('admin');
    for (const s of pages) {
      const res = await admin.call(concrete(s.path));
      assert.ok([200, 422].includes(res.status), `${env} ${s.path}: ${res.status} ${(await res.text()).match(/role="alert">([^<]*)/)?.[1] ?? ''}`);
      assert.ok([200, 422].includes((await admin.call(`/api${concrete(s.path)}`)).status), `api ${env} ${s.path}`);
    }
  }
});

test('nothing sent to the client hints at planted behaviour', async (t) => {
  const hint = /defect|\bbug|planted|seeded|inject|answer.?key|releases\/|\bR(0[1-9]|1\d|2[0-6])\b|at \w+ \(|\.ts:\d/i;
  for (const env of Object.keys(ENVIRONMENTS) as Environment[]) {
    const app = await start(behaviourFor(env), env);
    t.after(app.close);
    const admin = await app.as('admin');
    const paths = [...pages.map((s) => concrete(s.path)), ...pages.map((s) => `/api${concrete(s.path)}`), '/app.js', '/style.css', '/login', '/nope', '/api/nope', '/search?q=a'];
    for (const path of paths) {
      const body = await (await admin.call(path)).text();
      assert.doesNotMatch(body, hint, `${env} ${path}`);
    }
  }
});
