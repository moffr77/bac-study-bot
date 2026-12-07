const DB = 'YOUR_D1_DATABASE_ID';
const url = '/api/v4/accounts/YOUR_ACCOUNT_ID/d1/database/' + DB + '/query';
let last = -1, lines = [], readSum = 0, calls = 0, withPart = true;
while (true) {
  const cols = withPart ? 'rowid AS rid, n, id, data, k, ev, qt, part' : 'rowid AS rid, n, id, data, k, ev, qt';
  const r = await fetch(url, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({sql: 'SELECT ' + cols + ' FROM q WHERE rowid > ? ORDER BY rowid LIMIT 500', params: [last]})});
  const j = await r.json();
  calls++;
  if (!j.success) {
    if (withPart && /no such column/i.test(JSON.stringify(j.errors || ''))) { withPart = false; continue; }
    return {error: j.errors, calls, lines: lines.length, withPart};
  }
  const res = j.result[0];
  readSum += (res.meta && res.meta.rows_read) || 0;
  if (!res.results.length) break;
  for (const row of res.results) {
    const o = {n: row.n, id: row.id, data: row.data, k: row.k, ev: row.ev, qt: row.qt};
    if (withPart) o.part = row.part;
    lines.push(JSON.stringify(o));
    last = row.rid;
  }
}
window.__dumpText = lines.join('\n') + '\n';
return {table: 'q', rows: lines.length, calls, rowsReadReportedByD1: readSum, chars: window.__dumpText.length, withPart};
