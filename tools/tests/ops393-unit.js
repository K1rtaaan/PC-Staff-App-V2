// 3.9.4 operational upgrades: 90-day meal archive cutoff + copy-before-delete,
// email typo validation, test-account exclusion, roster placeholder blocking,
// Friday HOD missing-roster detection and Bula/Vinaka email formatting.
// No network, no real Sheet. Run: node tools/tests/ops393-unit.js
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const root = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function check(name, cond, extra) { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra && !cond ? ' — ' + extra : '')); }

function makeSheet(name, rows) {
  const data = rows.map(r => r.slice());
  const sh = {
    getName: () => name,
    getLastRow: () => data.length,
    getLastColumn: () => data.reduce((m, r) => Math.max(m, r.length), 0),
    getDataRange: () => ({ getValues: () => { const w = sh.getLastColumn(); return data.map(r => { const x = r.slice(); while (x.length < w) x.push(''); return x; }); } }),
    getRange: (r, c, nr, nc) => ({
      getValues: () => { const out = []; for (let i = 0; i < (nr || 1); i++) { const row = data[r - 1 + i] || []; const o = []; for (let j = 0; j < (nc || 1); j++) o.push(row[c - 1 + j] === undefined ? '' : row[c - 1 + j]); out.push(o); } return out; },
      getValue: () => ((data[r - 1] || [])[c - 1] === undefined ? '' : data[r - 1][c - 1]),
      setValue: (v) => { while (data.length < r) data.push([]); data[r - 1][c - 1] = v; },
      setValues: (vals) => { vals.forEach((row, i) => row.forEach((v, j) => { while (data.length < r + i) data.push([]); data[r - 1 + i][c - 1 + j] = v; })); }
    }),
    appendRow: (row) => { data.push(row.slice()); },
    deleteRow: (r) => { data.splice(r - 1, 1); },
    deleteRows: (start, count) => { data.splice(start - 1, count || 1); },
    setFrozenRows: () => {},
    _data: data
  };
  return sh;
}
const sheets = {};
function addSheet(name, headers, objs) { sheets[name] = makeSheet(name, [headers].concat((objs || []).map(o => headers.map(h => o[h] === undefined ? '' : o[h])))); }
function sheetObjects(name) {
  const sh = sheets[name]; if (!sh || sh.getLastRow() < 2) return [];
  const values = sh.getDataRange().getValues();
  const headers = values[0].map(String);
  return values.slice(1).map((row, i) => { const o = { _row: i + 2 }; headers.forEach((h, c) => { o[h] = row[c]; }); return o; });
}

const USER_H = ['id', 'email', 'firstName', 'lastName', 'preferredName', 'department', 'role', 'permissions', 'active', 'verified', 'isTest'];
addSheet('Users', USER_H, [
  { id: 'u1', email: 'admin@x.com', firstName: 'Litia', lastName: 'Rova', department: 'Management', role: 'admin', permissions: 'admin', active: 'TRUE', verified: 'TRUE' },
  { id: 'u2', email: 'staff@x.com', firstName: 'Ana', lastName: 'S', department: 'Housekeeping', role: 'staff', permissions: 'staff', active: 'TRUE', verified: 'TRUE' },
  { id: 'u3', email: 'khod@x.com', firstName: 'Vicky', lastName: 'Singh', department: 'Kitchen', role: 'hod', permissions: 'staff,hod', active: 'TRUE', verified: 'TRUE' },
  { id: 'u4', email: 'hhod@x.com', firstName: 'Praneel', lastName: 'Kumar', department: 'Housekeeping', role: 'hod', permissions: 'staff,hod', active: 'TRUE', verified: 'TRUE' },
  { id: 'u5', email: 'chef@x.com', firstName: 'Chef', lastName: 'One', department: 'Kitchen', role: 'chef', permissions: 'staff,chef', active: 'TRUE', verified: 'TRUE' },
  { id: 'u6', email: 'pcrstaffapp+t-staff@gmail.com', firstName: 'Test', lastName: 'Staff', department: 'Kitchen', role: 'staff', permissions: 'staff', active: 'TRUE', verified: 'TRUE' },
  { id: 'u7', email: 'marked@x.com', firstName: 'Mere', lastName: 'T', department: 'Spa', role: 'staff', permissions: 'staff', active: 'TRUE', verified: 'TRUE', isTest: 'TRUE' },
  { id: 'u8', email: 'testhod@x.com', firstName: 'HOD', lastName: 'Test', department: 'Spa', role: 'hod', permissions: 'staff,hod', active: 'TRUE', verified: 'TRUE' }
]);
addSheet('App Settings', ['key', 'value', 'updatedAt', 'updatedBy'], []);

