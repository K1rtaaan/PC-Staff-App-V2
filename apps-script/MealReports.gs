/* PCR Staff App 3.9.2 — Management Meal Reports (weekly W.E. Sunday + monthly + custom date range).
 * Recipients live in App Settings `report_recipients` (JSON array, max 10). Unset → the 3 default emails.
 * Weekly / monthly sends can be turned off. Admin / superadmin only for reads and writes.
 * Automatic runs: Monday 7:00 Fiji (weekly) and the 1st of the month 7:00 Fiji (monthly), via pushTick
 * and optional dedicated triggers from installManagementMealReportTriggers().
 * 3.9.2: custom from/to dates with meal, dish and department filters (preview, print/CSV, send now). */

var MMR_MAX = 10;
var MMR_KEY = 'report_recipients';
var MMR_WEEKLY_ON = 'weekly_report_enabled';
var MMR_MONTHLY_ON = 'monthly_report_enabled';
var MMR_DEFAULTS = [
  'it@paradisecoveresortfiji.com',
  'it2.paradisecoveresort@gmail.com',
  'leanne@paradisecoveresortfiji.com'
];
var MMR_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var MMR_MEALS = { breakfast: 'Breakfast Orders', lunch: 'Lunch Orders', dinner: 'Dinner Orders' };
var MMR_MAX_SPAN = 366;
var MMR_MEAL_FILTERS = { all: 1, breakfast: 1, lunch: 1, dinner: 1 };

