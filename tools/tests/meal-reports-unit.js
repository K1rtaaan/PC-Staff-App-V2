// 3.9.2 Management Meal Reports unit tests: recipients (default 3, add/remove, max 10, duplicates, invalid),
// weekly/monthly windows, dish ranking + test-order exclusion, Bula / Vinaka email wrap,
// custom date range, meal / dish / department filters, preview, send, admin-only.
// No network, no real Sheet. Run: node tools/tests/meal-reports-unit.js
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
  { id: 'u3', email: 'staff@x.com', firstName: 'Ana', lastName: 'S', department: 'Housekeeping', role: 'staff', permissions: 'staff', active: 'TRUE', verified: 'TRUE' },
  { id: 'u4', email: 'pcrstaffapp+t-staff@gmail.com', firstName: 'TEST', lastName: 'Staff', department: 'IT/Office', role: 'staff', permissions: 'staff', active: 'TRUE', verified: 'TRUE' }
]);
addSheet('App Settings', ['key', 'value', 'updatedAt', 'updatedBy'], []);

const ORDER_H = ['id', 'serviceDate', 'userEmail', 'userName', 'department', 'mealChoice', 'notes', 'status', 'late', 'createdAt', 'specialNote', 'orderType', 'orderedBy'];
function dinner(id, date, email, name, dept, dish, extra) {
  return Object.assign({ id, serviceDate: date, userEmail: email, userName: name, department: dept, mealChoice: dish, notes: '', status: 'approved', late: 'FALSE', createdAt: date + ' 10:00 FJT', specialNote: '', orderType: '', orderedBy: '' }, extra || {});
}
const WEEK_START = '2026-12-14', WEEK_END = '2026-12-20';
addSheet('Dinner Orders', ORDER_H, [
  dinner('d1', '2026-12-14', 'p1@x.com', 'P1', 'Housekeeping', 'Chicken Pizza'),
  dinner('d2', '2026-12-15', 'p2@x.com', 'P2', 'Housekeeping', 'Chicken Pizza'),
  dinner('d3', '2026-12-16', 'p3@x.com', 'P3', 'Kitchen', 'Chicken Pizza'),
  dinner('d4', '2026-12-17', 'p4@x.com', 'P4', 'Housekeeping', 'Chicken Pizza'),
  dinner('d5', '2026-12-18', 'p5@x.com', 'P5', 'Kitchen', 'Chicken Pizza'),
  dinner('d6', '2026-12-14', 'p6@x.com', 'P6', 'F&B', 'Beef Curry'),
  dinner('d7', '2026-12-15', 'p7@x.com', 'P7', 'F&B', 'Beef Curry'),
  dinner('d8', '2026-12-16', 'p8@x.com', 'P8', 'Boatman', 'Beef Curry'),
  dinner('d9', '2026-12-17', 'p9@x.com', 'P9', 'Boatman', 'Fish Lolo'),
  dinner('d10', '2026-12-18', 'p10@x.com', 'P10', 'Housekeeping', 'Fish Lolo'),
  dinner('d11', '2026-12-19', 'p11@x.com', 'P11', 'Kitchen', 'Lamb Neck'),
  dinner('d12', '2026-12-20', 'p12@x.com', 'P12', 'F&B', 'Garden Salad'),
  dinner('d13', '2026-12-20', 'p13@x.com', 'P13', 'Boatman', 'Chicken Burger'),
  dinner('cx', '2026-12-16', 'cx@x.com', 'Cancelled', 'Spa', 'Chicken Pizza', { status: 'cancelled' }),
  dinner('rj', '2026-12-16', 'rj@x.com', 'Rejected', 'Spa', 'Chicken Pizza', { status: 'rejected' }),
  dinner('ts', '2026-12-16', 'pcrstaffapp+t-staff@gmail.com', 'TEST Staff', 'IT/Office', 'Chicken Pizza'),
  dinner('al', '2026-12-15', 'p14@x.com', 'P14', 'Housekeeping', 'Beef Curry', { specialNote: 'Allergy: peanuts' }),
  dinner('ob', '2026-12-18', 'p15@x.com', 'P15', 'Kitchen', 'Lamb Neck', { orderType: 'behalf', orderedBy: 'Litia' }),
  dinner('lt', '2026-12-19', 'p16@x.com', 'P16', 'F&B', 'Fish Lolo', { late: 'TRUE', orderType: 'late_request', status: 'late_approved' })
]);
addSheet('Breakfast Orders', ORDER_H, [
  { id: 'b1', serviceDate: '2026-12-14', userEmail: 'ana@x.com', userName: 'Ana', department: 'Housekeeping', mealChoice: 'Breakfast', status: 'ordered', late: 'FALSE', createdAt: '2026-12-13 08:00 FJT' },
  { id: 'b2', serviceDate: '2026-12-15', userEmail: 'sami@x.com', userName: 'Sami', department: 'Kitchen', mealChoice: 'Breakfast', status: 'ordered', late: 'FALSE', createdAt: '2026-12-14 08:00 FJT' },
  { id: 'bx', serviceDate: '2026-12-15', userEmail: 'cx@x.com', userName: 'Cancelled', department: 'Spa', mealChoice: 'Breakfast', status: 'cancelled', late: 'FALSE', createdAt: '2026-12-14 08:00 FJT' }
]);
addSheet('Lunch Orders', ORDER_H, [
  { id: 'l1', serviceDate: '2026-12-14', userEmail: 'ana@x.com', userName: 'Ana', department: 'Housekeeping', mealChoice: 'Lunch', status: 'ordered', late: 'FALSE', createdAt: '2026-12-13 08:00 FJT' }
]);
addSheet('Roster Shifts', ['id', 'userEmail', 'userName', 'department', 'date', 'start', 'end', 'dayOff', 'start2', 'end2', 'start3', 'end3'], [
  { id: 'r1', userEmail: 'ana@x.com', userName: 'Ana', department: 'Housekeeping', date: '2026-12-14', start: '06:30', end: '10:30', dayOff: '', start2: '17:00', end2: '21:00' },
  { id: 'r1b', userEmail: 'ana@x.com', userName: 'Ana', department: 'Housekeeping', date: '2026-12-14', start: '06:30', end: '10:30', dayOff: '' },
  { id: 'r2', userEmail: 'sami@x.com', userName: 'Sami', department: 'Kitchen', date: '2026-12-14', start: '07:00', end: '15:00', dayOff: '' },
  { id: 'r3', userEmail: 'ana@x.com', userName: 'Ana', department: 'Housekeeping', date: '2026-12-15', start: '07:00', end: '15:00', dayOff: '' },
  { id: 'r4', userEmail: 'mere@x.com', userName: 'Mere', department: 'F&B', date: '2026-12-15', start: '', end: '', dayOff: 'TRUE' }
]);
addSheet('Leave Requests', ['id', 'userEmail', 'userName', 'department', 'startDate', 'endDate', 'reason', 'status', 'createdAt'], [
  { id: 'lv1', userEmail: 'ana@x.com', userName: 'Ana', department: 'Housekeeping', startDate: '2026-12-16', endDate: '2026-12-16', reason: 'Clinic', status: 'approved', createdAt: '2026-12-10 09:00 FJT' }
]);
addSheet('Boat Runs', ['id', 'date', 'time', 'route'], [{ id: 'run1', date: '2026-12-16', time: '09:00', route: 'Village' }]);
addSheet('Boat Bookings', ['id', 'runId', 'userEmail', 'userName', 'seats', 'status', 'createdAt'], [
  { id: 'bk1', runId: 'run1', userEmail: 'ana@x.com', userName: 'Ana', seats: 2, status: 'confirmed', createdAt: '2026-12-15 09:00 FJT' }
]);
addSheet('Chef Feedback', ['id', 'userEmail', 'userName', 'department', 'kind', 'message', 'status', 'createdAt', 'mealDate'], [
  { id: 'fb1', userEmail: 'ana@x.com', userName: 'Ana', department: 'Housekeeping', kind: 'suggestion', message: 'More fruit', status: 'new', createdAt: '2026-12-16 12:00 FJT', mealDate: '2026-12-16' }
]);
addSheet('Suggestions', ['id', 'userEmail', 'userName', 'title', 'body', 'status', 'createdAt'], [
  { id: 'sg1', userEmail: 'ana@x.com', userName: 'Ana', title: 'Shade', body: 'Umbrellas', status: 'approved', createdAt: '2026-12-17 12:00 FJT' }
]);
addSheet('Dinner Menus', ['id', 'weekday', 'weekdayName', 'itemName', 'sortOrder', 'active', 'updatedAt'], [
  { id: 'm1', weekday: '1', weekdayName: 'Monday', itemName: 'Chicken Pizza', sortOrder: '1', active: 'TRUE', updatedAt: '' },
  { id: 'm2', weekday: '1', weekdayName: 'Monday', itemName: 'Lamb Neck Curry', sortOrder: '2', active: 'TRUE', updatedAt: '' },
  { id: 'm3', weekday: '2', weekdayName: 'Tuesday', itemName: 'Old Inactive Dish', sortOrder: '1', active: 'FALSE', updatedAt: '' }
]);
['Boat Runs', 'Reminders', 'Alert Emails', 'Verification Codes', 'Dinner Menus', 'Notifications', 'Resort Boat Bookings'].forEach(n => { if (!sheets[n]) addSheet(n, ['id']); });