const ORDER_H = ['id', 'serviceDate', 'userEmail', 'userName', 'department', 'mealChoice', 'notes', 'status', 'late', 'createdAt', 'specialNote', 'orderType', 'orderedBy'];
function order(id, date, email, name, dept, dish) {
  return { id, serviceDate: date, userEmail: email, userName: name, department: dept, mealChoice: dish || 'Dinner', notes: '', status: 'approved', late: 'FALSE', createdAt: date + ' 10:00 FJT', specialNote: '', orderType: '', orderedBy: '' };
}
// Fiji "today" in tests: 2026-12-24. Cutoff = 2026-09-25. Strictly older means serviceDate < 2026-09-25.
addSheet('Dinner Orders', ORDER_H, [
  order('d-old', '2026-09-24', 'staff@x.com', 'Ana S', 'Housekeeping', 'Chicken Pizza'),
  order('d-cut', '2026-09-25', 'staff@x.com', 'Ana S', 'Housekeeping', 'Beef Curry'),
  order('d-new', '2026-12-20', 'staff@x.com', 'Ana S', 'Housekeeping', 'Fish Lolo'),
  order('d-test', '2026-12-20', 'pcrstaffapp+t-staff@gmail.com', 'Test Staff', 'Kitchen', 'Chicken Pizza'),
  order('d-marked', '2026-12-20', 'marked@x.com', 'Mere T', 'Spa', 'Lamb Neck')
]);
addSheet('Breakfast Orders', ORDER_H, [
  order('b-old', '2026-09-20', 'staff@x.com', 'Ana S', 'Housekeeping', 'Breakfast'),
  order('b-new', '2026-12-20', 'staff@x.com', 'Ana S', 'Housekeeping', 'Breakfast')
]);
addSheet('Lunch Orders', ORDER_H, [
  order('l-old', '2026-09-01', 'staff@x.com', 'Ana S', 'Housekeeping', 'Lunch'),
  order('l-keep', '2026-12-20', 'staff@x.com', 'Ana S', 'Housekeeping', 'Lunch')
]);
addSheet('Roster Uploads', ['id', 'kind', 'periodKey', 'department', 'status', 'uploadedBy'], [
  { id: 'up1', kind: 'weekly', periodKey: '2026-12-28', department: 'Kitchen', status: 'active', uploadedBy: 'khod@x.com' }
]);
addSheet('Roster Shifts', ['id', 'userEmail', 'userName', 'rawName', 'department', 'date', 'start', 'end', 'periodKey', 'kind'], [
  { id: 'rs1', userEmail: 'sami@x.com', userName: 'Sami', rawName: 'Sami Lal', department: 'Kitchen', date: '2026-12-28', start: '07:00', end: '15:00', periodKey: '2026-12-28', kind: 'weekly' }
]);
['Notifications', 'Dinner Menus', 'Dinner Prep Snapshots', 'Leave Requests'].forEach(n => { if (!sheets[n]) addSheet(n, ['id']); });

