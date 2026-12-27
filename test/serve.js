// Starts the real server for a test. The Cloudflare check swaps this file for cloudflare/serve.js.
import { createApp } from '../server/app.js';
export async function serve(db, options) {
  const srv = createApp(db, options).listen(0);
  await new Promise(r => srv.once('listening', r));
  return { fetch: (path, init) => fetch(`http://127.0.0.1:${srv.address().port}${path}`, init), close: () => srv.close() };
}
