// Live Kitchen Check-Off (Trial) unit tests: auth, served/undo/waitlist, walk-in plates,
// counters, and Management Meal Reports with / without check-off data.
// No network, no real Sheet. Run: node tools/tests/kitchen-checkoff-unit.js
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const root = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function check(name, cond, extra) { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); }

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
    setFrozenRows: () => {},
    _data: data
  };
  return sh;
}
const sheets = {};
function addSheet(name, headers, objs) { sheets[name] = makeSheet(name, [headers].concat((objs || []).map(o => headers.map(h => o[h] === undefined ? '' : o[h])))); }

const USER_H = ['id', 'email', 'firstName', 'lastName', 'preferredName', 'department', 'role', 'permissions', 'active', 'verified'];
addSheet('Users', USER_H, [
  { id: 'u1', email: 'it@paradisecoveresortfiji.com', firstName: 'IT', lastName: 'Admin', department: 'IT', role: 'super_admin', permissions: 'super_admin,admin', active: 'TRUE', verified: 'TRUE' },
  { id: 'u2', email: 'admin@x.com', firstName: 'Litia', lastName: 'Rova', department: 'Management', role: 'admin', permissions: 'admin', active: 'TRUE', verified: 'TRUE' },
  { id: 'u3', email: 'chef@x.com', firstName: 'Cesare', lastName: 'Chef', department: 'Kitchen', role: 'chef', permissions: 'staff,chef', active: 'TRUE', verified: 'TRUE' },
  { id: 'u4', email: 'kitchen@x.com', firstName: 'Kitchen', lastName: 'Desk', department: 'Kitchen', role: 'kitchen', permissions: '', active: 'TRUE', verified: 'TRUE' },
  { id: 'u5', email: 'staff@x.com', firstName: 'Ana', lastName: 'Tui', department: 'Housekeeping', role: 'staff', permissions: 'staff', active: 'TRUE', verified: 'TRUE' },
  { id: 'u6', email: 'sami@x.com', firstName: 'Sami', lastName: 'K', department: 'F&B', role: 'staff', permissions: 'staff', active: 'TRUE', verified: 'TRUE' }
]);
addSheet('App Settings', ['key', 'value', 'updatedAt', 'updatedBy'], []);

const ORDER_H = ['id', 'serviceDate', 'userEmail', 'userName', 'department', 'mealChoice', 'notes', 'status', 'late', 'createdAt', 'specialNote', 'orderType', 'orderedBy'];
const DAY = '2026-12-24';
addSheet('Lunch Orders', ORDER_H, [
  { id: 'l1', serviceDate: DAY, userEmail: 'staff@x.com', userName: 'Ana Tui', department: 'Housekeeping', mealChoice: 'Lunch', notes: '', status: 'ordered', late: 'FALSE', createdAt: DAY + ' 08:00 FJT', specialNote: 'Give to waiting list if not picked up' },
  { id: 'l2', serviceDate: DAY, userEmail: 'sami@x.com', userName: 'Sami K', department: 'F&B', mealChoice: 'Lunch', notes: '', status: 'ordered', late: 'FALSE', createdAt: DAY + ' 08:10 FJT', specialNote: '' },
  { id: 'l3', serviceDate: DAY, userEmail: 'chef@x.com', userName: 'Cesare Chef', department: 'Kitchen', mealChoice: 'Lunch', notes: '', status: 'ordered', late: 'FALSE', createdAt: DAY + ' 08:20 FJT', specialNote: 'No chilli' },
  { id: 'lx', serviceDate: DAY, userEmail: 'cx@x.com', userName: 'Cancelled', department: 'Spa', mealChoice: 'Lunch', status: 'cancelled', late: 'FALSE', createdAt: DAY + ' 08:00 FJT' },
  { id: 'ly', serviceDate: '2026-12-23', userEmail: 'staff@x.com', userName: 'Ana Tui', department: 'Housekeeping', mealChoice: 'Lunch', status: 'ordered', late: 'FALSE', createdAt: '2026-12-22 08:00 FJT' }
]);
addSheet('Breakfast Orders', ORDER_H, [
  { id: 'b1', serviceDate: DAY, userEmail: 'staff@x.com', userName: 'Ana Tui', department: 'Housekeeping', mealChoice: 'Breakfast', status: 'ordered', late: 'FALSE', createdAt: DAY + ' 06:00 FJT' }
]);
addSheet('Dinner Orders', ORDER_H, [
  { id: 'd1', serviceDate: DAY, userEmail: 'sami@x.com', userName: 'Sami K', department: 'F&B', mealChoice: 'Chicken Pizza', status: 'approved', late: 'FALSE', createdAt: DAY + ' 10:00 FJT', specialNote: 'Allergy: peanuts' },
  { id: 'd2', serviceDate: '2026-12-14', userEmail: 'p1@x.com', userName: 'P1', department: 'Housekeeping', mealChoice: 'Chicken Pizza', status: 'approved', late: 'FALSE', createdAt: '2026-12-13 10:00 FJT' }
]);
['Boat Runs', 'Reminders', 'Alert Emails', 'Verification Codes', 'Dinner Menus', 'Notifications', 'Resort Boat Bookings', 'Roster Shifts', 'Leave Requests', 'Boat Bookings', 'Chef Feedback', 'Suggestions'].forEach(n => { if (!sheets[n]) addSheet(n, ['id']); });