const ss = {
  getId: () => 'live-sheet',
  getSheetByName: (n) => sheets[n] || null,
  insertSheet: (n) => { sheets[n] = makeSheet(n, []); return sheets[n]; },
  getSheets: () => Object.keys(sheets).map(n => sheets[n])
};
const props = {}, cache = {}, mail = [];
let FAKE_NOW = '2026-12-24T10:00:00Z'; // Fiji wall clock as UTC getters
const RealDate = Date;
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(Date.parse(FAKE_NOW)); } static now() { return Date.parse(FAKE_NOW); } }
const ctx = {
  console, JSON, Math, Date: FakeDate,
  SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush() {} },
  Utilities: { getUuid: () => crypto.randomUUID(), formatDate: (d) => d.toISOString(),
    computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac('sha256', k).update(v).digest()),
    computeDigest: (a, v) => Array.from(crypto.createHash('sha256').update(String(v)).digest()), DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    base64EncodeWebSafe: (v) => Buffer.from(typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.map(b => b & 255))).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    base64DecodeWebSafe: (s) => Array.from(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
    newBlob: (bytes) => ({ getDataAsString: () => Buffer.from(bytes.map(b => b & 255)).toString('utf8') }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, getKeys: () => Object.keys(props), deleteProperty: k => { delete props[k]; } }) },
  CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; }, getAll: () => ({}), putAll: () => {} }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
  MailApp: { sendEmail: (m) => { mail.push(m); } },
  GmailApp: { sendEmail: (to, subject, body, o) => { mail.push({ to, subject, body, htmlBody: o && o.htmlBody }); } },
  UrlFetchApp: { fetch: () => ({ getResponseCode: () => 500, getContentText: () => '{}' }) },
  HtmlService: { createHtmlOutput: (h) => ({ getBlob: () => ({ getAs: () => ({ setName: (n) => ({ name: n }) }) }) }) },
  DriveApp: { getFoldersByName: () => ({ hasNext: () => false }) },
  ScriptApp: {
    WeekDay: { MONDAY: 'MONDAY' },
    getProjectTriggers: () => [],
    deleteTrigger: () => {},
    newTrigger: () => ({ timeBased: () => ({ onWeekDay: () => ({ atHour: () => ({ create: () => ({}) }) }), onMonthDay: () => ({ atHour: () => ({ create: () => ({}) }) }) }) })
  },
  ContentService: { createTextOutput: (t) => ({ setMimeType: function () { return this; }, getContent: () => t }), MimeType: { JSON: 'json' } }
};
vm.createContext(ctx);
for (const f of fs.readdirSync(path.join(root, 'apps-script')).filter(f => f.endsWith('.gs'))) vm.runInContext(fs.readFileSync(path.join(root, 'apps-script', f), 'utf8'), ctx, { filename: f });
ctx.getFijiNow = () => new Date(Date.parse(FAKE_NOW));
ctx.sheetToObjects = (n) => sheetObjects(n);
ctx.cachedRows = ctx.sheetToObjects;
ctx.scInvalidateSheet = () => {};
ctx.getSetting = (k, fb) => { const row = sheetObjects('App Settings').find(r => r.key === k); return row ? String(row.value) : (fb === undefined ? '' : String(fb)); };
ctx.setSetting = (k, v) => {
  const sh = sheets['App Settings'];
  const rows = sheetObjects('App Settings');
  const hit = rows.find(r => r.key === k);
  if (hit) sh.getRange(hit._row, 2).setValue(String(v));
  else sh.appendRow([k, String(v), '', 'test']);
};

ctx.setSetting('feature_my_schedule', 'true');
const ADMIN = { requesterEmail: 'admin@x.com' };
const STAFF = { requesterEmail: 'staff@x.com' };
const CHEF = { requesterEmail: 'chef@x.com' };

check('APP_VERSION is 3.9.4', ctx.APP_VERSION === '3.9.4');

