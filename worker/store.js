// Gives Cloudflare's built-in SQLite the same few calls the server uses on an ordinary computer.
export function cloudDb(storage, meter) {
  const sql = storage.sql;
  const rows = (text, a) => { const c = sql.exec(text, ...a), out = c.toArray(); if (meter) { meter.read += c.rowsRead; meter.written += c.rowsWritten; } return out; };
  return {
    exec: text => { sql.exec(text); },
    prepare: text => ({
      all: (...a) => rows(text, a),
      get: (...a) => rows(text, a)[0],
      run: (...a) => { rows(text, a); return sql.exec('SELECT last_insert_rowid() lastInsertRowid, changes() changes').one(); },
    }),
    transaction: fn => storage.transactionSync(fn),
  };
}