const ss = { getId: () => 'fake', getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => { sheets[n] = makeSheet(n, []); return sheets[n]; } };
const props = {}, cache = {}, mail = [];
let NOW = Date.parse('2026-12-24T02:00:00Z'); // 14:00 Fiji on 24 Dec
const RealDate = Date;
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
const ctx = {
  console, JSON, Math, Date: FakeDate,
  SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush() {} },
  Utilities: { getUuid: () => crypto.randomUUID(), formatDate: (d) => d.toISOString(), base64Encode: (b) => Buffer.from(b).toString('base64'),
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

const STAFF = { requesterEmail: 'staff@x.com' };
const CHEF = { requesterEmail: 'chef@x.com' };
const KITCHEN = { requesterEmail: 'kitchen@x.com' };
const ADMIN = { requesterEmail: 'admin@x.com' };
const SUPER = { requesterEmail: 'it@paradisecoveresortfiji.com' };

function lunchHeaders() {
  return sheets['Lunch Orders']._data[0].slice();
}
const lunchHeadersBefore = lunchHeaders();
const dinnerHeadersBefore = sheets['Dinner Orders']._data[0].slice();
const breakfastHeadersBefore = sheets['Breakfast Orders']._data[0].slice();

let r = ctx.getKitchenCheckoffList(Object.assign({ mealType: 'lunch', serviceDate: DAY }, STAFF));
check('staff cannot read the check-off list', r.success === false && /chef|kitchen|admin/i.test(r.error || ''), r.error);
r = ctx.markMealCheckoff(Object.assign({ mealType: 'lunch', serviceDate: DAY, orderId: 'l1', status: 'served' }, STAFF));
check('staff cannot mark a plate served', r.success === false);
r = ctx.logKitchenWaitlistPlate(Object.assign({ mealType: 'lunch', serviceDate: DAY, userName: 'Walk In' }, STAFF));
check('staff cannot log a walk-in plate', r.success === false);

r = ctx.getKitchenCheckoffList(Object.assign({ mealType: 'lunch', serviceDate: DAY }, CHEF));
check('chef can read today lunch check-off list', r.success && r.data.orders.length === 3, JSON.stringify(r.data && r.data.summary));
check('cancelled lunch is excluded from ordered count', r.success && r.data.summary.ordered === 3 && r.data.summary.remaining === 3 && r.data.summary.served === 0);
check('waitlist instruction is flagged on the order note', r.success && r.data.orders.some(o => o.orderId === 'l1' && o.waitlistHint && /waiting list/i.test(o.note)));
check('Kitchen Checkoffs tab is not created on a read', !sheets['Kitchen Checkoffs']);

r = ctx.getKitchenCheckoffList(Object.assign({ mealType: 'lunch', serviceDate: DAY }, KITCHEN));
check('legacy kitchen role can read the check-off list', r.success && r.data.summary.ordered === 3);
r = ctx.getKitchenCheckoffList(Object.assign({ mealType: 'lunch', serviceDate: DAY }, ADMIN));
check('admin can read the check-off list', r.success);
r = ctx.getKitchenCheckoffList(Object.assign({ mealType: 'lunch', serviceDate: DAY }, SUPER));
check('superadmin can read the check-off list', r.success);

r = ctx.markMealCheckoff(Object.assign({ mealType: 'lunch', serviceDate: DAY, orderId: 'l2', status: 'served' }, CHEF));
check('chef can mark a plate served', r.success && r.data.checkoff.checkoffStatus === 'served' && r.data.list.summary.served === 1 && r.data.list.summary.remaining === 2, JSON.stringify(r.data && r.data.list && r.data.list.summary));
check('served stamp is Fiji time', r.success && /FJT/.test(r.data.checkoff.servedAt) && r.data.checkoff.servedBy === 'chef@x.com', r.data && r.data.checkoff && r.data.checkoff.servedAt);
check('Kitchen Checkoffs tab is created on first write with the clean headers', sheets['Kitchen Checkoffs'] && sheets['Kitchen Checkoffs']._data[0].join(',') === 'id,serviceDate,mealType,orderId,userEmail,userName,department,mealChoice,checkoffStatus,servedAt,servedBy,waitlistRecipient,waitlistNote,updatedAt');
check('existing Lunch Orders columns are unchanged after served', lunchHeaders().join(',') === lunchHeadersBefore.join(','));
check('existing Dinner / Breakfast Orders columns are unchanged', sheets['Dinner Orders']._data[0].join(',') === dinnerHeadersBefore.join(',') && sheets['Breakfast Orders']._data[0].join(',') === breakfastHeadersBefore.join(','));
check('Lunch Orders status column is not rewritten by check-off', sheets['Lunch Orders']._data.some(row => row[0] === 'l2' && row[7] === 'ordered'));

r = ctx.markMealCheckoff(Object.assign({ mealType: 'lunch', serviceDate: DAY, orderId: 'l2', status: 'undo' }, CHEF));
check('undo returns a served plate to waiting', r.success && r.data.list.summary.served === 0 && r.data.list.summary.remaining === 3 && r.data.list.orders.find(o => o.orderId === 'l2').checkoffStatus === 'waiting', JSON.stringify(r.data && r.data.list && r.data.list.summary));

r = ctx.markMealCheckoff(Object.assign({ mealType: 'lunch', serviceDate: DAY, orderId: 'l1', status: 'waitlist', waitlistRecipient: 'Sami K', waitlistNote: 'picked up spare' }, ADMIN));
check('admin can move an unserved plate to the waitlist', r.success && r.data.checkoff.checkoffStatus === 'waitlist' && r.data.checkoff.waitlistRecipient === 'Sami K' && r.data.list.summary.waitlistReleased === 1 && r.data.list.summary.remaining === 2, JSON.stringify(r.data && r.data.list && r.data.list.summary));

r = ctx.markMealCheckoff(Object.assign({ mealType: 'lunch', serviceDate: DAY, orderId: 'l3', status: 'served' }, SUPER));
check('superadmin can mark served', r.success && r.data.list.summary.served === 1);

r = ctx.logKitchenWaitlistPlate(Object.assign({ mealType: 'lunch', serviceDate: DAY, userName: 'Mere Walkin', department: 'Spa', mealChoice: 'Lunch', note: 'spare plate' }, CHEF));
check('chef can log a walk-in / spare waitlist plate', r.success && r.data.walkin.checkoffStatus === 'walkin' && r.data.list.summary.walkinsServed === 1 && r.data.list.summary.waitlistSpare === 2, JSON.stringify(r.data && r.data.list && r.data.list.summary));
r = ctx.logKitchenWaitlistPlate(Object.assign({ mealType: 'lunch', serviceDate: DAY }, CHEF));
check('walk-in plate requires a staff name', r.success === false && /name/i.test(r.error || ''), r.error);

r = ctx.getKitchenCheckoffList(Object.assign({ mealType: 'lunch', serviceDate: DAY }, CHEF));
check('counters math: ordered 3, served 1, remaining 1, waitlist released 1, walk-in 1, spare 2',
  r.success && r.data.summary.ordered === 3 && r.data.summary.served === 1 && r.data.summary.remaining === 1 &&
  r.data.summary.waitlistReleased === 1 && r.data.summary.walkinsServed === 1 && r.data.summary.waitlistSpare === 2,
  JSON.stringify(r.data && r.data.summary));

r = ctx.routeAction('getKitchenCheckoffList', Object.assign({ mealType: 'dinner', serviceDate: DAY }, CHEF));
check('routeAction serves getKitchenCheckoffList', r.success && r.data.orders.length === 1 && r.data.orders[0].mealChoice === 'Chicken Pizza');
r = ctx.routeAction('markMealCheckoff', Object.assign({ mealType: 'lunch', serviceDate: DAY, orderId: 'missing', status: 'served' }, CHEF));
check('unknown order is rejected', r.success === false);

// Management Meal Reports: omit the trial section when the reported period has no check-off rows
const oldWeek = ctx.mmrBuildReport('custom', null, { window: { kind: 'custom', start: '2026-12-14', end: '2026-12-14', label: 'custom' } });
check('older period without check-off data omits the trial summary', !oldWeek.kitchenCheckoff || oldWeek.kitchenCheckoff.hasData === false, JSON.stringify(oldWeek.kitchenCheckoff));
const oldText = ctx.mmrFormatText(oldWeek);
const oldHtml = ctx.mmrFormatHtml(oldWeek);
check('older report text stays compatible and has no trial section', /^Bula,/.test(oldText) && /Vinaka,/.test(oldText) && !/Kitchen Collection/.test(oldText));
check('older report HTML stays compatible and has no trial section', /Bula,/.test(oldHtml) && /Vinaka,/.test(oldHtml) && !/Kitchen Collection/.test(oldHtml));

const trialWin = ctx.mmrBuildReport('custom', null, { window: { kind: 'custom', start: DAY, end: DAY, label: 'custom' } });
check('period with check-off data includes Kitchen Collection summary', trialWin.kitchenCheckoff && trialWin.kitchenCheckoff.hasData === true && trialWin.kitchenCheckoff.collected >= 1 && trialWin.kitchenCheckoff.waitlistSpare >= 2, JSON.stringify(trialWin.kitchenCheckoff));
const trialText = ctx.mmrFormatText(trialWin);
const trialHtml = ctx.mmrFormatHtml(trialWin);
check('trial report text shows Ordered vs Collected vs Waitlist / Spare', /Kitchen Collection & Waitlist \(Trial\)/.test(trialText) && /Ordered:/.test(trialText) && /Collected:/.test(trialText) && /Waitlist \/ spare plates:/.test(trialText) && /Vinaka,/.test(trialText));
check('trial report HTML shows the same Kitchen Collection section', /Kitchen Collection/.test(trialHtml) && /Waitlist/.test(trialHtml));

const preview = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: DAY, toDate: DAY }, ADMIN));
check('admin preview includes the trial section when check-off data exists', preview.success && /Kitchen Collection/.test(preview.data.text));
const previewOld = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: '2026-12-14', toDate: '2026-12-14' }, ADMIN));
check('admin preview of an older day omits the trial section', previewOld.success && !/Kitchen Collection/.test(previewOld.data.text));