// ---- email typo validation
let ev = ctx.validateEmailAddress('it.paradisecoveresort@gmail');
check('missing TLD is rejected with a .com suggestion', !ev.ok && /missing the ending/i.test(ev.error) && ev.suggestion === 'it.paradisecoveresort@gmail.com', JSON.stringify(ev));
ev = ctx.validateEmailAddress('ana @x.com');
check('spaces are rejected', !ev.ok && /spaces/i.test(ev.error), ev.error);
ev = ctx.validateEmailAddress('ana..s@x.com');
check('double dots are rejected', !ev.ok && /two dots/i.test(ev.error), ev.error);
ev = ctx.validateEmailAddress('ana!s@x.com');
check('invalid characters are rejected', !ev.ok && /not allowed/i.test(ev.error), ev.error);
[['cook@gmail.con', 'gmail.com'], ['cook@gmial.com', 'gmail.com'], ['cook@gamil.com', 'gmail.com'], ['cook@yahoo.con', 'yahoo.com'], ['cook@hotmail.con', 'hotmail.com'], ['it@paradisecoveresortfiji.con', 'paradisecoveresortfiji.com']].forEach(([bad, good]) => {
  const r = ctx.validateEmailAddress(bad);
  check('typo ' + bad + ' suggests ' + good, !r.ok && r.suggestion === bad.split('@')[0] + '@' + good, JSON.stringify(r));
});
ev = ctx.validateEmailAddress('Ana.S@ParadiseCoveResortFiji.com');
check('a normal resort email is accepted and lowercased', ev.ok && ev.email === 'ana.s@paradisecoveresortfiji.com', JSON.stringify(ev));
let r = ctx.register({ email: 'new@gmail.con', password: 'abcd', firstName: 'New', lastName: 'One', department: 'Spa' });
check('signup rejects a mistyped domain', r.success === false && /mistyped/i.test(r.error || ''), r.error);
r = ctx.addManagementMealReportRecipient(Object.assign({ email: 'leanne@paradisecoveresortfiji.con' }, ADMIN));
check('meal-report recipient rejects a mistyped domain', r.success === false && /paradisecoveresortfiji.com/.test(r.error || ''), r.error);
r = ctx.updateUser({ requesterEmail: 'staff@x.com', targetEmail: 'staff@x.com', email: 'staff@gmail.con', contact: '999' });
check('profile email update rejects a mistyped domain', r.success === false && /mistyped/i.test(r.error || ''), r.error);
r = ctx.addUser(Object.assign({ email: 'newadmin@gmial.com', password: 'abcd', firstName: 'New', lastName: 'Admin', department: 'Spa', passcode: 'x' }, ADMIN));
check('admin user create rejects a mistyped domain', r.success === false && /mistyped/i.test(r.error || ''), r.error);

// ---- test accounts
check('pcrstaffapp email is a test account', ctx.isTestAccount('pcrstaffapp+t-staff@gmail.com'));
check('test@ prefix is a test account', ctx.isTestAccount('test@resort.com'));
check('name Test Test is a test account', ctx.isTestAccount({ email: 'a@x.com', firstName: 'Test', lastName: 'Test' }));
check('name HOD Test is a test account', ctx.isTestAccount({ email: 'b@x.com', firstName: 'HOD', lastName: 'Test' }));
check('Users.isTest flag marks a test account', ctx.isTestAccount({ email: 'marked@x.com', firstName: 'Mere', lastName: 'T', isTest: 'TRUE' }));
check('a normal staff email is not a test account', !ctx.isTestAccount({ email: 'staff@x.com', firstName: 'Ana', lastName: 'S' }));
r = ctx.setUserTestFlag(Object.assign({ targetEmail: 'staff@x.com', isTest: true }, ADMIN));
check('admin can mark a user as a test account', r.success && r.data.user && r.data.user.isTest === true, JSON.stringify(r));
r = ctx.setUserTestFlag(Object.assign({ targetEmail: 'staff@x.com', isTest: false }, ADMIN));
check('admin can unmark a test account', r.success && ctx.findUserByEmail('staff@x.com') && String(ctx.sheetToObjects('Users').find(u => u.email === 'staff@x.com').isTest).toUpperCase() === 'FALSE', JSON.stringify(r));
r = ctx.setUserTestFlag(Object.assign({ targetEmail: 'staff@x.com', isTest: true }, STAFF));
check('staff cannot mark test accounts', r.success === false);