const ss = { getId: () => 'fake', getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => { sheets[n] = makeSheet(n, []); return sheets[n]; } };
const props = {}, cache = {}, mail = [];
let NOW = Date.parse('2026-12-20T19:00:00Z'); // Monday 2026-12-21 07:00 Fiji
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

const ADMIN = { requesterEmail: 'admin@x.com' };
const STAFF = { requesterEmail: 'staff@x.com' };
const SUPER = { requesterEmail: 'it@paradisecoveresortfiji.com' };

// ---- default recipients
let rec = ctx.mmrGetRecipients();
check('default recipients are the 3 management emails', rec.length === 3 && rec[0] === 'it@paradisecoveresortfiji.com' && rec[1] === 'it2.paradisecoveresort@gmail.com' && rec[2] === 'leanne@paradisecoveresortfiji.com', JSON.stringify(rec));
let r = ctx.getManagementMealReports(ADMIN);
check('admin can read Management Meal Reports', r.success && r.data.count === 3 && r.data.max === 10, JSON.stringify(r).slice(0, 200));
r = ctx.getManagementMealReports(STAFF);
check('staff cannot read Management Meal Reports', r.success === false);

// ---- add / remove
r = ctx.addManagementMealReportRecipient(Object.assign({ email: 'agm@paradisecoveresortfiji.com' }, ADMIN));
check('admin can add a 4th email', r.success && r.data.count === 4 && r.data.recipients.indexOf('agm@paradisecoveresortfiji.com') >= 0, JSON.stringify(r).slice(0, 200));
r = ctx.addManagementMealReportRecipient(Object.assign({ email: 'AGM@paradisecoveresortfiji.com' }, ADMIN));
check('duplicate email is rejected case-insensitively', r.success === false && /already/i.test(r.error || ''), r.error);
r = ctx.addManagementMealReportRecipient(Object.assign({ email: 'not-an-email' }, ADMIN));
check('invalid email is rejected', r.success === false && /valid email/i.test(r.error || ''), r.error);
r = ctx.addManagementMealReportRecipient(Object.assign({ email: 'chef@x.com' }, STAFF));
check('staff cannot add a recipient', r.success === false);
r = ctx.removeManagementMealReportRecipient(Object.assign({ email: 'agm@paradisecoveresortfiji.com' }, ADMIN));
check('admin can remove an email', r.success && r.data.count === 3 && r.data.recipients.indexOf('agm@paradisecoveresortfiji.com') < 0, JSON.stringify(r.data && r.data.recipients));

