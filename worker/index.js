// Cloudflare entry. Screens are served as plain files; every /api call goes to one small server that holds all the data.
import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';
import { setUp, testing } from '../server/db.js';
import { createApp } from '../server/app.js';
import { backUp, vaultOn } from '../server/vault.js';
import { note } from '../server/faults.js';
import { cloudDb } from './store.js';

// Backups live in a store of their own, apart from the one the app uses.
export class Vault extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.kept = vaultOn(cloudDb(ctx.storage)); }
  list() { return this.kept.list(); }
  save(about, packed) { this.kept.save(about, packed); }
  read(at) { return this.kept.read(at); }
}
const vaultOf = env => { const v = () => env.VAULT.get(env.VAULT.idFromName('main'), { locationHint: 'apac' }); return { list: () => v().list(), save: (about, packed) => v().save(about, packed), read: at => v().read(at) }; };

let port = 8000; // Only a label inside this process. A restarted store takes the next one.
export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const adminCode = env.TEAM_CODE ? String(env.TEAM_CODE) : undefined; // Without one, nobody can open the team page.
    this.port = ++port;
    this.db = setUp(cloudDb(ctx.storage));
    createApp(this.db, { vault: vaultOf(env), adminCode, shopCode: env.SHOP_CODE, behindProxy: true, later: p => ctx.waitUntil(p) }).listen(this.port);
  }
  fetch(request) { return handleAsNodeRequest(this.port, request); }
  testing() { return testing(this.db); }
  async daily() {
    try { await backUp(this.db, vaultOf(this.env), Date.now(), 'daily'); } catch (e) { console.error(e); note(this.db, Date.now(), 'server', `Daily backup failed. ${e.name}: ${e.message}`, 'backup'); }
  }
}

const main = env => env.STORE.get(env.STORE.idFromName('main'), { locationHint: 'apac' });
export default {
  // Every night, at the time set in wrangler.jsonc.
  scheduled(_event, env) { return main(env).daily(); },
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    // The copies of the screens for AI tools end with the sample data.
    if (/^\/(ui(\/|$)|llms\.txt$)/.test(pathname)) return await main(env).testing() ? env.ASSETS.fetch(request) : new Response('Testing has ended.', { status: 410 });
    if (!pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    // Replaces whatever the caller claims, so login limits count the real visitor.
    const headers = new Headers(request.headers);
    headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') || 'unknown');
    return main(env).fetch(new Request(request, { headers }));
  },
};