const kit = ctx.getKitchenDaySummary(Object.assign({ serviceDate: '2026-12-20' }, CHEF));
const kitNames = (((kit.data || {}).dinner || {}).prep || {}).orders || [];
check('kitchen day summary hides test-account dinner orders', kit.success && !kitNames.some(o => /test/i.test(o.userName || o.displayName || '')), JSON.stringify({ n: kitNames.length, hidden: kit.data && kit.data.hiddenTest, names: kitNames.map(o => o.userName) }));
const kitShow = ctx.getKitchenDaySummary(Object.assign({ serviceDate: '2026-12-20', includeTest: true }, ADMIN));
check('admin can include test rows on the kitchen list', kitShow.success && kitShow.data.includeTest === true, JSON.stringify(kitShow.data && { includeTest: kitShow.data.includeTest, hidden: kitShow.data.hiddenTest }));
const built = ctx.mmrBuildReport('custom', ctx.getFijiNow(), { window: { start: '2026-12-14', end: '2026-12-20', label: 'test week' } });
check('management meal reports exclude test-account orders', built && built.meals && built.meals.dinner === 1, JSON.stringify(built && built.meals));

// ---- roster placeholders
check('Example Person is a placeholder', ctx.rosterPlaceholderName('Example Person'));
check('Another Person is a placeholder', ctx.rosterPlaceholderName('Another Person'));
check('Sample Staff is a placeholder', ctx.rosterPlaceholderName('Sample Staff'));
check('Staff Name is a placeholder', ctx.rosterPlaceholderName('Staff Name'));
check('Test Person is a placeholder', ctx.rosterPlaceholderName('Test Person'));
check('Example Staff (delete row) is a placeholder', ctx.rosterPlaceholderName('Example Staff (delete row)'));
check('a real staff name is not a placeholder', !ctx.rosterPlaceholderName('Sami Lal'));
const blocked = ctx.blockRosterPlaceholders([{ rawName: 'Example Person' }, { rawName: 'Sami Lal' }]);
check('placeholder rows block the upload with a clear error', blocked && blocked.placeholderBlocked && /Example Person/.test(blocked.error) && /Delete the example rows/.test(blocked.error), JSON.stringify(blocked));
r = ctx.previewRosterUpload(Object.assign({ kind: 'weekly', periodKey: '2026-12-28', department: 'Kitchen', shifts: JSON.stringify([{ rawName: 'Sample Staff', department: 'Kitchen', date: '2026-12-28', start: '07:00', end: '15:00' }]) }, { requesterEmail: 'khod@x.com' }));
check('backend preview blocks placeholder names', r.success === false && r.placeholderBlocked, JSON.stringify(r));

// ---- 90-day archive cutoff + copy-before-delete
check('a row exactly 90 days old stays on the live sheet', ctx.maEligible('2026-09-25') === false);
check('a row 91 days old is eligible', ctx.maEligible('2026-09-24') === true);
check('a recent row is never eligible', ctx.maEligible('2026-12-20') === false);
r = ctx.getMealArchiveStatus(STAFF);
check('staff cannot read archive status', r.success === false);
r = ctx.getMealArchiveStatus(ADMIN);
check('admin sees eligible rows older than 90 days', r.success && r.data.eligibleTotal === 3 && r.data.cutoffDate === '2026-09-25' && r.data.autoEnabled === false, JSON.stringify(r.data));
const liveDinnerBefore = sheetObjects('Dinner Orders').map(o => o.id).sort().join(',');
const archiveTab = 'Meal Archive 2026 Dinner Orders';
const realSet = sheets['Dinner Orders'];
// Force a failed copy: archive tab setValues writes nothing, so verification must fail and live rows stay.
const origInsert = ss.insertSheet;
ss.insertSheet = (n) => {
  const sh = origInsert(n);
  if (/Meal Archive/.test(n)) {
    const origGetRange = sh.getRange;
    sh.getRange = (row, c, nr, nc) => {
      const g = origGetRange(row, c, nr, nc);
      if (row > 1) g.setValues = () => {};
      return g;
    };
  }
  return sh;
};
r = ctx.runMealArchiveNow(ADMIN);
check('copy verification failure leaves live rows untouched', r.success === false && /verification failed/i.test(r.error || '') && sheetObjects('Dinner Orders').map(o => o.id).sort().join(',') === liveDinnerBefore, JSON.stringify({ err: r.error, ids: sheetObjects('Dinner Orders').map(o => o.id) }));
ss.insertSheet = origInsert;
Object.keys(sheets).filter(n => /^Meal Archive /.test(n)).forEach(n => { delete sheets[n]; });
r = ctx.runMealArchiveNow(ADMIN);
const dinnerAfter = sheetObjects('Dinner Orders').map(o => o.id);
const archivedDinner = sheetObjects('Meal Archive 2026 Dinner Orders');
check('successful archive copies the old dinner row then deletes it from live', r.success && dinnerAfter.indexOf('d-old') < 0 && dinnerAfter.indexOf('d-cut') >= 0 && dinnerAfter.indexOf('d-new') >= 0 && archivedDinner.some(o => o.id === 'd-old'), JSON.stringify({ dinnerAfter, archived: archivedDinner.map(o => o.id), err: r.error, data: r.data && r.data.moved }));
check('rows from the last 90 days stay on the live breakfast and lunch sheets', sheetObjects('Breakfast Orders').some(o => o.id === 'b-new') && !sheetObjects('Breakfast Orders').some(o => o.id === 'b-old') && sheetObjects('Lunch Orders').some(o => o.id === 'l-keep') && !sheetObjects('Lunch Orders').some(o => o.id === 'l-old'));
check('archive never moved the cutoff-day dinner row', dinnerAfter.indexOf('d-cut') >= 0);
const note = ctx.maArchiveNoteForRange('2026-09-01');
check('a custom report range older than 90 days gets an archive note', /older than 90 days/i.test(note), note);
const merged = ctx.mmrSafeRows('Dinner Orders');
check('management reports can still read the archived dinner row', merged.some(o => o.id === 'd-old') && merged.some(o => o.id === 'd-new'), JSON.stringify(merged.map(o => o.id)));

