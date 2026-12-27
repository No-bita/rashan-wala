// Runs the rule checks inside Cloudflare's engine, one fresh store per check.
import { DurableObject } from 'cloudflare:workers';
import { tests } from './node-test.js';
import { use } from './node-db.js';
import '../flow.test.js';
export class Store extends DurableObject {
  async fetch(request) {
    use(this.ctx.storage);
    const t = tests[Number(new URL(request.url).pathname.slice(1))];
    try { await t.fn(); return Response.json({ name: t.name, ok: true }); } catch (e) { return Response.json({ name: t.name, ok: false, error: String(e.stack || e) }); }
  }
}
export default { async fetch(request, env) {
  const path = new URL(request.url).pathname;
  return path === '/count' ? Response.json(tests.length) : env.STORE.get(env.STORE.newUniqueId()).fetch(request);
} };
