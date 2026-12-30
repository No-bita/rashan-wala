// The few Express features the server uses, so the same server code can run inside the phone.
export default function express() {
  const layers = [];
  const add = (method, path, fns, whole) => {
    const names = [], rx = path && new RegExp('^' + path.replace(/:(\w+)/g, (_, n) => (names.push(n), '([^/]+)')) + (whole ? '/?$' : '(?=/|$)'));
    for (const fn of fns) layers.push({ method, rx, names, fn, whole });
  };
  const app = { set() {}, use: (a, ...fns) => typeof a === 'string' ? add(null, a, fns, false) : add(null, null, [a, ...fns], false) };
  for (const m of ['get', 'post', 'patch', 'put', 'delete']) app[m] = (path, ...fns) => add(m.toUpperCase(), path, fns, true);
  app.handle = ({ method, url, headers, body }) => {
    const [full, search = ''] = url.split('?'); let out = null;
    const req = { method, originalUrl: url, body, ip: 'phone', query: Object.fromEntries(new URLSearchParams(search)), get: h => headers[h.toLowerCase()] };
    const res = { statusCode: 200, status(s) { res.statusCode = s; return res; }, type: () => res, set: () => res, send(text) { out = { status: res.statusCode, text }; return res; }, json: v => (out = { status: res.statusCode, text: JSON.stringify(v) }, res) };
    const next = (i, err) => {
      for (; i < layers.length; i++) {
        const { method: m, rx, names, fn, whole } = layers[i], hit = rx ? rx.exec(full) : [''];
        if (!hit || m && m !== method || (fn.length === 4) !== !!err) continue;
        req.params = Object.fromEntries(names.map((n, k) => [n, decodeURIComponent(hit[k + 1])]));
        req.path = whole ? full : full.slice(hit[0].length) || '/';
        const on = e => next(i + 1, e);
        try { return err ? fn(err, req, res, on) : fn(req, res, on); } catch (e) { return next(i + 1, e); }
      }
      if (err) throw err;
    };
    next(0); return out || { status: 404, text: '{}' };
  };
  return app;
}
express.json = () => (_req, _res, next) => next();
express.static = () => (_req, _res, next) => next();