// ---- max 10
const ten = [];
for (let i = 1; i <= 10; i++) ten.push('mgr' + i + '@paradisecoveresortfiji.com');
r = ctx.saveManagementMealReportRecipients(Object.assign({ emails: ten }, SUPER));
check('saving 10 emails is accepted', r.success && r.data.count === 10, JSON.stringify(r).slice(0, 180));
r = ctx.addManagementMealReportRecipient(Object.assign({ email: 'eleventh@paradisecoveresortfiji.com' }, ADMIN));
check('adding an 11th email is rejected', r.success === false && /10/.test(r.error || ''), r.error);
r = ctx.saveManagementMealReportRecipients(Object.assign({ emails: ten.concat(['eleventh@paradisecoveresortfiji.com']) }, ADMIN));
check('saving 11 emails is rejected', r.success === false && /10/.test(r.error || ''), r.error);
r = ctx.saveManagementMealReportRecipients(Object.assign({ emails: ['ok@x.com', 'OK@x.com'] }, ADMIN));
check('save rejects case-insensitive duplicates', r.success === false && /already/i.test(r.error || ''), r.error);

// restore defaults for send tests
ctx.saveManagementMealReportRecipients(Object.assign({ emails: ctx.MMR_DEFAULTS.slice() }, ADMIN));

