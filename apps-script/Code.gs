/**
 * Word Memory Study — Google Sheets receiver.
 * Bound to the results spreadsheet (Extensions → Apps Script).
 * Deploy as a Web app: Execute as "Me", Who has access "Anyone".
 *
 * The site sends each participant's two rows (one per test) as a GET request:
 *   ?callback=<fn>&payload=<JSON {"rows":[[...],[...]]}>
 * and the script answers with JavaScript that calls <fn>({ok:true}) or <fn>({ok:false,error:"..."}),
 * so the page knows whether the row was really saved.
 * doPost is kept so older copies of the page still work.
 */
// Each group's rows go to its own tab (column C of each row is the group).
const SHEET_NAMES = { music: 'Round 2 music group', spoken: 'Round 2 spoken group' };

// One row per test: each participant adds two rows (test 1 and test 2).
// P1-P8 are 1 if the word in that list position was recalled, else 0.
const HEADERS = [
  'Timestamp (UTC)', 'Participant', 'Group', 'Condition order', 'Age', 'Gender', 'First language',
  'Test (1 or 2)', 'Condition', 'Track', 'Word list', 'Score (0-8)', 'Correct words',
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => `P${n} recalled (1=yes, 0=no)`),
  'Intrusions', 'Intrusions from the other list', 'Accepted spellings', 'Raw response', 'Recall time (s)',
  'Familiarity (1-5)', 'Enjoyment (1-5, songs only)',
  'Memorization strategy', 'Other comments',
];

function doGet(e) {
  const p = (e && e.parameter) || {};
  const callback = /^[A-Za-z_$][\w$]{0,63}$/.test(p.callback || '') ? p.callback : null;
  const result = p.payload ? saveRow(p.payload) : { ok: true, columns: HEADERS.length };
  if (callback) {
    return ContentService.createTextOutput(`${callback}(${JSON.stringify(result)});`)
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return json(result);
}

function doPost(e) {
  return json(saveRow(e && e.postData ? e.postData.contents : ''));
}

function saveRow(raw) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const rows = JSON.parse(raw).rows;
    if (!Array.isArray(rows) || !rows.length) return { ok: false, error: 'no rows' };
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== HEADERS.length) {
        return { ok: false, error: `expected ${HEADERS.length} columns, got ${row && row.length}` };
      }
    }
    // Prefix strings that look like formulas so participant text can't run as a formula.
    const safe = rows.map(r => r.map(v => (typeof v === 'string' && /^[=+\-@]/.test(v)) ? "'" + v : v));
    const name = SHEET_NAMES[rows[0][2]];
    if (!name || rows.some(r => r[2] !== rows[0][2])) return { ok: false, error: 'unknown group' };
    const sheet = getSheet(name);
    sheet.getRange(sheet.getLastRow() + 1, 1, safe.length, HEADERS.length).setValues(safe);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  } finally {
    lock.releaseLock();
  }
}

function getSheet(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
