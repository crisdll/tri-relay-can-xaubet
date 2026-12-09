const TZ = 'Europe/Madrid';
const LIMIT = 10;
const HEADERS = ['Nom', 'Cognoms', 'Soci de Can Xaubet', 'Run 19:40', 'Estat', 'Dilluns', 'Inscrit el', 'Baixa el', 'Ordre', 'ID', 'Clau de gestió'];
const FIRST_ROW = 6;
class AppError extends Error {}

function response_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return response_({ ok: true, service: 'Tri Relay · Can Xaubet', version: 2 }); }
function doPost(e) {
  let lock;
  try {
    const raw = e && e.postData && e.postData.contents;
    if (!raw || raw.length > 4096) throw new AppError('Petició no vàlida.');
    let input;
    try { input = JSON.parse(raw); } catch (_) { throw new AppError('Petició no vàlida.'); }
    if (!input || Array.isArray(input) || !['list', 'join', 'cancel'].includes(input.action)) throw new AppError('Acció no vàlida.');
    lock = LockService.getScriptLock();
    if (!lock.tryLock(15000)) { lock = null; throw new AppError('Hi ha algú desant canvis. Torna-ho a provar.'); }
    const now = new Date();
    const week = weekInfo_(now);
    const sheet = currentSheet_(week);
    const records = readRecords_(sheet);
    const result = act_(input, now, records);
    // També recalcula l’ordre de reserves si algú ha editat el full directament.
    writeRecords_(sheet, records);
    updateHeading_(sheet, week, records);
    SpreadsheetApp.flush();
    return response_(Object.assign({ ok: true, version: 2 }, result));
  } catch (error) {
    if (!(error instanceof AppError)) console.error('Can Xaubet: error intern.');
    return response_({ ok: false, error: error instanceof AppError ? error.message : 'No hem pogut accedir a la llista. Torna-ho a provar.' });
  } finally { if (lock) lock.releaseLock(); }
}

function addDays_(key, count) {
  const date = new Date(key + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
function weekInfo_(now) {
  const local = Utilities.formatDate(now, TZ, 'yyyy-MM-dd HH:mm');
  const today = local.slice(0, 10);
  const day = new Date(today + 'T12:00:00Z').getUTCDay();
  const monday = addDays_(today, (8 - day) % 7);
  const opens = addDays_(monday, -1);
  const phase = today < opens ? 'waiting' : today === monday && local.slice(11) >= '12:00' ? 'closed' : 'open';
  return { monday: monday, opens: opens, closes: monday + 'T12:00', phase: phase, timezone: TZ };
}
function clean_(value, max) {
  if (typeof value !== 'string') throw new AppError('Escriu el nom i els cognoms.');
  const text = value.trim().replace(/\s+/g, ' ');
  if (!text || text.length > max || /[\u0000-\u001f\u007f]/.test(text)) throw new AppError('Revisa el nom i els cognoms.');
  return text;
}
function key_(value) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('ca').replace(/\s+/g, ' ').trim(); }
function hash_(token) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8).map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}
function classified_(records) {
  let places = 0, reserve = 0;
  return records.slice().sort(function (a, b) { return a.order - b.order; }).map(function (record) {
    let state = 'cancelled', position = null;
    if (!record.cancelledAt) {
      if (record.member) state = 'confirmed';
      else if (places < LIMIT) { places++; state = 'confirmed'; }
      else { reserve++; state = 'reserve'; position = reserve; }
    }
    return Object.assign({}, record, { state: state, position: position });
  });
}
function snapshot_(week, records) {
  const active = classified_(records).filter(function (r) { return r.state !== 'cancelled'; });
  return {
    week: week,
    limit: LIMIT,
    totals: {
      nonMembers: active.filter(function (r) { return !r.member && r.state === 'confirmed'; }).length,
      members: active.filter(function (r) { return r.member; }).length,
      reserves: active.filter(function (r) { return r.state === 'reserve'; }).length,
      run: active.filter(function (r) { return r.run && r.state === 'confirmed'; }).length
    },
    people: active.map(function (r) { return { id: r.id, firstName: r.firstName, lastName: r.lastName, member: r.member, run: r.run, state: r.state, position: r.position, order: r.order }; })
  };
}
function act_(input, now, records) {
  const week = weekInfo_(now);
  if (input.action === 'list') return snapshot_(week, records);
  if (input.week !== week.monday) throw new AppError('Ha canviat la setmana. Actualitza la llista abans de continuar.');
  if (input.action === 'join') {
    if (week.phase !== 'open') throw new AppError(week.phase === 'closed' ? 'Les inscripcions s’han tancat dilluns a les 12:00.' : 'Les inscripcions s’obren diumenge.');
    const firstName = clean_(input.firstName, 60), lastName = clean_(input.lastName, 100);
    if (typeof input.member !== 'boolean' || typeof input.run !== 'boolean') throw new AppError('Indica si ets soci i si vindràs al run de les 19:40.');
    const duplicate = records.find(function (r) { return !r.cancelledAt && key_(r.firstName) === key_(firstName) && key_(r.lastName) === key_(lastName); });
    if (duplicate) return Object.assign(snapshot_(week, records), { existing: true, joinedId: duplicate.id, owned: typeof input.token === 'string' && input.token.length <= 100 && hash_(input.token) === duplicate.tokenHash });
    // La clau s’envia des del navegador: un reintent conserva la possibilitat de donar-se de baixa.
    if (typeof input.token !== 'string' || !/^[a-zA-Z0-9_-]{32,100}$/.test(input.token)) throw new AppError('Actualitza l’app i torna-ho a provar.');
    const record = {
      id: Utilities.getUuid(), week: week.monday, firstName: firstName, lastName: lastName,
      member: input.member, run: input.run, createdAt: Utilities.formatDate(now, TZ, 'dd/MM/yyyy HH:mm:ss'), cancelledAt: '',
      order: records.reduce(function (max, r) { return Math.max(max, r.order); }, 0) + 1,
      tokenHash: hash_(input.token)
    };
    records.push(record);
    return Object.assign(snapshot_(week, records), { joinedId: record.id, existing: false });
  }
  if (input.action === 'cancel') {
    const record = records.find(function (r) { return r.id === input.id; });
    if (!record || typeof input.token !== 'string' || input.token.length > 100 || hash_(input.token) !== record.tokenHash) throw new AppError('No hem pogut validar la baixa. Obre l’app des del navegador on et vas apuntar.');
    if (!record.cancelledAt) record.cancelledAt = Utilities.formatDate(now, TZ, 'dd/MM/yyyy HH:mm:ss');
    return Object.assign(snapshot_(week, records), { cancelledId: record.id });
  }
  throw new AppError('Acció no vàlida.');
}