// ---- date windows (Fiji wall clock as UTC getters)
const mon = new Date('2026-12-21T07:00:00Z'); // Monday
const sun = new Date('2026-12-20T10:00:00Z');
const wed = new Date('2026-12-23T10:00:00Z');
let w = ctx.mmrWeeklyWindow(mon);
check('Monday weekly window is previous Mon–Sun (W.E. Sunday)', w.start === '2026-12-14' && w.end === '2026-12-20' && w.we === '2026-12-20', JSON.stringify(w));
w = ctx.mmrWeeklyWindow(sun);
check('Sunday weekly window is the previous completed Mon–Sun', w.start === '2026-12-07' && w.end === '2026-12-13', JSON.stringify(w));
w = ctx.mmrWeeklyWindow(wed);
check('Wednesday weekly window is still last Mon–Sun', w.start === '2026-12-14' && w.end === '2026-12-20', JSON.stringify(w));
let m = ctx.mmrMonthlyWindow(new Date('2026-12-24T10:00:00Z'));
check('monthly window is the previous calendar month', m.start === '2026-11-01' && m.end === '2026-11-30', JSON.stringify(m));
m = ctx.mmrMonthlyWindow(new Date('2026-01-01T07:00:00Z'));
check('1 January monthly window is December of the previous year', m.start === '2025-12-01' && m.end === '2025-12-31', JSON.stringify(m));

// ---- report builder: ranking, exclusions, roster
NOW = Date.parse('2026-12-20T19:00:00Z'); // Monday 21 Dec 07:00 Fiji → week 14–20 Dec
const built = ctx.mmrBuildReport('weekly', mon);
check('weekly report window matches W.E. 20 Dec', built.window.start === WEEK_START && built.window.end === WEEK_END, JSON.stringify(built.window));
check('cancelled, rejected and test-account dinner orders are excluded from Chicken Pizza', built.mostOrdered[0] && built.mostOrdered[0].item === 'Chicken Pizza' && built.mostOrdered[0].count === 5, JSON.stringify(built.mostOrdered));
check('least ordered dishes keep exact counts', built.leastOrdered.length === 5 && built.leastOrdered[0].count <= built.leastOrdered[built.leastOrdered.length - 1].count, JSON.stringify(built.leastOrdered));
check('valid dinner count excludes cancelled / rejected / test', built.meals.dinner === 16, 'dinner=' + built.meals.dinner);
check('breakfast cancelled excluded', built.meals.breakfast === 2, 'breakfast=' + built.meals.breakfast);
check('department breakdown includes Housekeeping', built.byDepartment.some(d => d.department === 'Housekeeping' && d.total > 0), JSON.stringify(built.byDepartment));
check('partial roster coverage is noted', built.roster.partial === true && /partial/i.test(built.roster.note), built.roster.note);
check('rostered staff-days skip day-off rows', built.roster.staffDays === 3, 'staffDays=' + built.roster.staffDays);
check('a split shift still counts as one staff-day', built.roster.staffDays === 3 && built.roster.uniqueStaff === 2, JSON.stringify(built.roster));
check('ops counts include leave, boat, feedback, suggestions, behalf, diet notes', built.ops.leave.total >= 1 && built.ops.boat.bookings === 1 && built.ops.chefFeedback === 1 && built.ops.suggestions === 1 && built.ops.behalf >= 1 && built.ops.dietNotes >= 1, JSON.stringify(built.ops));

const text = ctx.mmrFormatText(built);
const html = ctx.mmrFormatHtml(built);
check('plain-text email opens with Bula and closes with Vinaka', /^Bula,/.test(text) && /Vinaka,/.test(text), text.slice(0, 40) + ' … ' + text.slice(-40));
check('HTML email opens with Bula and closes with Vinaka', /Bula,/.test(html) && /Vinaka,/.test(html));
check('email names most and least ordered dishes with counts', /Most ordered dinner dishes/.test(text) && /Chicken Pizza — 5/.test(text) && /Least ordered dinner dishes/.test(text), text.slice(0, 400));

