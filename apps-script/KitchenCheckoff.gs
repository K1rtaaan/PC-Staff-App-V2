/* PCR Staff App — Live Kitchen Check-Off & Waitlist Log (Trial).
 * Side-by-side with the printed kitchen sheet. Does not read or write
 * Breakfast / Lunch / Dinner Orders columns. Records live on the dedicated
 * "Kitchen Checkoffs" tab, created on first write.
 * Chef / kitchen / admin / superadmin only. */

var KCO_SHEET = 'Kitchen Checkoffs';
var KCO_HEADERS = ['id', 'serviceDate', 'mealType', 'orderId', 'userEmail', 'userName', 'department',
  'mealChoice', 'checkoffStatus', 'servedAt', 'servedBy', 'waitlistRecipient', 'waitlistNote', 'updatedAt'];
var KCO_MEALS = { breakfast: 'Breakfast Orders', lunch: 'Lunch Orders', dinner: 'Dinner Orders' };
var KCO_WAITLIST_RE = /wait\s*list|waiting\s*list|give to waiting/i;

function kcoLower(v) { return String(v == null ? '' : v).trim().toLowerCase(); }
function kcoDate(v) {
  var m = String(v == null ? '' : v).replace(/^'/, '').match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}
function kcoMeal(v) {
  v = kcoLower(v);
  return KCO_MEALS[v] ? v : '';
}
function kcoToday() { return fijiDateString(getFijiNow()); }
function kcoHhmm(stamp) {
  var m = String(stamp || '').match(/(\d{1,2}):(\d{2})/);
  if (!m) return '';
  return (m[1].length < 2 ? '0' : '') + m[1] + ':' + m[2];
}
function kcoCan(u) {
  if (!u) return false;
  if (typeof isChefPerm === 'function' && isChefPerm(u)) return true;
  if (typeof isAdminPerm === 'function' && isAdminPerm(u)) return true;
  if (typeof isSuperPerm === 'function' && isSuperPerm(u)) return true;
  var p = typeof userPermissions === 'function' ? userPermissions(u) : [];
  return p.indexOf('chef') >= 0 || p.indexOf('kitchen') >= 0;
}
function kcoDeny() { return { success: false, error: 'Chef / kitchen / admin only' }; }
function kcoSafeRows(name) {
  try { return sheetToObjects(name) || []; } catch (e) { return []; }
}
function kcoCounted(meal, o) {
  if (typeof v3CountRow === 'function') return v3CountRow(meal, o);
  var st = String((o && o.status) || '');
  if (meal === 'breakfast' && typeof countsInBreakfastTotal === 'function') return countsInBreakfastTotal(o);
  if (typeof countedMealStatus === 'function') return countedMealStatus(st);
  return st && st !== 'cancelled' && st !== 'rejected' && st !== 'declined' && st !== 'late_pending' && st !== 'special_pending';
}
function kcoNoteOf(o) {
  if (typeof kitchenNoteOf === 'function') return kitchenNoteOf(o);
  return String((o && (o.specialNote || o.notes)) || '').trim();
}
function kcoNameOf(o, nameMap) {
  var em = kcoLower(o && o.userEmail);
  if (nameMap && em && nameMap[em]) return nameMap[em];
  return String((o && (o.displayName || o.userName)) || '').trim();
}
function kcoNameMap() {
  var map = {};
  try {
    if (typeof preferredNameMap === 'function') return preferredNameMap() || {};
  } catch (e) {}
  kcoSafeRows('Users').forEach(function (u) {
    var e = kcoLower(u.email);
    if (e) map[e] = (typeof displayUserName === 'function' ? displayUserName(u) : '') || String(u.userName || u.firstName || '');
  });
  return map;
}
function kcoIsWaitlistNote(note) { return KCO_WAITLIST_RE.test(String(note || '')); }

function kcoEnsureSheet() {
  var ss = getSS();
  return ensureSheet(ss, KCO_SHEET, KCO_HEADERS);
}
function kcoRows() { return kcoSafeRows(KCO_SHEET); }

function kcoFindCheckoff(rows, meal, date, orderId) {
  orderId = String(orderId || '');
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (String(r.orderId) === orderId && kcoMeal(r.mealType) === meal && kcoDate(r.serviceDate) === date) return r;
  }
  return null;
}

function kcoWithLock(fn) {
  var lock = null, got = false;
  try { lock = LockService.getScriptLock(); got = lock.tryLock(10000); } catch (eL) { got = true; }
  if (!got) return { success: false, error: 'Kitchen check-off is busy — try again.' };
  try { return fn(); }
  finally { try { if (lock && got) lock.releaseLock(); } catch (eR) {} }
}

function kcoStaffList() {
  var out = [];
  kcoSafeRows('Users').forEach(function (u) {
    if (u.active === false || String(u.active).toUpperCase() === 'FALSE') return;
    var name = (typeof displayUserName === 'function' ? displayUserName(u) : '') ||
      ((u.firstName || '') + ' ' + (u.lastName || '')).trim();
    if (!name) return;
    out.push({ email: kcoLower(u.email), name: name, department: String(u.department || '') });
  });
  out.sort(function (a, b) { return a.name.localeCompare(b.name); });
  return out;
}

function kcoOrderOut(meal, o, rec, nameMap) {
  var note = kcoNoteOf(o);
  var st = rec ? kcoLower(rec.checkoffStatus) : 'waiting';
  if (st !== 'served' && st !== 'waitlist') st = 'waiting';
  return {
    orderId: String(o.id || ''),
    userEmail: kcoLower(o.userEmail),
    userName: kcoNameOf(o, nameMap),
    department: String(o.department || ''),
    mealChoice: String(o.mealChoice || (meal === 'dinner' ? 'Standard' : (meal === 'breakfast' ? 'Breakfast' : 'Lunch'))),
    note: note,
    noteFlag: typeof noteFlag === 'function' ? noteFlag(note) : '',
    waitlistHint: kcoIsWaitlistNote(note),
    checkoffStatus: st,
    servedAt: rec ? String(rec.servedAt || '') : '',
    servedTime: rec ? kcoHhmm(rec.servedAt) : '',
    servedBy: rec ? String(rec.servedBy || '') : '',
    waitlistRecipient: rec ? String(rec.waitlistRecipient || '') : '',
    waitlistNote: rec ? String(rec.waitlistNote || '') : '',
    checkoffId: rec ? String(rec.id || '') : ''
  };
}

function kcoWalkinOut(r) {
  return {
    id: String(r.id || ''),
    orderId: String(r.orderId || ''),
    userName: String(r.userName || r.waitlistRecipient || ''),
    department: String(r.department || ''),
    mealChoice: String(r.mealChoice || ''),
    waitlistRecipient: String(r.waitlistRecipient || r.userName || ''),
    waitlistNote: String(r.waitlistNote || ''),
    servedAt: String(r.servedAt || ''),
    servedTime: kcoHhmm(r.servedAt),
    servedBy: String(r.servedBy || ''),
    checkoffStatus: 'walkin'
  };
}

function kcoSummary(orders, walkins) {
  var served = 0, waitlistReleased = 0, remaining = 0;
  (orders || []).forEach(function (o) {
    if (o.checkoffStatus === 'served') served++;
    else if (o.checkoffStatus === 'waitlist') waitlistReleased++;
    else remaining++;
  });
  var walkinsServed = (walkins || []).length;
  return {
    ordered: (orders || []).length,
    served: served,
    remaining: remaining,
    waitlistReleased: waitlistReleased,
    walkinsServed: walkinsServed,
    waitlistSpare: waitlistReleased + walkinsServed
  };
}

function getKitchenCheckoffList(p) {
  p = p || {};
  var u = getRequester(p);
  if (!kcoCan(u)) return kcoDeny();
  var meal = kcoMeal(p.mealType || p.meal) || 'lunch';
  var date = kcoDate(p.serviceDate) || kcoToday();
  var nameMap = kcoNameMap();
  var recs = kcoRows();
  var orders = kcoSafeRows(KCO_MEALS[meal]).filter(function (o) {
    return kcoDate(o.serviceDate) === date && kcoCounted(meal, o);
  }).map(function (o) {
    return kcoOrderOut(meal, o, kcoFindCheckoff(recs, meal, date, o.id), nameMap);
  });
  orders.sort(function (a, b) {
    var aw = a.checkoffStatus === 'waiting' ? 0 : 1, bw = b.checkoffStatus === 'waiting' ? 0 : 1;
    if (aw !== bw) return aw - bw;
    return String(a.userName).localeCompare(String(b.userName));
  });
  var walkins = recs.filter(function (r) {
    return kcoDate(r.serviceDate) === date && kcoMeal(r.mealType) === meal && kcoLower(r.checkoffStatus) === 'walkin';
  }).map(kcoWalkinOut);
  return {
    success: true,
    data: {
      serviceDate: date,
      mealType: meal,
      fijiNow: formatFiji(getFijiNow()),
      today: kcoToday(),
      orders: orders,
      walkins: walkins,
      staff: kcoStaffList(),
      summary: kcoSummary(orders, walkins)
    }
  };
}

function kcoUpsert(existing, row) {
  kcoEnsureSheet();
  if (existing && existing.id) {
    updateRowById(KCO_SHEET, existing.id, row);
    return Object.assign({}, existing, row);
  }
  appendRow(KCO_SHEET, row, KCO_HEADERS);
  return row;
}

function markMealCheckoff(p) {
  p = p || {};
  var u = getRequester(p);
  if (!kcoCan(u)) return kcoDeny();
  var meal = kcoMeal(p.mealType || p.meal);
  if (!meal) return { success: false, error: 'mealType must be breakfast, lunch or dinner' };
  var date = kcoDate(p.serviceDate) || kcoToday();
  var orderId = String(p.orderId || p.id || '').trim();
  if (!orderId) return { success: false, error: 'orderId required' };
  var action = kcoLower(p.status || p.checkoffStatus || p.action);
  if (action === 'waiting' || action === 'undo') action = 'undo';
  if (action !== 'served' && action !== 'undo' && action !== 'waitlist') {
    return { success: false, error: 'status must be served, undo or waitlist' };
  }
  var order = null;
  kcoSafeRows(KCO_MEALS[meal]).forEach(function (o) {
    if (String(o.id) === orderId && kcoDate(o.serviceDate) === date) order = o;
  });
  if (!order) return { success: false, error: 'Order not found for this meal and date' };
  if (!kcoCounted(meal, order)) return { success: false, error: 'That order is not counted for service' };

  return kcoWithLock(function () {
    var recs = kcoRows();
    var existing = kcoFindCheckoff(recs, meal, date, orderId);
    var now = nowIso();
    var by = (typeof requesterTag === 'function' ? requesterTag(u) : '') || kcoLower(u.email);
    var nameMap = kcoNameMap();
    var row = {
      id: existing ? existing.id : uid('kco'),
      serviceDate: date,
      mealType: meal,
      orderId: orderId,
      userEmail: kcoLower(order.userEmail),
      userName: kcoNameOf(order, nameMap),
      department: String(order.department || ''),
      mealChoice: String(order.mealChoice || ''),
      checkoffStatus: action === 'undo' ? 'waiting' : action,
      servedAt: action === 'undo' ? '' : now,
      servedBy: action === 'undo' ? '' : by,
      waitlistRecipient: action === 'waitlist' ? String(p.waitlistRecipient || '').trim() : '',
      waitlistNote: action === 'waitlist' ? String(p.waitlistNote || '').trim() : '',
      updatedAt: now
    };
    kcoUpsert(existing, row);
    try { if (typeof scInvalidateSheet === 'function') scInvalidateSheet(KCO_SHEET); } catch (e) {}
    var list = getKitchenCheckoffList({ requesterEmail: u.email, mealType: meal, serviceDate: date });
    return { success: true, data: { checkoff: row, list: list.data } };
  });
}

function logKitchenWaitlistPlate(p) {
  p = p || {};
  var u = getRequester(p);
  if (!kcoCan(u)) return kcoDeny();
  var meal = kcoMeal(p.mealType || p.meal);
  if (!meal) return { success: false, error: 'mealType must be breakfast, lunch or dinner' };
  var date = kcoDate(p.serviceDate) || kcoToday();
  var name = String(p.userName || p.waitlistRecipient || p.name || '').trim();
  if (!name) return { success: false, error: 'Enter the staff name who collected the plate' };
  return kcoWithLock(function () {
    kcoEnsureSheet();
    var now = nowIso();
    var by = (typeof requesterTag === 'function' ? requesterTag(u) : '') || kcoLower(u.email);
    var row = {
      id: uid('kcw'),
      serviceDate: date,
      mealType: meal,
      orderId: '',
      userEmail: kcoLower(p.userEmail),
      userName: name,
      department: String(p.department || '').trim(),
      mealChoice: String(p.mealChoice || p.dish || '').trim() || (meal === 'dinner' ? 'Standard' : (meal === 'breakfast' ? 'Breakfast' : 'Lunch')),
      checkoffStatus: 'walkin',
      servedAt: now,
      servedBy: by,
      waitlistRecipient: name,
      waitlistNote: String(p.note || p.waitlistNote || '').trim(),
      updatedAt: now
    };
    appendRow(KCO_SHEET, row, KCO_HEADERS);
    try { if (typeof scInvalidateSheet === 'function') scInvalidateSheet(KCO_SHEET); } catch (e) {}
    var list = getKitchenCheckoffList({ requesterEmail: u.email, mealType: meal, serviceDate: date });
    return { success: true, data: { walkin: row, list: list.data } };
  });
}

/** Optional Management Meal Reports block. Returns hasData:false when the period has no check-off rows. */
function kcoReportSummary(win, filters) {
  win = win || {};
  filters = filters || {};
  var start = kcoDate(win.start), end = kcoDate(win.end);
  if (!start || !end) return { hasData: false };
  var recs = kcoRows().filter(function (r) {
    var d = kcoDate(r.serviceDate);
    if (!d || d < start || d > end) return false;
    if (filters.meal && filters.meal !== 'all' && kcoMeal(r.mealType) !== filters.meal) return false;
    if (filters.dept && r.department && typeof mmrDeptEq === 'function' && !mmrDeptEq(r.department, filters.dept)) return false;
    return true;
  });
  if (!recs.length) return { hasData: false };

  var collected = 0, waitlistReleased = 0, walkinsServed = 0;
  recs.forEach(function (r) {
    var st = kcoLower(r.checkoffStatus);
    if (st === 'served') collected++;
    else if (st === 'waitlist') waitlistReleased++;
    else if (st === 'walkin') walkinsServed++;
  });

  var ordered = 0;
  Object.keys(KCO_MEALS).forEach(function (meal) {
    if (filters.meal && filters.meal !== 'all' && filters.meal !== meal) return;
    kcoSafeRows(KCO_MEALS[meal]).forEach(function (o) {
      var d = kcoDate(o.serviceDate);
      if (!d || d < start || d > end) return;
      if (typeof mmrSkipOrder === 'function' && mmrSkipOrder(o, typeof mmrTestEmailSet === 'function' ? mmrTestEmailSet() : {})) return;
      if (filters.dept && typeof mmrDeptEq === 'function' && !mmrDeptEq(o.department, filters.dept)) return;
      if (meal === 'dinner' && filters.items && filters.items.length && typeof mmrItemMatch === 'function') {
        var chosen = String(o.mealChoice || 'Standard').trim() || 'Standard';
        if (!mmrItemMatch(chosen, filters.items)) return;
      }
      if (typeof mmrCounted === 'function' ? mmrCounted(meal, o) : kcoCounted(meal, o)) ordered++;
    });
  });

  return {
    hasData: true,
    ordered: ordered,
    collected: collected,
    waitlistReleased: waitlistReleased,
    walkinsServed: walkinsServed,
    waitlistSpare: waitlistReleased + walkinsServed
  };
}

function routeKitchenCheckoff(action, p) {
  var map = {
    getKitchenCheckoffList: getKitchenCheckoffList,
    markMealCheckoff: markMealCheckoff,
    logKitchenWaitlistPlate: logKitchenWaitlistPlate
  };
  var fn = map[action];
  if (!fn) return null;
  try { return fn(p || {}); } catch (e) { return { success: false, error: String(e && e.message || e) }; }
}