// ---- Friday HOD reminders
FAKE_NOW = '2026-12-25T14:00:00Z'; // Friday 25 Dec 2026 14:00 Fiji
check('Friday next-week Monday is three days ahead', ctx.hodNextMonday() === '2026-12-28', ctx.hodNextMonday());
const mailBody = ctx.hodReminderEmail('Housekeeping', '2026-12-28 – 2027-01-03', 'Praneel Kumar');
check('HOD reminder opens with Bula and closes with Vinaka', /^Bula /.test(mailBody.body) && /Vinaka/.test(mailBody.body) && /Bula/.test(mailBody.html) && /Vinaka/.test(mailBody.html), mailBody.body);
r = ctx.previewMissingRosterDepartments(ADMIN);
const missingDepts = ((r.data && r.data.missing) || []).map(m => m.department);
check('Friday preview lists departments without next week roster and skips Kitchen which already uploaded', r.success && missingDepts.indexOf('Housekeeping') >= 0 && missingDepts.indexOf('Kitchen') < 0 && missingDepts.indexOf('Spa') < 0, JSON.stringify(r.data));
mail.length = 0;
r = ctx.sendMissingRosterHODReminders(Object.assign({ manual: true }, ADMIN));
const sentTo = ((r.data && r.data.sent) || []).map(x => x.email);
check('Send Reminder Now emails the missing department HOD and skips uploaded Kitchen', r.success && sentTo.indexOf('hhod@x.com') >= 0 && sentTo.indexOf('khod@x.com') < 0, JSON.stringify(r.data));
check('reminder email captured for the HOD starts with Bula', mail.some(m => /hhod@x.com/.test(m.to || '') && /^Bula/.test(m.body || '') && /Vinaka/.test(m.body || '')), JSON.stringify(mail.map(m => ({ to: m.to, body: (m.body || '').slice(0, 40) }))));
check('test HOD accounts are not emailed', sentTo.indexOf('testhod@x.com') < 0);
r = ctx.setFridayHodReminder(Object.assign({ enabled: false }, ADMIN));
check('admin can turn the Friday reminder off', r.success && r.data.enabled === false, JSON.stringify(r.data));
r = ctx.sendMissingRosterHODReminders({ scheduled: true });
check('scheduled Friday send is skipped when the toggle is off', r.success && r.data && r.data.skipped, JSON.stringify(r));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