r = ctx.previewManagementMealReport(Object.assign({ kind: 'weekly' }, ADMIN));
check('admin can preview the weekly report', r.success && /^Bula,/.test(r.data.text) && /Vinaka,/.test(r.data.text));
r = ctx.sendManagementMealReportNow(Object.assign({ kind: 'weekly' }, ADMIN));
check('admin Send Now weekly delivers to the recipient list', r.success && r.data.to === 3 && mail.length >= 1, JSON.stringify(r).slice(0, 200));
check('sent mail body opens with Bula and closes with Vinaka', mail[0] && /^Bula,/.test(mail[0].body) && /Vinaka,/.test(mail[0].body), mail[0] && String(mail[0].body).slice(0, 30));
r = ctx.sendManagementMealReportNow(Object.assign({ kind: 'monthly' }, STAFF));
check('staff cannot send a management meal report', r.success === false);

r = ctx.setManagementMealReportFlags(Object.assign({ weeklyEnabled: false, monthlyEnabled: true }, ADMIN));
check('admin can turn weekly reports off', r.success && r.data.weeklyEnabled === false && r.data.monthlyEnabled === true, JSON.stringify(r.data));

const trig = ctx.installManagementMealReportTriggers();
check('trigger helper installs weekly + monthly handlers', trig.success === true, JSON.stringify(trig));

const fe = fs.readFileSync(path.join(root, 'public', 'assets', 'r383.js'), 'utf8');
check('Admin UI has add/remove, 10-email cap, send now', /mmr-add/.test(fe) && /mmr-rm/.test(fe) && /10 email/.test(fe) && /Send weekly/.test(fe) && /Send monthly/.test(fe));
check('Admin UI has Custom Report dates, meal/item/department filters, preview, print, CSV, send',
  /Custom Report/.test(fe) && /mmr-from/.test(fe) && /mmr-to/.test(fe) && /mmr-meal/.test(fe) && /mmr-item/.test(fe) && /mmr-dept/.test(fe) &&
  /Generate \/ Preview/.test(fe) && /Print \/ PDF/.test(fe) && /Download CSV/.test(fe) && /Send Now/.test(fe));

// ---- custom date range + filters (3.9.2)
r = ctx.getManagementMealReports(ADMIN);
check('status payload lists dishes and departments for the dropdowns', r.success && Array.isArray(r.data.dishes) && r.data.dishes.indexOf('Chicken Pizza') >= 0 && r.data.dishes.indexOf('Lamb Neck Curry') >= 0 && r.data.dishes.indexOf('Old Inactive Dish') < 0 && Array.isArray(r.data.departments) && r.data.departments.length > 0, JSON.stringify({ dishes: r.data && r.data.dishes, departments: r.data && r.data.departments }).slice(0, 300));
check('default custom range is the last 14 Fiji days', r.data.defaultCustom && r.data.defaultCustom.fromDate === '2026-12-08' && r.data.defaultCustom.toDate === '2026-12-21', JSON.stringify(r.data && r.data.defaultCustom));

r = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: '2026-12-20', toDate: '2026-12-14' }, ADMIN));
check('custom preview rejects from date after to date', r.success === false && /on or before/i.test(r.error || ''), r.error);
r = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: '2025-01-01', toDate: '2026-12-31' }, ADMIN));
check('custom preview rejects a span over 366 days', r.success === false && /366/.test(r.error || ''), r.error);
r = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: '14-12-2026', toDate: '2026-12-20' }, ADMIN));
check('custom preview rejects a non ISO date', r.success === false, r.error);
r = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: '2026-12-14', toDate: '2026-12-20', mealFilter: 'brunch' }, ADMIN));
check('custom preview rejects an unknown meal filter', r.success === false && /Meal filter/i.test(r.error || ''), r.error);

r = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: WEEK_START, toDate: WEEK_END }, ADMIN));
check('admin can preview a custom week with no extra filters', r.success && r.data.kind === 'custom' && r.data.report.meals.dinner === 16 && r.data.report.meals.breakfast === 2, JSON.stringify(r.data && r.data.report && r.data.report.meals));
check('custom preview email opens with Bula and closes with Vinaka', r.success && /^Bula,/.test(r.data.text) && /Vinaka,/.test(r.data.text) && /Daily breakdown/.test(r.data.text), r.data && r.data.text && r.data.text.slice(0, 80));
check('custom preview includes CSV daily rows', r.success && /day,2026-12-14/.test(r.data.csv || ''), r.data && r.data.csv && r.data.csv.slice(0, 120));

r = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: WEEK_START, toDate: WEEK_END, mealFilter: 'breakfast' }, ADMIN));
check('breakfast meal filter counts only breakfast', r.success && r.data.report.meals.breakfast === 2 && r.data.report.meals.lunch === 0 && r.data.report.meals.dinner === 0, JSON.stringify(r.data && r.data.report && r.data.report.meals));

r = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: WEEK_START, toDate: WEEK_END, mealFilter: 'dinner', itemFilter: 'Chicken Pizza' }, ADMIN));
check('dinner dish filter counts only Chicken Pizza', r.success && r.data.report.meals.dinner === 5 && r.data.report.meals.total === 5 && r.data.report.itemCounts.length === 1 && r.data.report.itemCounts[0].item === 'Chicken Pizza' && r.data.report.itemCounts[0].count === 5, JSON.stringify(r.data && r.data.report && { meals: r.data.report.meals, items: r.data.report.itemCounts }));
check('custom email names the meal and dish filters that were applied', r.success && /Filters: meals dinner · items Chicken Pizza · department all/.test(r.data.text) && /Filters: meals dinner · items Chicken Pizza · department all/.test(r.data.html), r.data && r.data.text && (r.data.text.match(/Filters:.*/) || [])[0]);

r = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: WEEK_START, toDate: WEEK_END, mealFilter: 'all', itemFilter: ['Chicken Pizza', 'Lamb Neck'] }, ADMIN));
check('multi dish filter keeps breakfast and lunch and only the chosen dinner dishes', r.success && r.data.report.meals.breakfast === 2 && r.data.report.meals.lunch === 1 && r.data.report.meals.dinner === 7, JSON.stringify(r.data && r.data.report && r.data.report.meals));

r = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: WEEK_START, toDate: WEEK_END, departmentFilter: 'Housekeeping' }, ADMIN));
check('department filter keeps only Housekeeping orders', r.success && r.data.report.byDepartment.length === 1 && r.data.report.byDepartment[0].department === 'Housekeeping' && r.data.report.meals.dinner === 5 && r.data.report.meals.total === 7, JSON.stringify(r.data && r.data.report && { meals: r.data.report.meals, dept: r.data.report.byDepartment }));

r = ctx.previewManagementMealReport(Object.assign({ period: 'custom', fromDate: WEEK_START, toDate: WEEK_END }, STAFF));
check('staff cannot preview a custom management meal report', r.success === false);
r = ctx.sendManagementMealReportNow(Object.assign({ period: 'custom', fromDate: WEEK_START, toDate: WEEK_END, mealFilter: 'dinner', itemFilter: 'Chicken Pizza' }, STAFF));
check('staff cannot send a custom management meal report', r.success === false);

const mailBefore = mail.length;
r = ctx.sendManagementMealReportNow(Object.assign({ period: 'custom', fromDate: WEEK_START, toDate: WEEK_END, mealFilter: 'dinner', itemFilter: 'Chicken Pizza' }, ADMIN));
check('admin Send Now custom delivers to the recipient list', r.success && r.data.to === 3 && mail.length === mailBefore + 1, JSON.stringify(r).slice(0, 220));
check('custom sent mail opens with Bula and closes with Vinaka', mail[mail.length - 1] && /^Bula,/.test(mail[mail.length - 1].body) && /Vinaka,/.test(mail[mail.length - 1].body) && /Chicken Pizza/.test(mail[mail.length - 1].body), mail[mail.length - 1] && String(mail[mail.length - 1].body).slice(0, 80));
check('custom send still respects the 10-email cap', ctx.mmrGetRecipients().length <= 10);

r = ctx.previewManagementMealReport(Object.assign({ kind: 'weekly' }, ADMIN));
check('weekly preview still works after custom reports', r.success && r.data.kind === 'weekly' && /weekly management meal report/.test(r.data.text) && /Chicken Pizza — 5/.test(r.data.text));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
