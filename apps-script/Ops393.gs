/* PCR Staff App 3.9.3 — email typo checks, test-account separation, roster placeholder
 * blocking, and Friday HOD missing-roster reminders.
 * Shared helpers are used by signup, profile, admin users, meal reports, kitchen lists,
 * and roster upload. Test accounts never change the Kitchen Print Sheet layout. */

var OPS393_EMAIL_RE = /^[a-z0-9](?:[a-z0-9._%+\-]*[a-z0-9])?@[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?)+$/;
var OPS393_DOMAIN_TYPOS = {
  'gmail.con': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'yahoo.con': 'yahoo.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'hotmail.con': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'outlook.con': 'outlook.com',
  'outlok.com': 'outlook.com',
  'paradisecoveresortfiji.con': 'paradisecoveresortfiji.com',
  'paradisecoveresort.con': 'paradisecoveresort.com',
  'paradisecoveresortfiji.co': 'paradisecoveresortfiji.com'
};
var OPS393_PLACEHOLDERS = [
  'example person', 'another person', 'sample staff', 'staff name', 'test person',
  'example staff', 'example staff split', 'split shift example', 'third person',
  'sample person', 'test staff', 'your name', 'full name', 'employee name'
];
var OPS393_HOD_REMINDER_ON = 'friday_hod_roster_reminder';
var OPS393_HOD_REMINDER_LOG = 'friday_hod_roster_reminder_last';

function ops393Lower(v) { return String(v == null ? '' : v).trim().toLowerCase(); }
function ops393Truthy(v) {
  if (typeof truthy === 'function') return truthy(v);
  var s = ops393Lower(v);
  return s === 'true' || s === '1' || s === 'yes' || s === 'y' || v === true;
}

/**
 * Strict email check used on signup, profile, admin user create/edit, and meal-report recipients.
 * Returns { ok, email, error, suggestion }.
 */
function validateEmailAddress(raw) {
  var original = String(raw == null ? '' : raw);
  if (!original.trim()) return { ok: false, email: '', error: 'Enter an email address.' };
  if (/\s/.test(original)) return { ok: false, email: original.trim(), error: 'Email addresses cannot contain spaces.' };
  var email = original.trim().toLowerCase();
  if (email.indexOf('..') >= 0) return { ok: false, email: email, error: 'Email addresses cannot contain two dots in a row.' };
  if ((email.match(/@/g) || []).length !== 1) return { ok: false, email: email, error: 'Enter a valid email address with one @.' };
  var parts = email.split('@');
  var local = parts[0] || '', domain = parts[1] || '';
  if (!local || !domain) return { ok: false, email: email, error: 'Enter a valid email address.' };
  if (local.charAt(0) === '.' || local.charAt(local.length - 1) === '.') {
    return { ok: false, email: email, error: 'The name before @ cannot start or end with a dot.' };
  }
  if (domain.indexOf('.') < 0) {
    return { ok: false, email: email, error: 'This email is missing the ending, such as .com. Did you mean ' + email + '.com?' , suggestion: email + '.com' };
  }
  var labels = domain.split('.');
  var tld = labels[labels.length - 1] || '';
  if (!/^[a-z]{2,24}$/.test(tld)) {
    return { ok: false, email: email, error: 'The email ending looks incomplete. Use a real ending such as .com or .fj.' };
  }
  if (/[^a-z0-9._%+\-]/.test(local) || /[^a-z0-9.\-]/.test(domain)) {
    return { ok: false, email: email, error: 'This email contains a character that is not allowed.' };
  }
  if (OPS393_DOMAIN_TYPOS[domain]) {
    var fixed = local + '@' + OPS393_DOMAIN_TYPOS[domain];
    return { ok: false, email: email, error: 'That domain looks mistyped. Did you mean ' + fixed + '?', suggestion: fixed };
  }
  if (!OPS393_EMAIL_RE.test(email)) return { ok: false, email: email, error: 'Enter a valid email address.' };
  return { ok: true, email: email, error: '', suggestion: '' };
}
function validateEmailAddressError(raw) {
  var r = validateEmailAddress(raw);
  return r.ok ? '' : r.error;
}

