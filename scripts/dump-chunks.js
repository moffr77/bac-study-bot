const DB = 'YOUR_D1_DATABASE_ID';
const url = '/api/v4/accounts/YOUR_ACCOUNT_ID/d1/database/' + DB + '/query';
let last = -1, lines = [], readSum = 0, calls = 0, withPart = true;
while (true) {
  const cols = withPart ? 'rowid AS rid, book, page, text, sid, part' : 'rowid AS rid, book, page, text, sid';
  const r = await fetch(url, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({sql: 'SELECT ' + cols + ' FROM chunks WHERE rowid > ? ORDER BY rowid LIMIT 300', params: [last]})});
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
    const o = {book: row.book, page: row.page, text: row.text, sid: row.sid};
    if (withPart) o.part = row.part;
    lines.push(JSON.stringify(o));
    last = row.rid;
  }
}
window.__dumpText = lines.join('\n') + '\n';
return {table: 'chunks', rows: lines.length, calls, rowsReadReportedByD1: readSum, chars: window.__dumpText.length, withPart};
