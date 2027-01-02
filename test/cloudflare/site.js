// The real app on Cloudflare's local engine, plus one door for the browser checks to put sample data in. Never deployed.
import app, { Store as Real } from '../../worker/index.js';
import { cloudDb } from '../../worker/store.js';
import { fillDemo } from '../sample-data.js';
export class Store extends Real {
  fetch(request) {
    if (new URL(request.url).pathname !== '/api/fill-samples') return super.fetch(request);
    const db = cloudDb(this.ctx.storage); db.transaction(() => fillDemo(db, Date.now(), false)); return Response.json({});
  }
}
export { Vault } from '../../worker/index.js';
export default app;