/** Known test patterns plus the optional Users.isTest flag. */
function isTestAccount(userOrEmail, maybeUser) {
  var user = maybeUser || (userOrEmail && typeof userOrEmail === 'object' ? userOrEmail : null);
  var email = ops393Lower(user ? user.email : userOrEmail);
  if (user && ops393Truthy(user.isTest)) return true;
  if (!email && user) email = ops393Lower(user.userEmail);
  if (!email) return false;
  if (email.indexOf('pcrstaffapp') === 0) return true;
  if (/\+t-/.test(email)) return true;
  if (/^groupit\.paradisecoveresortfiji\+/.test(email)) return true;
  if (email.indexOf('test@') === 0) return true;
  var local = email.split('@')[0] || '';
  if (/(^|[.+_-])test([.+_-]|$)/.test(local)) return true;
  if (user) {
    var name = (String(user.firstName || '') + ' ' + String(user.lastName || '') + ' ' + String(user.preferredName || '') + ' ' + String(user.userName || '')).replace(/\s+/g, ' ').trim();
    if (/\btest\b/i.test(name)) return true;
    if (/^(test test|hod test)$/i.test(name)) return true;
  }
  return false;
}
function testAccountEmailSet() {
  var set = {};
  try {
    sheetToObjects('Users').forEach(function (u) {
      var em = ops393Lower(u.email);
      if (em && isTestAccount(u)) set[em] = 1;
    });
  } catch (e) {}
  return set;
}
function orderIsTestAccount(o, testSet) {
  var em = ops393Lower(o && (o.userEmail || o.email));
  if (em && ((testSet && testSet[em]) || isTestAccount(em))) return true;
  var name = String((o && (o.userName || o.displayName)) || '');
  if (/\btest\b/i.test(name) || /^(test test|hod test)$/i.test(name.replace(/\s+/g, ' ').trim())) return true;
  return false;
}
/** Kitchen lists hide test orders unless an admin asks to include them. */
function kitchenWantsTestRows(p) {
  p = p || {};
  var want = p.includeTest === true || p.includeTest === 'true' || p.includeTest === 1 || p.includeTest === '1';
  if (!want) return false;
  try {
    var u = getRequester(p);
    return !!(u && isAdminPerm(u));
  } catch (e) { return false; }
}
function filterKitchenOrders(orders, p) {
  orders = orders || [];
  var include = kitchenWantsTestRows(p);
  var testSet = testAccountEmailSet();
  var kept = [], hidden = 0;
  orders.forEach(function (o) {
    if (orderIsTestAccount(o, testSet)) {
      hidden++;
      if (include) kept.push(o);
    } else kept.push(o);
  });
  return { orders: kept, hiddenTest: hidden, includeTest: include };
}

function rosterPlaceholderName(name) {
  var n = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
  if (!n) return false;
  if (/\(\s*delete\s+row\s*\)/i.test(n)) return true;
  var key = n.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (OPS393_PLACEHOLDERS.indexOf(key) >= 0) return true;
  if (/^(example|sample|placeholder)\b/.test(key)) return true;
  return false;
}
function rosterPlaceholderError(names) {
  var list = (names || []).filter(Boolean);
  var shown = list.slice(0, 6).join(', ');
  return 'This roster still has template placeholder names' + (shown ? ' (' + shown + (list.length > 6 ? ', …' : '') + ')' : '') +
    '. Delete the example rows from the template, then upload again.';
}
function findRosterPlaceholders(rows) {
  var found = [], seen = {};
  (rows || []).forEach(function (r) {
    var name = String((r && (r.rawName || r.name)) || '').replace(/\s+/g, ' ').trim();
    if (!name || !rosterPlaceholderName(name) || seen[name.toLowerCase()]) return;
    seen[name.toLowerCase()] = 1;
    found.push(name);
  });
  return found;
}
function blockRosterPlaceholders(rows) {
  var names = findRosterPlaceholders(rows);
  if (!names.length) return null;
  return { success: false, error: rosterPlaceholderError(names), placeholders: names, placeholderBlocked: true };
}

