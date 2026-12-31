// Cloudflare entry. Screens are served as plain files; every /api call goes to one small server that holds all the data.
import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';
import { setUp } from '../server/db.js';
import { createApp } from '../server/app.js';
import { cloudDb } from './store.js';

let port = 8000; // Only a label inside this process. A restarted store takes the next one.
export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const adminCode = env.TEAM_CODE ? String(env.TEAM_CODE) : undefined; // Without one, nobody can open the team page.
    this.port = ++port;
    createApp(setUp(cloudDb(ctx.storage)), { adminCode, shopCode: env.SHOP_CODE, behindProxy: true, later: p => ctx.waitUntil(p) }).listen(this.port);
  }
  fetch(request) { return handleAsNodeRequest(this.port, request); }
}

export default {
  fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    // Replaces whatever the caller claims, so login limits count the real visitor.
    const headers = new Headers(request.headers);
    headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') || 'unknown');
    return env.STORE.get(env.STORE.idFromName('main'), { locationHint: 'apac' }).fetch(new Request(request, { headers }));
  },
};