const fe = fs.readFileSync(path.join(root, 'public', 'kitchen-checkoff.js'), 'utf8');
const feDocs = fs.readFileSync(path.join(root, 'docs', 'kitchen-checkoff.js'), 'utf8');
check('public and docs kitchen-checkoff.js are byte-identical', fe === feDocs);
check('frontend has trial banner, meal toggles, counters, filters, Served / Undo / Waitlist / walk-in',
  /Trial mode — runs side-by-side with the printed sheet. Printing is unchanged./.test(fe) &&
  /Breakfast/.test(fe) && /Lunch/.test(fe) && /Dinner/.test(fe) &&
  /Ordered/.test(fe) && /Served/.test(fe) && /Remaining/.test(fe) && /Waitlist/.test(fe) &&
  /Move to Waitlist/.test(fe) && /Add Walk-In/.test(fe) && /Undo/.test(fe));

const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const htmlDocs = fs.readFileSync(path.join(root, 'docs', 'index.html'), 'utf8');
check('public and docs index.html are byte-identical', html === htmlDocs);
check('index.html loads kitchen-checkoff.js and keeps the live /exec URL', /kitchen-checkoff\.js/.test(html) && /AKfycbzZFZhIgebzM8tegKAmE6ia6hoUD_eyrVBfYUmPS1jW60uV3NSyIkJLq7iZYIrdNi8/.test(html) && !/-test/.test(html.match(/APP_VERSION = '[^']+'/)[0]));
check('print helpers notePrintHtml and notesSectionPrintHtml are still present', /function notePrintHtml\(/.test(html) && /function notesSectionPrintHtml\(/.test(html));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