function hodReminderEnabled() {
  try {
    var v = ops393Lower(getSetting(OPS393_HOD_REMINDER_ON, 'true') || 'true');
    return v !== 'false' && v !== '0' && v !== 'off' && v !== 'no';
  } catch (e) { return true; }
}
function hodNextMonday(now) {
  now = now || getFijiNow();
  var today = fijiDateString(now);
  var dow = now.getUTCDay(); // 0 Sun … 5 Fri
  var add = dow === 5 ? 3 : ((8 - dow) % 7 || 7);
  if (dow === 1) add = 7;
  return fijiDateString(addFijiDays(now, add));
}
function hodDeptHasWeeklyRoster(dept, monday) {
  monday = String(monday || '');
  try {
    if (typeof r34Uploads === 'function' && typeof r34ActiveIds === 'function') {
      var uploads = r34Uploads(), active = r34ActiveIds(uploads);
      var hit = uploads.some(function (u) {
        return active[String(u.id)] && String(u.kind) === 'weekly' && String(u.periodKey).indexOf(monday) === 0 &&
          (String(u.department).toUpperCase() === 'ALL' || (typeof r34DeptEq === 'function' ? r34DeptEq(u.department, dept) : ops393Lower(u.department) === ops393Lower(dept)));
      });
      if (hit) return true;
    }
  } catch (e) {}
  try {
    var rows = sheetToObjects('Roster Shifts');
    return rows.some(function (s) {
      var d = String(s.date || s.periodKey || '').replace(/^'/, '').slice(0, 10);
      var inWeek = d >= monday && d <= fijiDateString(addFijiDays(new Date(monday + 'T12:00:00Z'), 6));
      if (!inWeek && String(s.periodKey || '').indexOf(monday) !== 0) return false;
      if (String(s.kind || 'weekly') === 'archive') return false;
      return typeof r34DeptEq === 'function' ? r34DeptEq(s.department || s.rosterDept, dept) : ops393Lower(s.department) === ops393Lower(dept);
    });
  } catch (e2) { return false; }
}
function hodActiveDepartments() {
  var depts = {}, users = [];
  try { users = sheetToObjects('Users'); } catch (e) { users = []; }
  users.forEach(function (u) {
    if (!ops393Truthy(u.active) || isTestAccount(u)) return;
    if (typeof isSuperPerm === 'function' && isSuperPerm(u)) return;
    var d = String(u.department || '').trim();
    if (!d) return;
    depts[d] = 1;
  });
  return Object.keys(depts).sort();
}
function hodLeadsForDept(dept) {
  var out = [];
  try {
    sheetToObjects('Users').forEach(function (u) {
      if (!ops393Truthy(u.active) || isTestAccount(u)) return;
      if (!(typeof r34DeptEq === 'function' ? r34DeptEq(u.department, dept) : ops393Lower(u.department) === ops393Lower(dept))) return;
      var lead = false;
      try { lead = typeof isDeptLead === 'function' ? isDeptLead(u) : false; } catch (e) {}
      if (!lead) {
        var perms = String(u.permissions || u.role || '').toLowerCase();
        lead = /\bhod\b/.test(perms) || /\bassistant_hod\b/.test(perms) || ops393Truthy(u.assistantHod);
      }
      if (lead && String(u.email || '').indexOf('@') > 0) out.push(u);
    });
  } catch (e2) {}
  return out;
}
function hodMissingRosterPlan(now) {
  now = now || getFijiNow();
  var monday = hodNextMonday(now);
  var missing = [], uploaded = [];
  hodActiveDepartments().forEach(function (dept) {
    if (hodDeptHasWeeklyRoster(dept, monday)) uploaded.push(dept);
    else missing.push({ department: dept, leads: hodLeadsForDept(dept).map(function (u) {
      return { email: ops393Lower(u.email), name: ((u.firstName || '') + ' ' + (u.lastName || '')).trim() || u.email };
    }) });
  });
  return { monday: monday, weekLabel: monday + ' – ' + fijiDateString(addFijiDays(new Date(monday + 'T12:00:00Z'), 6)), missing: missing, uploaded: uploaded };
}
function hodReminderEmail(dept, weekLabel, hodName) {
  var greet = hodName ? ('Bula ' + hodName + ',') : 'Bula,';
  var body = greet + '\n\n' +
    'This is a friendly reminder that the ' + dept + ' roster for next week (' + weekLabel + ') is not uploaded yet.\n\n' +
    'Please upload it in the PCR Staff App (Department Admin → Weekly roster) so the team can see their shifts.\n\n' +
    'Vinaka,\nPCR Staff App';
  var html = '<p>' + greet.replace(/</g, '') + '</p>' +
    '<p>This is a friendly reminder that the <strong>' + String(dept).replace(/</g, '') + '</strong> roster for next week (' + String(weekLabel).replace(/</g, '') + ') is not uploaded yet.</p>' +
    '<p>Please upload it in the PCR Staff App (Department Admin → Weekly roster) so the team can see their shifts.</p>' +
    '<p>Vinaka,<br>PCR Staff App</p>';
  return { subject: 'PCR Staff App — ' + dept + ' roster for next week', body: body, html: html };
}
function previewMissingRosterDepartments(p) {
  var u = getRequester(p || {});
  if (!u || !isAdminPerm(u)) return { success: false, error: 'Admin permission required' };
  var plan = hodMissingRosterPlan();
  return { success: true, data: {
    enabled: hodReminderEnabled(),
    monday: plan.monday,
    weekLabel: plan.weekLabel,
    missing: plan.missing,
    uploaded: plan.uploaded,
    lastRun: (function () { try { return String(getSetting(OPS393_HOD_REMINDER_LOG, '') || ''); } catch (e) { return ''; } })(),
    fijiNow: formatFiji(getFijiNow())
  } };
}
function setFridayHodReminder(p) {
  var u = getRequester(p || {});
  if (!u || !isAdminPerm(u)) return { success: false, error: 'Admin permission required' };
  var on = !(p.enabled === false || p.enabled === 'false' || p.enabled === 0 || p.enabled === '0' || p.enabled === 'off');
  setSetting(OPS393_HOD_REMINDER_ON, on ? 'true' : 'false', u.email);
  return previewMissingRosterDepartments(p);
}
function sendMissingRosterHODReminders(p) {
  p = p || {};
  var manual = p.manual === true || p.manual === 'true' || p.force === true;
  if (!manual) {
    var actor = null;
    try { actor = getRequester(p); } catch (e) {}
    if (actor && !isAdminPerm(actor) && p.scheduled !== true) return { success: false, error: 'Admin permission required' };
  } else {
    var admin = getRequester(p);
    if (!admin || !isAdminPerm(admin)) return { success: false, error: 'Admin permission required' };
  }
  if (!hodReminderEnabled() && p.scheduled === true) return { success: true, data: { skipped: true, reason: 'Friday HOD reminders are off' } };
  var plan = hodMissingRosterPlan();
  var sent = [], skipped = [];
  plan.missing.forEach(function (row) {
    if (!row.leads.length) { skipped.push({ department: row.department, reason: 'no HOD email' }); return; }
    row.leads.forEach(function (lead) {
      if (isTestAccount(lead.email, lead)) { skipped.push({ department: row.department, email: lead.email, reason: 'test account' }); return; }
      var mail = hodReminderEmail(row.department, plan.weekLabel, lead.name);
      var r = { sent: false };
      try { r = sendAppMail(lead.email, mail.subject, mail.body, 'notice', mail.html); } catch (eM) { r = { sent: false, error: String(eM.message || eM) }; }
      sent.push({ department: row.department, email: lead.email, sent: !!(r && r.sent), subject: mail.subject, body: mail.body });
    });
  });
  try { setSetting(OPS393_HOD_REMINDER_LOG, formatFiji(getFijiNow()), 'system'); } catch (eS) {}
  return { success: true, data: { monday: plan.monday, weekLabel: plan.weekLabel, missing: plan.missing.map(function (m) { return m.department; }), sent: sent, skipped: skipped, fijiNow: formatFiji(getFijiNow()) } };
}
function hodReminderTick() {
  var now = getFijiNow();
  if (now.getUTCDay() !== 5) return { idle: true, reason: 'not Friday' };
  if (now.getUTCHours() < 14) return { idle: true, reason: 'before 14:00 Fiji' };
  if (!hodReminderEnabled()) return { skipped: true, reason: 'off' };
  var key = 'hodfri_' + fijiDateString(now);
  try {
    var props = PropertiesService.getScriptProperties();
    if (props.getProperty(key)) return { skipped: true, reason: 'already sent today' };
    props.setProperty(key, nowIso());
  } catch (e) {}
  return sendMissingRosterHODReminders({ scheduled: true });
}

function setUserTestFlag(p) {
  var actor = getRequester(p || {});
  if (!actor || !isAdminPerm(actor)) return { success: false, error: 'Admin permission required' };
  var email = ops393Lower(p.targetEmail || p.email);
  var u = findUserByEmail(email);
  if (!u) return { success: false, error: 'User not found' };
  try { ensureColumns(getSS().getSheetByName('Users'), ['isTest']); } catch (e) {}
  var on = p.isTest === true || p.isTest === 'true' || p.isTest === 1 || p.isTest === '1';
  updateRowById('Users', u.id, { isTest: on ? 'TRUE' : 'FALSE' });
  var fresh = findUserByEmail(email);
  var out = typeof v3UserOut === 'function' ? v3UserOut(fresh) : publicUser(fresh);
  if (out) out.isTest = isTestAccount(fresh);
  return { success: true, data: { user: out } };
}

function routeOps393(action, p) {
  var map = {
    previewMissingRosterDepartments: previewMissingRosterDepartments,
    sendMissingRosterHODReminders: function (q) { return sendMissingRosterHODReminders(Object.assign({}, q, { manual: true })); },
    setFridayHodReminder: setFridayHodReminder,
    setUserTestFlag: setUserTestFlag,
    validateEmailAddress: function (q) { return { success: true, data: validateEmailAddress(q.email || q.value) }; }
  };
  var fn = map[action];
  if (!fn) return null;
  try { return fn(p || {}); } catch (e) { return { success: false, error: String((e && e.message) || e) }; }
}