function book_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new AppError('Falta preparar el full de càlcul.');
  return SpreadsheetApp.openById(id);
}
function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SPREADSHEET_ID')) {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (!active) throw new AppError('Obre Apps Script des d’Extensions al nou full i executa setup.');
    props.setProperty('SPREADSHEET_ID', active.getId());
  }
  const book = book_();
  prepareSheet_(book, 'Llista actual');
  prepareSheet_(book, 'Històric');
  currentSheet_(weekInfo_(new Date()));
  console.log('OBRE AQUEST FULL: ' + book.getUrl());
}
function prepareSheet_(book, name) {
  let sheet = book.getSheetByName(name);
  if (!sheet) sheet = book.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, 8).merge().setValue(name === 'Històric' ? 'TRI RELAY · HISTÒRIC D’ENTRENAMENTS' : 'TRI RELAY · CAN XAUBET');
    sheet.getRange(2, 1, 1, 8).merge();
    sheet.getRange(3, 1, 1, 8).merge();
    literalRows_(sheet, 5, [HEADERS]);
    sheet.setFrozenRows(5);
    sheet.getRange(1, 1, 3, 8).setFontFamily('Arial').setFontSize(11);
    sheet.getRange(1, 1, 1, 8).setFontWeight('bold').setFontSize(15).setFontColor('#ffffff').setBackground('#c91e35');
    sheet.getRange(5, 1, 1, HEADERS.length).setFontWeight('bold').setFontColor('#ffffff').setBackground('#29252a');
    sheet.setColumnWidth(1, 130); sheet.setColumnWidth(2, 170); sheet.setColumnWidth(3, 160);
    sheet.setColumnWidths(4, 3, 120); sheet.setColumnWidths(7, 2, 170);
    sheet.hideColumns(10, 2);
  }
  if (sheet.getRange(5, 1, 1, HEADERS.length).getValues()[0].join('|') !== HEADERS.join('|')) throw new AppError('Conserva les capçaleres de la fila 5 del full.');
  return sheet;
}
function literalRows_(sheet, row, values) {
  if (!values.length) return;
  // Text literal, inclosos noms que comencen per =: mai s’executen com a fórmules.
  const rich = values.map(function (cells) { return cells.map(function (cell) { return SpreadsheetApp.newRichTextValue().setText(String(cell)).build(); }); });
  sheet.getRange(row, 1, values.length, values[0].length).setNumberFormat('@').setRichTextValues(rich);
}
function validDay_(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(text + 'T12:00:00Z');
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}
function dateCell_(value, timezone, timestamp) {
  const format = timestamp ? 'dd/MM/yyyy HH:mm:ss' : 'yyyy-MM-dd';
  // Sheets pot retornar un Date encara que s’hi hagués escrit text.
  if (Object.prototype.toString.call(value) === '[object Date]') {
    if (isNaN(value.getTime())) throw new AppError('Hi ha una data no vàlida al full.');
    return Utilities.formatDate(value, timezone, format);
  }
  const text = String(value === null || value === undefined ? '' : value).trim();
  if (!text && timestamp) return '';
  if (!timestamp && validDay_(text)) return text;
  const local = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{2}):(\d{2}):(\d{2}))?$/);
  if (local) {
    const day = local[3] + '-' + ('0' + local[2]).slice(-2) + '-' + ('0' + local[1]).slice(-2);
    if (validDay_(day) && (!timestamp || local[4] && Number(local[4]) < 24 && Number(local[5]) < 60 && Number(local[6]) < 60)) {
      return timestamp ? ('0' + local[1]).slice(-2) + '/' + ('0' + local[2]).slice(-2) + '/' + local[3] + ' ' + local[4] + ':' + local[5] + ':' + local[6] : day;
    }
  }
  // Recupera el text generat per String(Date) en la versió anterior.
  // Elimina el nom traduït de la zona; GMT+0100 ja n’indica el desplaçament.
  const nativeText = text.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) [A-Z][a-z]{2} \d{1,2} \d{4} \d{2}:\d{2}:\d{2} GMT[+-]\d{4}$/.test(nativeText)) {
    const date = new Date(nativeText);
    if (!isNaN(date.getTime())) return Utilities.formatDate(date, timezone, format);
  }
  throw new AppError('Revisa la data de la columna «' + (timestamp ? 'Inscrit el / Baixa el' : 'Dilluns') + '». No s’ha esborrat cap inscripció.');
}
function rawRows_(sheet) {
  const count = sheet.getLastRow() - FIRST_ROW + 1;
  if (count <= 0) return [];
  const timezone = sheet.getParent().getSpreadsheetTimeZone();
  return sheet.getRange(FIRST_ROW, 1, count, HEADERS.length).getValues().filter(function (r) { return r[9]; }).map(function (row) {
    const normalized = row.slice();
    normalized[5] = dateCell_(row[5], timezone, false);
    normalized[6] = dateCell_(row[6], timezone, true);
    normalized[7] = dateCell_(row[7], timezone, true);
    return normalized;
  });
}
function currentSheet_(week) {
  const book = book_();
  const sheet = prepareSheet_(book, 'Llista actual');
  const rows = rawRows_(sheet);
  const old = rows.filter(function (row) { return String(row[5]) < week.monday; });
  if (old.length) {
    const history = prepareSheet_(book, 'Històric');
    const ids = new Set(rawRows_(history).map(function (row) { return String(row[9]); }));
    const unique = old.filter(function (row) { return !ids.has(String(row[9])); });
    literalRows_(history, Math.max(FIRST_ROW, history.getLastRow() + 1), unique);
    SpreadsheetApp.flush();
    // Si l’arxivament es reintenta, els ID eviten duplicar l’històric.
    sheet.getRange(FIRST_ROW, 1, sheet.getLastRow() - FIRST_ROW + 1, HEADERS.length).clearContent();
    literalRows_(sheet, FIRST_ROW, rows.filter(function (row) { return String(row[5]) >= week.monday; }));
  }
  return sheet;
}
function readRecords_(sheet) {
  return rawRows_(sheet).map(function (r) {
    return { firstName: String(r[0]), lastName: String(r[1]), member: r[2] === 'Sí', run: r[3] === 'Sí', week: String(r[5]), createdAt: String(r[6]), cancelledAt: String(r[7]), order: Number(r[8]), id: String(r[9]), tokenHash: String(r[10]) };
  });
}
function writeRecords_(sheet, records) {
  const ordered = classified_(records);
  const rank = function (r) { return r.state === 'cancelled' ? 3 : r.state === 'reserve' ? 2 : r.member ? 1 : 0; };
  ordered.sort(function (a, b) { return rank(a) - rank(b) || a.order - b.order; });
  const rows = ordered.map(function (r) {
    const status = r.state === 'cancelled' ? 'Baixa' : r.state === 'reserve' ? 'Reserva ' + r.position : 'Confirmat';
    return [r.firstName, r.lastName, r.member ? 'Sí' : 'No', r.run ? 'Sí' : 'No', status, r.week, r.createdAt, r.cancelledAt, r.order, r.id, r.tokenHash];
  });
  const previous = sheet.getLastRow() - FIRST_ROW + 1;
  if (rows.length) literalRows_(sheet, FIRST_ROW, rows);
  if (previous > rows.length) sheet.getRange(FIRST_ROW + rows.length, 1, previous - rows.length, HEADERS.length).clearContent();
}
function updateHeading_(sheet, week, records) {
  const totals = snapshot_(week, records).totals;
  const date = week.monday.split('-').reverse().join('/');
  sheet.getRange(1, 1).setValue('TRI RELAY · CAN XAUBET · DILLUNS ' + date);
  sheet.getRange(2, 1).setValue('No socis: ' + totals.nonMembers + '/10 · Socis: ' + totals.members + ' · Reserves: ' + totals.reserves + ' · Run 19:40 (confirmats): ' + totals.run);
  sheet.getRange(3, 1).setValue(week.phase === 'closed' ? 'INSCRIPCIONS TANCADES · Només baixes i promocions de reserves.' : week.phase === 'waiting' ? 'Les inscripcions s’obren diumenge.' : 'INSCRIPCIONS OBERTES · Tancament dilluns a les 12:00.');
}