function mmrLower(v) { return String(v == null ? '' : v).trim().toLowerCase(); }
function mmrDate(v) {
  var m = String(v == null ? '' : v).replace(/^'/, '').match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}
function mmrEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function mmrValidEmail(email) {
  if (typeof validateEmailAddress === 'function') return validateEmailAddress(email).ok;
  return MMR_EMAIL_RE.test(mmrLower(email));
}
function mmrFlagOn(key) {
  var v = mmrLower(getSetting(key, 'true') || 'true');
  return v !== 'false' && v !== '0' && v !== 'off' && v !== 'no';
}
function mmrAdmin(p) {
  var u = getRequester(p || {});
  if (!u || !isAdminPerm(u)) return null;
  return u;
}
function mmrParseList(raw) {
  raw = String(raw == null ? '' : raw).trim();
  if (!raw) return null;
  try {
    var j = JSON.parse(raw);
    if (Array.isArray(j)) return j;
  } catch (e) {}
  return raw.split(/[,;\n]+/);
}
/** Normalise, lower-case, drop blanks. Does not enforce the cap (caller does). */
function mmrCleanEmails(list) {
  var out = [], seen = {};
  (list || []).forEach(function (item) {
    var email = mmrLower(typeof item === 'string' ? item : (item && item.email));
    if (!email || seen[email]) return;
    seen[email] = 1;
    out.push(email);
  });
  return out;
}
function mmrStoredRaw() {
  try { return String(getSetting(MMR_KEY, '') || '').trim(); } catch (e) { return ''; }
}
function mmrIsCustomized() { return !!mmrStoredRaw(); }
/** Current recipient list. Unset / blank setting → the 3 defaults. */
function mmrGetRecipients() {
  var raw = mmrStoredRaw();
  if (!raw) return MMR_DEFAULTS.slice();
  return mmrCleanEmails(mmrParseList(raw) || []).slice(0, MMR_MAX);
}
function mmrSaveList(list, byEmail) {
  var clean = mmrCleanEmails(list);
  setSetting(MMR_KEY, JSON.stringify(clean), byEmail || 'admin');
  try { setSetting('weekly_report_to', clean.join(','), byEmail || 'admin'); } catch (e) {}
  return clean;
}
function mmrValidateNewList(list) {
  var raw = Array.isArray(list) ? list : mmrParseList(list) || [];
  var cleaned = [], seen = {};
  for (var i = 0; i < raw.length; i++) {
    var email = mmrLower(typeof raw[i] === 'string' ? raw[i] : (raw[i] && raw[i].email));
    if (!email) continue;
    if (!mmrValidEmail(email)) {
      var why = (typeof validateEmailAddress === 'function' && validateEmailAddress(email).error) || 'Enter a valid email address.';
      return { ok: false, error: why };
    }
    if (seen[email]) return { ok: false, error: 'That email is already on the list.' };
    seen[email] = 1;
    cleaned.push(email);
  }
  if (cleaned.length > MMR_MAX) return { ok: false, error: 'You can add up to 10 email addresses only.' };
  return { ok: true, emails: cleaned };
}

function mmrIsTestEmail(email) {
  if (typeof isTestAccount === 'function') return isTestAccount(email);
  email = mmrLower(email);
  if (!email) return false;
  if (email.indexOf('pcrstaffapp') === 0) return true;
  if (/\+t-/.test(email)) return true;
  if (/^groupit\.paradisecoveresortfiji\+/.test(email)) return true;
  var local = email.split('@')[0] || '';
  if (/(^|[.+_-])test([.+_-]|$)/.test(local)) return true;
  return false;
}
function mmrTestEmailSet() {
  if (typeof testAccountEmailSet === 'function') return testAccountEmailSet();
  var set = {};
  try {
    sheetToObjects('Users').forEach(function (u) {
      var em = mmrLower(u.email);
      var name = (String(u.firstName || '') + ' ' + String(u.lastName || '') + ' ' + String(u.preferredName || '')).toUpperCase();
      if (mmrIsTestEmail(em) || /\bTEST\b/.test(name)) set[em] = 1;
    });
  } catch (e) {}
  return set;
}
function mmrSkipOrder(o, testSet) {
  if (typeof orderIsTestAccount === 'function') return orderIsTestAccount(o, testSet);
  var em = mmrLower(o && o.userEmail);
  if (mmrIsTestEmail(em) || (testSet && testSet[em])) return true;
  return false;
}
function mmrCounted(meal, o) {
  if (typeof v3CountRow === 'function') return v3CountRow(meal, o);
  var st = String((o && o.status) || '');
  if (meal === 'breakfast' && typeof countsInBreakfastTotal === 'function') return countsInBreakfastTotal(o);
  if (typeof countedMealStatus === 'function') return countedMealStatus(st);
  return st && st !== 'cancelled' && st !== 'rejected' && st !== 'declined' && st !== 'late_pending' && st !== 'special_pending';
}
function mmrSafeRows(name) {
  var live = [];
  try { live = sheetToObjects(name) || []; } catch (e) { live = []; }
  if ((name === 'Breakfast Orders' || name === 'Lunch Orders' || name === 'Dinner Orders') && typeof maReadArchiveMealRows === 'function') {
    try {
      var archived = maReadArchiveMealRows(name) || [];
      if (archived.length) {
        var seen = {};
        live.forEach(function (o) { if (o && o.id) seen[String(o.id)] = 1; });
        archived.forEach(function (o) { if (o && o.id && !seen[String(o.id)]) live.push(o); });
      }
    } catch (eA) {}
  }
  return live;
}

/** Previous completed Mon–Sun (PCR W.E. Sunday). On Sunday the week still in progress is not used. */
function mmrWeeklyWindow(now) {
  now = now || getFijiNow();
  var dow = now.getUTCDay();
  var daysSinceSunday = dow === 0 ? 7 : dow;
  var end = addFijiDays(now, -daysSinceSunday);
  var start = addFijiDays(end, -6);
  return { kind: 'weekly', start: fijiDateString(start), end: fijiDateString(end), we: fijiDateString(end),
    label: 'W.E. ' + fijiDateString(end), days: 7 };
}
/** Previous calendar month in Fiji. */
function mmrMonthlyWindow(now) {
  now = now || getFijiNow();
  var y = now.getUTCFullYear(), m = now.getUTCMonth();
  var firstThis = new Date(Date.UTC(y, m, 1, 12, 0, 0));
  var lastPrev = addFijiDays(firstThis, -1);
  var firstPrev = new Date(Date.UTC(lastPrev.getUTCFullYear(), lastPrev.getUTCMonth(), 1, 12, 0, 0));
  var start = fijiDateString(firstPrev), end = fijiDateString(lastPrev);
  var days = Math.round((Date.parse(end + 'T12:00:00Z') - Date.parse(start + 'T12:00:00Z')) / 86400000) + 1;
  return { kind: 'monthly', start: start, end: end, we: '', label: start.slice(0, 7), days: days };
}
function mmrWindow(kind, now) {
  return String(kind) === 'monthly' ? mmrMonthlyWindow(now) : mmrWeeklyWindow(now);
}
function mmrInRange(d, win) {
  d = mmrDate(d);
  return !!d && d >= win.start && d <= win.end;
}
function mmrIsoOk(s) {
  s = String(s || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var t = Date.parse(s + 'T12:00:00Z');
  if (isNaN(t)) return false;
  var d = new Date(t);
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2) === s;
}
function mmrSpanDays(from, to) {
  return Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000) + 1;
}
function mmrNormDish(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }
function mmrDeptEq(a, b) {
  if (typeof normDept === 'function') return normDept(a) === normDept(b);
  return mmrLower(a) === mmrLower(b);
}
/** Last 14 Fiji days, inclusive of today. */
function mmrDefaultCustomRange(now) {
  now = now || getFijiNow();
  return { fromDate: fijiDateString(addFijiDays(now, -13)), toDate: fijiDateString(now) };
}
function mmrCustomWindow(fromDate, toDate) {
  fromDate = mmrDate(fromDate);
  toDate = mmrDate(toDate);
  if (!fromDate || !toDate) return { ok: false, error: 'Choose a from date and a to date.' };
  if (!mmrIsoOk(fromDate) || !mmrIsoOk(toDate)) return { ok: false, error: 'Enter dates as YYYY-MM-DD.' };
  if (fromDate > toDate) return { ok: false, error: 'From date must be on or before the to date.' };
  var days = mmrSpanDays(fromDate, toDate);
  if (days > MMR_MAX_SPAN) return { ok: false, error: 'Choose a date range of 366 days or fewer.' };
  return { ok: true, window: { kind: 'custom', start: fromDate, end: toDate, we: '', label: fromDate + ' to ' + toDate, days: days } };
}
function mmrParseItemFilter(raw) {
  if (raw == null || raw === '') return [];
  if (typeof raw === 'string') {
    var s = raw.trim();
    if (!s || /^all(\s+items)?$/i.test(s)) return [];
    try {
      var j = JSON.parse(s);
      if (Array.isArray(j)) raw = j;
      else raw = s.split(/[,;|]+/);
    } catch (e) { raw = s.split(/[,;|]+/); }
  }
  if (!Array.isArray(raw)) raw = [raw];
  var out = [], seen = {};
  raw.forEach(function (item) {
    var name = String(item == null ? '' : item).trim();
    if (!name || /^all(\s+items)?$/i.test(name)) return;
    var key = mmrNormDish(name);
    if (seen[key]) return;
    seen[key] = 1;
    out.push(name);
  });
  return out;
}
function mmrItemMatch(dish, items) {
  if (!items || !items.length) return true;
  var key = mmrNormDish(dish);
  for (var i = 0; i < items.length; i++) if (mmrNormDish(items[i]) === key) return true;
  return false;
}
function mmrNormMealFilter(v) {
  var m = mmrLower(v || 'all');
  if (!m || m === 'all meals') return 'all';
  return MMR_MEAL_FILTERS[m] ? m : '';
}
function mmrNormDeptFilter(v) {
  var d = String(v == null ? '' : v).trim();
  if (!d || /^all(\s+departments)?$/i.test(d)) return '';
  return d;
}
function mmrParseFilters(p) {
  p = p || {};
  var meal = mmrNormMealFilter(p.mealFilter);
  if (!meal) return { ok: false, error: 'Meal filter must be all, breakfast, lunch or dinner.' };
  return {
    ok: true,
    meal: meal,
    items: mmrParseItemFilter(p.itemFilter),
    dept: mmrNormDeptFilter(p.departmentFilter)
  };
}
function mmrKindOf(p) {
  var k = mmrLower((p && (p.period || p.kind)) || 'weekly');
  if (k === 'monthly') return 'monthly';
  if (k === 'custom') return 'custom';
  return 'weekly';
}
function mmrResolveRequest(p) {
  p = p || {};
  var kind = mmrKindOf(p);
  var filters = mmrParseFilters(p);
  if (!filters.ok) return filters;
  if (kind !== 'custom') {
    return { ok: true, kind: kind, opts: { meal: 'all', items: [], dept: '' } };
  }
  var fromDate = p.fromDate || p.from || p.start;
  var toDate = p.toDate || p.to || p.end;
  if (!fromDate || !toDate) {
    var def = mmrDefaultCustomRange();
    fromDate = fromDate || def.fromDate;
    toDate = toDate || def.toDate;
  }
  var win = mmrCustomWindow(fromDate, toDate);
  if (!win.ok) return win;
  return { ok: true, kind: 'custom', opts: { window: win.window, meal: filters.meal, items: filters.items, dept: filters.dept,
    fromDate: win.window.start, toDate: win.window.end, mealFilter: filters.meal, itemFilter: filters.items, departmentFilter: filters.dept } };
}
function mmrAvailableDishes() {
  var seen = {}, out = [];
  function add(name) {
    name = String(name || '').trim();
    if (!name) return;
    var key = mmrNormDish(name);
    if (seen[key]) return;
    seen[key] = 1;
    out.push(name);
  }
  mmrSafeRows('Dinner Menus').forEach(function (r) {
    if (r.active !== undefined && r.active !== '' && !truthy(r.active)) return;
    add(r.itemName || r.name);
  });
  mmrSafeRows('Dinner Orders').forEach(function (o) { add(o.mealChoice); });
  out.sort(function (a, b) { return a.localeCompare(b); });
  return out;
}
function mmrAvailableDepartments() {
  var seen = {}, out = [];
  function add(name) {
    name = String(name || '').trim();
    if (!name) return;
    var key = mmrLower(name);
    if (seen[key]) return;
    seen[key] = 1;
    out.push(name);
  }
  try {
    if (typeof r34DeptList === 'function') r34DeptList().forEach(add);
  } catch (e) {}
  mmrSafeRows('Users').forEach(function (u) { add(u.department); });
  Object.keys(MMR_MEALS).forEach(function (meal) {
    mmrSafeRows(MMR_MEALS[meal]).forEach(function (o) { add(o.department); });
  });
  out.sort(function (a, b) { return a.localeCompare(b); });
  return out;
}
function mmrFilterNote(filters) {
  filters = filters || {};
  var meal = filters.meal || filters.mealFilter || 'all';
  var items = filters.items || filters.itemFilter || [];
  var dept = filters.dept || filters.departmentFilter || '';
  var bits = [];
  bits.push('meals ' + (meal && meal !== 'all' ? meal : 'all'));
  bits.push('items ' + (items && items.length ? items.join(', ') : 'all'));
  bits.push('department ' + (dept || 'all'));
  return bits.join(' · ');
}
function mmrDayList(win) {
  var out = [], d = new Date(win.start + 'T12:00:00Z'), guard = 0;
  while (fijiDateString(d) <= win.end && guard++ < 400) {
    out.push(fijiDateString(d));
    d = addFijiDays(d, 1);
  }
  return out;
}

function mmrNoteText(o) {
  var n = String((o && (o.specialNote || o.notes || o.reason)) || '').replace(/\s+/g, ' ').trim();
  if (!n) return '';
  if (/^\s*\[(On behalf|Ordered by)/i.test(n)) return '';
  return n;
}
function mmrIsDietNote(n) {
  n = String(n || '');
  if (!n) return false;
  return /allerg|diet|vegetar|vegan|gluten|halal|kosher|dairy|nut|pork|seafood|intoleran|no\s+\w+/i.test(n);
}

function mmrBuildReport(kind, now, opts) {
  opts = opts || {};
  var filters = {
    meal: opts.meal || 'all',
    items: opts.items || [],
    dept: opts.dept || ''
  };
  var win = (String(kind) === 'custom' && opts.window) ? opts.window : mmrWindow(kind, now);
  var days = mmrDayList(win);
  var testSet = mmrTestEmailSet();
  var byDay = {};
  days.forEach(function (d) { byDay[d] = { date: d, breakfast: 0, lunch: 0, dinner: 0, total: 0 }; });
  var meals = { breakfast: 0, lunch: 0, dinner: 0, total: 0 };
  var dishes = {}, byDept = {}, diners = {}, late = 0, behalf = 0, cancelled = 0, dietNotes = 0;
  var lateReq = 0;

  Object.keys(MMR_MEALS).forEach(function (meal) {
    if (filters.meal !== 'all' && filters.meal !== meal) return;
    mmrSafeRows(MMR_MEALS[meal]).forEach(function (o) {
      if (!mmrInRange(o.serviceDate, win)) return;
      if (mmrSkipOrder(o, testSet)) return;
      if (filters.dept && !mmrDeptEq(o.department, filters.dept)) return;
      if (meal === 'dinner' && filters.items.length) {
        var chosen = String(o.mealChoice || 'Standard').trim() || 'Standard';
        if (!mmrItemMatch(chosen, filters.items)) return;
      }
      var st = String(o.status || ''), t = String(o.orderType || '');
      if (st === 'cancelled') cancelled++;
      if (t === 'late_request' || t === 'late_leader' || truthy(o.late)) lateReq++;
      if (!mmrCounted(meal, o)) return;
      meals[meal]++; meals.total++;
      var ds = mmrDate(o.serviceDate);
      if (byDay[ds]) { byDay[ds][meal]++; byDay[ds].total++; }
      var em = mmrLower(o.userEmail) || ('name:' + mmrLower(o.userName));
      diners[em] = 1;
      var dp = String(o.department || '(none)').trim() || '(none)';
      if (!byDept[dp]) byDept[dp] = { breakfast: 0, lunch: 0, dinner: 0, total: 0 };
      byDept[dp][meal]++; byDept[dp].total++;
      if (truthy(o.late) || t === 'late_request' || t === 'late_leader') late++;
      if (t === 'behalf' || t === 'late_leader' || o.orderedBy || /^\s*\[(On behalf|Ordered by)/i.test(String(o.notes || ''))) behalf++;
      var note = mmrNoteText(o);
      if (note && (String(o.specialNote || '').trim() || mmrIsDietNote(note))) dietNotes++;
      if (meal === 'dinner') {
        var dish = String(o.mealChoice || 'Standard').trim() || 'Standard';
        dishes[dish] = (dishes[dish] || 0) + 1;
      }
    });
  });

  var dayRows = days.map(function (d) { return byDay[d]; });
  var peak = dayRows[0] || { date: win.start, total: 0 }, low = dayRows[0] || { date: win.start, total: 0 };
  dayRows.forEach(function (r) {
    if (r.total > peak.total) peak = r;
    if (r.total < low.total) low = r;
  });
  var dailyAvg = days.length ? Math.round((meals.total / days.length) * 10) / 10 : 0;

  var dishList = Object.keys(dishes).map(function (k) { return { item: k, count: dishes[k] }; });
  dishList.sort(function (a, b) { return b.count - a.count || a.item.localeCompare(b.item); });
  var most = dishList.slice(0, 5);
  var least = dishList.slice().sort(function (a, b) { return a.count - b.count || a.item.localeCompare(b.item); }).slice(0, 5);

  var deptRows = Object.keys(byDept).sort().map(function (d) {
    return { department: d, breakfast: byDept[d].breakfast, lunch: byDept[d].lunch, dinner: byDept[d].dinner, total: byDept[d].total };
  });

  var rosterDays = {}, rosterPeople = {}, rosteredStaffDays = 0, rosterDates = {};
  mmrSafeRows('Roster Shifts').forEach(function (s) {
    var ds = mmrDate(s.date);
    if (!mmrInRange(ds, win)) return;
    if (filters.dept && s.department && !mmrDeptEq(s.department, filters.dept)) return;
    rosterDates[ds] = 1;
    if (truthy(s.dayOff) || String(s.dayOff).toLowerCase() === 'yes' || String(s.dayOff) === 'DO') return;
    var who = mmrLower(s.userEmail) || mmrLower(s.userName) || mmrLower(s.rawName);
    if (!who) return;
    var key = who + '|' + ds;
    if (rosterDays[key]) return;
    rosterDays[key] = 1;
    rosterPeople[who] = 1;
    rosteredStaffDays++;
  });
  var rosteredDates = Object.keys(rosterDates).length;
  var rosterNote = '';
  if (!rosteredDates) rosterNote = 'No roster shifts were found for this period.';
  else if (rosteredDates < days.length) rosterNote = 'Roster coverage is partial (' + rosteredDates + ' of ' + days.length + ' days).';
  else rosterNote = 'Roster coverage is complete for this period.';
  var uniqueRostered = Object.keys(rosterPeople).length;
  var uniqueDiners = Object.keys(diners).length;
  var uptake = rosteredStaffDays ? Math.round((meals.total / rosteredStaffDays) * 1000) / 10 : null;

  var leave = { total: 0, approved: 0, pending: 0, declined: 0, cancelled: 0 };
  mmrSafeRows('Leave Requests').forEach(function (r) {
    var start = mmrDate(r.startDate), end = mmrDate(r.endDate) || start, created = mmrDate(r.createdAt);
    var overlap = start && !(end < win.start || start > win.end);
    if (!overlap && !mmrInRange(created, win)) return;
    if (mmrSkipOrder(r, testSet)) return;
    if (filters.dept && r.department && !mmrDeptEq(r.department, filters.dept)) return;
    leave.total++;
    var st = mmrLower(r.status || r.mgmtStatus || '');
    if (st === 'approved') leave.approved++;
    else if (st === 'cancelled') leave.cancelled++;
    else if (st === 'rejected' || st === 'declined') leave.declined++;
    else leave.pending++;
  });

  var boat = { bookings: 0, cancelled: 0, seats: 0, resort: 0 };
  var runs = {};
  mmrSafeRows('Boat Runs').forEach(function (r) { runs[r.id] = r; });
  mmrSafeRows('Boat Bookings').forEach(function (b) {
    var run = runs[b.runId] || {};
    var ds = mmrDate(run.date || b.travelDate || b.date || b.runDate || b.createdAt);
    if (!mmrInRange(ds, win)) return;
    if (mmrSkipOrder(b, testSet)) return;
    if (String(b.status) === 'cancelled') { boat.cancelled++; return; }
    boat.bookings++;
    boat.seats += Number(b.seats || 1);
  });
  mmrSafeRows('Resort Boat Bookings').forEach(function (b) {
    var ds = mmrDate(b.travelDate || b.date || b.createdAt);
    if (!mmrInRange(ds, win)) return;
    if (mmrSkipOrder(b, testSet)) return;
    if (String(b.status) !== 'cancelled' && String(b.status) !== 'rejected') boat.resort++;
  });

  var feedback = 0, ratings = 0;
  mmrSafeRows('Chef Feedback').forEach(function (f) {
    if (!mmrInRange(f.createdAt, win) && !mmrInRange(f.mealDate, win)) return;
    if (mmrSkipOrder(f, testSet)) return;
    if (filters.dept && f.department && !mmrDeptEq(f.department, filters.dept)) return;
    if (String(f.kind) === 'rating') ratings++;
    else feedback++;
  });
  var suggestions = 0;
  mmrSafeRows('Suggestions').forEach(function (s) {
    if (!mmrInRange(s.createdAt, win)) return;
    if (mmrSkipOrder(s, testSet)) return;
    suggestions++;
  });

  return {
    kind: win.kind, window: win, meals: meals, byDay: dayRows, dailyAverage: dailyAvg,
    peakDay: { date: peak.date, total: peak.total }, lowestDay: { date: low.date, total: low.total },
    uniqueDiners: uniqueDiners, mostOrdered: most, leastOrdered: least, itemCounts: dishList, byDepartment: deptRows,
    filters: { mealFilter: filters.meal, itemFilter: filters.items.slice(), departmentFilter: filters.dept },
    roster: { staffDays: rosteredStaffDays, uniqueStaff: uniqueRostered, daysCovered: rosteredDates, daysInPeriod: days.length,
      uptakePct: uptake, note: rosterNote, missing: !rosteredDates, partial: rosteredDates > 0 && rosteredDates < days.length },
    ops: { late: late, lateRequests: lateReq, behalf: behalf, cancelled: cancelled, dietNotes: dietNotes,
      leave: leave, boat: boat, chefFeedback: feedback, chefRatings: ratings, suggestions: suggestions },
    kitchenCheckoff: (typeof kcoReportSummary === 'function' ? kcoReportSummary(win, filters) : { hasData: false })
  };
}

function mmrPct(n) { return n == null ? '—' : (Math.round(n * 10) / 10) + '%'; }
function mmrKindWord(kind) {
  if (kind === 'monthly') return 'monthly';
  if (kind === 'custom') return 'custom';
  return 'weekly';
}
function mmrPeriodLabel(w) {
  if (w.kind === 'weekly') return w.label + ' (' + w.start + ' to ' + w.end + ')';
  return w.start + ' to ' + w.end;
}
function mmrFormatText(rep) {
  var w = rep.window, L = [];
  L.push('Bula,');
  L.push('');
  L.push('Here is the ' + mmrKindWord(w.kind) + ' management meal report for ' + mmrPeriodLabel(w) + '.');
  if (w.kind === 'custom') L.push('Filters: ' + mmrFilterNote(rep.filters) + '.');
  if (rep.archiveNote) L.push(rep.archiveNote);
  L.push('');
  L.push('Meals ordered vs staff rostered');
  L.push('Breakfast: ' + rep.meals.breakfast);
  L.push('Lunch: ' + rep.meals.lunch);
  L.push('Dinner: ' + rep.meals.dinner);
  L.push('Total valid orders: ' + rep.meals.total);
  L.push('Daily average: ' + rep.dailyAverage);
  L.push('Peak day: ' + rep.peakDay.date + ' (' + rep.peakDay.total + ')');
  L.push('Lowest day: ' + rep.lowestDay.date + ' (' + rep.lowestDay.total + ')');
  L.push('Unique diners: ' + rep.uniqueDiners);
  if (rep.roster.missing) {
    L.push(rep.roster.note);
  } else {
    L.push('Rostered staff-days: ' + rep.roster.staffDays + ' · unique staff: ' + rep.roster.uniqueStaff);
    L.push('Meal uptake: ' + mmrPct(rep.roster.uptakePct) + ' (valid orders ÷ rostered staff-days)');
    L.push(rep.roster.note);
  }
  L.push('');
  L.push('Most ordered dinner dishes');
  if (!rep.mostOrdered.length) L.push('  None in this period.');
  rep.mostOrdered.forEach(function (d, i) { L.push('  ' + (i + 1) + '. ' + d.item + ' — ' + d.count); });
  L.push('Least ordered dinner dishes');
  if (!rep.leastOrdered.length) L.push('  None in this period.');
  rep.leastOrdered.forEach(function (d, i) { L.push('  ' + (i + 1) + '. ' + d.item + ' — ' + d.count); });
  if (w.kind === 'custom') {
    L.push('');
    L.push('Filtered item counts');
    var items = rep.itemCounts || [];
    if (!items.length) L.push('  None in this period.');
    items.forEach(function (d) { L.push('  ' + d.item + ' — ' + d.count); });
    L.push('');
    L.push('Daily breakdown (breakfast / lunch / dinner / total)');
    (rep.byDay || []).forEach(function (r) {
      L.push('  ' + r.date + ': ' + r.breakfast + ' / ' + r.lunch + ' / ' + r.dinner + ' / ' + r.total);
    });
  }
  L.push('');
  L.push('Department breakdown (breakfast / lunch / dinner / total)');
  if (!rep.byDepartment.length) L.push('  None in this period.');
  rep.byDepartment.forEach(function (d) {
    L.push('  ' + d.department + ': ' + d.breakfast + ' / ' + d.lunch + ' / ' + d.dinner + ' / ' + d.total);
  });
  L.push('');
  L.push('Operational summary');
  L.push('Late meal requests / late orders: ' + rep.ops.lateRequests + ' / ' + rep.ops.late);
  L.push('Ordered on behalf: ' + rep.ops.behalf);
  L.push('Cancellations: ' + rep.ops.cancelled);
  L.push('Dietary / allergy notes: ' + rep.ops.dietNotes);
  L.push('Leave requests: ' + rep.ops.leave.total + ' (approved ' + rep.ops.leave.approved + ', pending ' + rep.ops.leave.pending +
    ', declined ' + rep.ops.leave.declined + ', cancelled ' + rep.ops.leave.cancelled + ')');
  L.push('Boat bookings: ' + rep.ops.boat.bookings + ' (' + rep.ops.boat.seats + ' seats), cancelled ' + rep.ops.boat.cancelled +
    ', resort boat ' + rep.ops.boat.resort);
  L.push('Chef feedback: ' + rep.ops.chefFeedback + ' · dinner ratings: ' + rep.ops.chefRatings + ' · suggestions: ' + rep.ops.suggestions);
  if (rep.kitchenCheckoff && rep.kitchenCheckoff.hasData) {
    L.push('');
    L.push('Kitchen Collection & Waitlist (Trial)');
    L.push('Ordered: ' + rep.kitchenCheckoff.ordered);
    L.push('Collected: ' + rep.kitchenCheckoff.collected);
    L.push('Waitlist / spare plates: ' + rep.kitchenCheckoff.waitlistSpare +
      ' (released ' + rep.kitchenCheckoff.waitlistReleased + ', walk-in ' + rep.kitchenCheckoff.walkinsServed + ')');
  }
  L.push('');
  L.push('Vinaka,');
  L.push('PCR Staff App');
  return L.join('\n');
}
function mmrFormatHtml(rep) {
  var w = rep.window;
  var title = (w.kind === 'monthly' ? 'Monthly' : w.kind === 'custom' ? 'Custom' : 'Weekly') + ' management meal report';
  var period = w.kind === 'weekly' ? (w.label + ' · ' + w.start + ' to ' + w.end) : (w.start + ' to ' + w.end);
  function row(k, v) { return '<tr><td style="padding:4px 8px;color:#334155">' + mmrEsc(k) + '</td><td style="padding:4px 8px;font-weight:600">' + mmrEsc(v) + '</td></tr>'; }
  function dishRows(list) {
    if (!list.length) return '<tr><td colspan="2" style="padding:4px 8px;color:#64748b">None in this period.</td></tr>';
    return list.map(function (d, i) {
      return '<tr><td style="padding:4px 8px">' + (i + 1) + '. ' + mmrEsc(d.item) + '</td><td style="padding:4px 8px;font-weight:600">' + d.count + '</td></tr>';
    }).join('');
  }
  var dept = !rep.byDepartment.length ? '<tr><td colspan="5" style="padding:4px 8px;color:#64748b">None in this period.</td></tr>' :
    rep.byDepartment.map(function (d) {
      return '<tr><td style="padding:4px 8px">' + mmrEsc(d.department) + '</td><td style="padding:4px 8px">' + d.breakfast +
        '</td><td style="padding:4px 8px">' + d.lunch + '</td><td style="padding:4px 8px">' + d.dinner +
        '</td><td style="padding:4px 8px;font-weight:600">' + d.total + '</td></tr>';
    }).join('');
  var rosterHtml = rep.roster.missing
    ? '<p style="margin:8px 0;color:#92400e">' + mmrEsc(rep.roster.note) + '</p>'
    : ('<p style="margin:8px 0">Rostered staff-days: <strong>' + rep.roster.staffDays + '</strong> · unique staff: <strong>' +
      rep.roster.uniqueStaff + '</strong><br>Meal uptake: <strong>' + mmrEsc(mmrPct(rep.roster.uptakePct)) +
      '</strong> (valid orders ÷ rostered staff-days)<br>' + mmrEsc(rep.roster.note) + '</p>');
  return '<div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.45;max-width:640px">' +
    '<p>Bula,</p>' +
    '<p>Here is the ' + mmrEsc(w.kind) + ' management meal report for <strong>' + mmrEsc(period) + '</strong>.</p>' +
    (w.kind === 'custom' ? '<p>Filters: ' + mmrEsc(mmrFilterNote(rep.filters)) + '.</p>' : '') +
    '<h2 style="font-size:16px;margin:18px 0 8px;color:#0f766e">' + mmrEsc(title) + '</h2>' +
    '<h3 style="font-size:14px;margin:14px 0 6px">Meals ordered vs staff rostered</h3>' +
    '<table style="border-collapse:collapse;width:100%;font-size:13px">' +
    row('Breakfast', rep.meals.breakfast) + row('Lunch', rep.meals.lunch) + row('Dinner', rep.meals.dinner) +
    row('Total valid orders', rep.meals.total) + row('Daily average', rep.dailyAverage) +
    row('Peak day', rep.peakDay.date + ' (' + rep.peakDay.total + ')') +
    row('Lowest day', rep.lowestDay.date + ' (' + rep.lowestDay.total + ')') +
    row('Unique diners', rep.uniqueDiners) + '</table>' + rosterHtml +
    '<h3 style="font-size:14px;margin:14px 0 6px">Most ordered dinner dishes</h3>' +
    '<table style="border-collapse:collapse;width:100%;font-size:13px">' + dishRows(rep.mostOrdered) + '</table>' +
    '<h3 style="font-size:14px;margin:14px 0 6px">Least ordered dinner dishes</h3>' +
    '<table style="border-collapse:collapse;width:100%;font-size:13px">' + dishRows(rep.leastOrdered) + '</table>' +
    (w.kind === 'custom' ? ('<h3 style="font-size:14px;margin:14px 0 6px">Filtered item counts</h3>' +
      '<table style="border-collapse:collapse;width:100%;font-size:13px">' + dishRows(rep.itemCounts || []) + '</table>' +
      '<h3 style="font-size:14px;margin:14px 0 6px">Daily breakdown</h3>' +
      '<table style="border-collapse:collapse;width:100%;font-size:13px"><tr><th align="left" style="padding:4px 8px">Date</th>' +
      '<th align="left" style="padding:4px 8px">Breakfast</th><th align="left" style="padding:4px 8px">Lunch</th>' +
      '<th align="left" style="padding:4px 8px">Dinner</th><th align="left" style="padding:4px 8px">Total</th></tr>' +
      ((rep.byDay || []).map(function (r) {
        return '<tr><td style="padding:4px 8px">' + mmrEsc(r.date) + '</td><td style="padding:4px 8px">' + r.breakfast +
          '</td><td style="padding:4px 8px">' + r.lunch + '</td><td style="padding:4px 8px">' + r.dinner +
          '</td><td style="padding:4px 8px;font-weight:600">' + r.total + '</td></tr>';
      }).join('') || '<tr><td colspan="5" style="padding:4px 8px;color:#64748b">None in this period.</td></tr>') +
      '</table>') : '') +
    '<h3 style="font-size:14px;margin:14px 0 6px">Department breakdown</h3>' +
    '<table style="border-collapse:collapse;width:100%;font-size:13px"><tr><th align="left" style="padding:4px 8px">Department</th>' +
    '<th align="left" style="padding:4px 8px">Breakfast</th><th align="left" style="padding:4px 8px">Lunch</th>' +
    '<th align="left" style="padding:4px 8px">Dinner</th><th align="left" style="padding:4px 8px">Total</th></tr>' + dept + '</table>' +
    '<h3 style="font-size:14px;margin:14px 0 6px">Operational summary</h3>' +
    '<table style="border-collapse:collapse;width:100%;font-size:13px">' +
    row('Late meal requests / late orders', rep.ops.lateRequests + ' / ' + rep.ops.late) +
    row('Ordered on behalf', rep.ops.behalf) + row('Cancellations', rep.ops.cancelled) +
    row('Dietary / allergy notes', rep.ops.dietNotes) +
    row('Leave requests', rep.ops.leave.total + ' (approved ' + rep.ops.leave.approved + ', pending ' + rep.ops.leave.pending +
      ', declined ' + rep.ops.leave.declined + ', cancelled ' + rep.ops.leave.cancelled + ')') +
    row('Boat bookings', rep.ops.boat.bookings + ' (' + rep.ops.boat.seats + ' seats), cancelled ' + rep.ops.boat.cancelled + ', resort boat ' + rep.ops.boat.resort) +
    row('Chef feedback / ratings / suggestions', rep.ops.chefFeedback + ' / ' + rep.ops.chefRatings + ' / ' + rep.ops.suggestions) +
    '</table>' +
    (rep.kitchenCheckoff && rep.kitchenCheckoff.hasData
      ? ('<h3 style="font-size:14px;margin:14px 0 6px">Kitchen Collection &amp; Waitlist (Trial)</h3>' +
        '<table style="border-collapse:collapse;width:100%;font-size:13px">' +
        row('Ordered', rep.kitchenCheckoff.ordered) +
        row('Collected', rep.kitchenCheckoff.collected) +
        row('Waitlist / spare plates', rep.kitchenCheckoff.waitlistSpare +
          ' (released ' + rep.kitchenCheckoff.waitlistReleased + ', walk-in ' + rep.kitchenCheckoff.walkinsServed + ')') +
        '</table>')
      : '') +
    '<p>Vinaka,</p><p>PCR Staff App</p></div>';
}

function mmrMailSent(res) {
  if (res === true) return true;
  if (!res) return false;
  return res.sent !== false;
}
function mmrSubject(rep, test) {
  var w = rep.window;
  var base = w.kind === 'weekly'
    ? ('PCR management meal report — ' + w.label)
    : ('PCR management meal report — ' + w.start + ' to ' + w.end);
  return (test ? '[Test] ' : '') + base;
}
function mmrFormatCsv(rep) {
  function cell(v) {
    var s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  var L = [];
  L.push(['section', 'date', 'item', 'breakfast', 'lunch', 'dinner', 'total'].map(cell).join(','));
  L.push(['totals', '', '', rep.meals.breakfast, rep.meals.lunch, rep.meals.dinner, rep.meals.total].map(cell).join(','));
  (rep.byDay || []).forEach(function (r) {
    L.push(['day', r.date, '', r.breakfast, r.lunch, r.dinner, r.total].map(cell).join(','));
  });
  (rep.itemCounts || []).forEach(function (d) {
    L.push(['dish', '', d.item, '', '', d.count, d.count].map(cell).join(','));
  });
  (rep.byDepartment || []).forEach(function (d) {
    L.push(['department', '', d.department, d.breakfast, d.lunch, d.dinner, d.total].map(cell).join(','));
  });
  if (rep.kitchenCheckoff && rep.kitchenCheckoff.hasData) {
    L.push(['kitchen_checkoff', '', 'ordered', '', '', '', rep.kitchenCheckoff.ordered].map(cell).join(','));
    L.push(['kitchen_checkoff', '', 'collected', '', '', '', rep.kitchenCheckoff.collected].map(cell).join(','));
    L.push(['kitchen_checkoff', '', 'waitlist_spare', '', '', '', rep.kitchenCheckoff.waitlistSpare].map(cell).join(','));
  }
  return L.join('\n');
}
function mmrSendKind(kind, opts) {
  opts = opts || {};
  var to = opts.to || mmrGetRecipients();
  if (!to.length) return { success: false, error: 'Add at least one recipient email first.' };
  var rep = mmrBuildReport(kind, null, opts.filters);
  var text = mmrFormatText(rep), html = mmrFormatHtml(rep);
  var res = sendAppMail(to, mmrSubject(rep, !!opts.test), text, 'management_meal_report', html);
  return { success: mmrMailSent(res), data: { kind: kind, to: to.length, recipients: to, window: rep.window, mail: res, preview: text },
    error: mmrMailSent(res) ? undefined : ((res && res.error) || 'Could not send the report email.') };
}

function mmrOnce(key) {
  try {
    if (typeof r37Once_ === 'function') return r37Once_(key);
    var p = PropertiesService.getScriptProperties();
    if (p.getProperty(key)) return false;
    p.setProperty(key, nowIso());
    return true;
  } catch (e) { return true; }
}

/** Called from the 10-minute pushTick (r37Tick). Monday 7am weekly · 1st of month 7am monthly. */
function mmrTick() {
  var now = getFijiNow(), h = now.getUTCHours(), d = fijiDateString(now), out = {};
  if (h === 7 && now.getUTCDay() === 1 && mmrFlagOn(MMR_WEEKLY_ON) && mmrOnce('mmr_wk_' + d)) {
    try { out.weekly = mmrSendKind('weekly'); } catch (e) { out.weeklyError = String(e.message || e); }
  }
  if (h === 7 && now.getUTCDate() === 1 && mmrFlagOn(MMR_MONTHLY_ON) && mmrOnce('mmr_mo_' + d)) {
    try { out.monthly = mmrSendKind('monthly'); } catch (e) { out.monthlyError = String(e.message || e); }
  }
  return out;
}
function mmrWeeklyTick() {
  if (!mmrFlagOn(MMR_WEEKLY_ON)) return { skipped: true, reason: 'weekly reports are off' };
  var d = fijiDateString(getFijiNow());
  if (!mmrOnce('mmr_wk_' + d)) return { skipped: true, reason: 'already sent today' };
  return mmrSendKind('weekly');
}
function mmrMonthlyTick() {
  if (!mmrFlagOn(MMR_MONTHLY_ON)) return { skipped: true, reason: 'monthly reports are off' };
  var d = fijiDateString(getFijiNow());
  if (!mmrOnce('mmr_mo_' + d)) return { skipped: true, reason: 'already sent today' };
  return mmrSendKind('monthly');
}

function installManagementMealReportTriggers() {
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      var h = t.getHandlerFunction();
      if (h === 'mmrWeeklyTick' || h === 'mmrMonthlyTick') ScriptApp.deleteTrigger(t);
    });
    ScriptApp.newTrigger('mmrWeeklyTick').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(7).create();
    ScriptApp.newTrigger('mmrMonthlyTick').timeBased().onMonthDay(1).atHour(7).create();
    return { success: true, data: { weekly: 'Monday 7:00 Fiji', monthly: '1st of the month 7:00 Fiji' } };
  } catch (e) {
    return { success: false, error: 'Could not install triggers: ' + String(e && e.message || e) };
  }
}

function mmrStatusPayload() {
  var rec = mmrGetRecipients();
  return {
    recipients: rec, count: rec.length, max: MMR_MAX, customized: mmrIsCustomized(),
    defaults: MMR_DEFAULTS.slice(),
    weeklyEnabled: mmrFlagOn(MMR_WEEKLY_ON), monthlyEnabled: mmrFlagOn(MMR_MONTHLY_ON),
    weeklyWindow: mmrWeeklyWindow(), monthlyWindow: mmrMonthlyWindow(),
    dishes: mmrAvailableDishes(), departments: mmrAvailableDepartments(),
    defaultCustom: mmrDefaultCustomRange(), maxSpanDays: MMR_MAX_SPAN,
    fijiNow: formatFiji(getFijiNow())
  };
}

function getManagementMealReports(p) {
  if (!mmrAdmin(p)) return { success: false, error: 'Admin only' };
  return { success: true, data: mmrStatusPayload() };
}
function saveManagementMealReportRecipients(p) {
  var u = mmrAdmin(p);
  if (!u) return { success: false, error: 'Admin only' };
  var emails = p.emails;
  if (typeof emails === 'string') {
    try { emails = JSON.parse(emails); } catch (e) { emails = emails.split(/[,;\n]+/); }
  }
  var v = mmrValidateNewList(emails || []);
  if (!v.ok) return { success: false, error: v.error };
  mmrSaveList(v.emails, u.email);
  return { success: true, data: mmrStatusPayload() };
}
function addManagementMealReportRecipient(p) {
  var u = mmrAdmin(p);
  if (!u) return { success: false, error: 'Admin only' };
  var email = mmrLower(p.email);
  if (!mmrValidEmail(email)) {
    var evAdd = typeof validateEmailAddress === 'function' ? validateEmailAddress(p.email) : { error: 'Enter a valid email address.' };
    return { success: false, error: evAdd.error || 'Enter a valid email address.', suggestion: evAdd.suggestion || '' };
  }
  var cur = mmrGetRecipients();
  if (cur.indexOf(email) >= 0) return { success: false, error: 'That email is already on the list.' };
  if (cur.length >= MMR_MAX) return { success: false, error: 'You can add up to 10 email addresses only.' };
  cur.push(email);
  mmrSaveList(cur, u.email);
  return { success: true, data: mmrStatusPayload() };
}
function removeManagementMealReportRecipient(p) {
  var u = mmrAdmin(p);
  if (!u) return { success: false, error: 'Admin only' };
  var email = mmrLower(p.email);
  var cur = mmrGetRecipients().filter(function (e) { return e !== email; });
  mmrSaveList(cur, u.email);
  return { success: true, data: mmrStatusPayload() };
}
function setManagementMealReportFlags(p) {
  var u = mmrAdmin(p);
  if (!u) return { success: false, error: 'Admin only' };
  if (p.weeklyEnabled !== undefined) setSetting(MMR_WEEKLY_ON, truthy(p.weeklyEnabled) || p.weeklyEnabled === true || p.weeklyEnabled === 'true' ? 'true' : 'false', u.email);
  if (p.monthlyEnabled !== undefined) setSetting(MMR_MONTHLY_ON, truthy(p.monthlyEnabled) || p.monthlyEnabled === true || p.monthlyEnabled === 'true' ? 'true' : 'false', u.email);
  return { success: true, data: mmrStatusPayload() };
}
function previewManagementMealReport(p) {
  if (!mmrAdmin(p)) return { success: false, error: 'Admin only' };
  var req = mmrResolveRequest(p);
  if (!req.ok) return { success: false, error: req.error };
  var rep = mmrBuildReport(req.kind, null, req.opts);
  var archiveNote = '';
  try { if (typeof maArchiveNoteForRange === 'function') archiveNote = maArchiveNoteForRange(rep.window && rep.window.start); } catch (eN) {}
  if (archiveNote) rep.archiveNote = archiveNote;
  return { success: true, data: { kind: req.kind, report: rep, text: mmrFormatText(rep), html: mmrFormatHtml(rep),
    csv: mmrFormatCsv(rep), subject: mmrSubject(rep, true), dishes: mmrAvailableDishes(), departments: mmrAvailableDepartments(), archiveNote: archiveNote } };
}
function sendManagementMealReportNow(p) {
  if (!mmrAdmin(p)) return { success: false, error: 'Admin only' };
  var req = mmrResolveRequest(p);
  if (!req.ok) return { success: false, error: req.error };
  return mmrSendKind(req.kind, { test: true, filters: req.opts });
}
function installManagementMealReportTriggersAction(p) {
  if (!mmrAdmin(p)) return { success: false, error: 'Admin only' };
  return installManagementMealReportTriggers();
}

function routeMealReports(action, p) {
  var map = {
    getManagementMealReports: getManagementMealReports,
    saveManagementMealReportRecipients: saveManagementMealReportRecipients,
    addManagementMealReportRecipient: addManagementMealReportRecipient,
    removeManagementMealReportRecipient: removeManagementMealReportRecipient,
    setManagementMealReportFlags: setManagementMealReportFlags,
    previewManagementMealReport: previewManagementMealReport,
    sendManagementMealReportNow: sendManagementMealReportNow,
    installManagementMealReportTriggers: installManagementMealReportTriggersAction
  };
  var fn = map[action];
  if (!fn) return null;
  try { return fn(p || {}); } catch (e) { return { success: false, error: String(e && e.message || e) }; }
}
