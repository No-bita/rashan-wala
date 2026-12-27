import { handleAsNodeRequest } from 'cloudflare:node';
import { createApp } from '../../server/app.js';
let port = 9000;
export async function serve(db, options) {
  const at = ++port, srv = createApp(db, options).listen(at);
  return { fetch: (path, init) => handleAsNodeRequest(at, new Request('http://test' + path, init)), close: () => srv.close() };
}
