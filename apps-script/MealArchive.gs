/* PCR Staff App 3.9.3 — 90-day completed meal-order archival.
 * Moves Breakfast / Lunch / Dinner Orders whose serviceDate is strictly older than
 * 90 Fiji days into a yearly archive spreadsheet. Copy → verify → delete, under a lock.
 * Never archives a row from the last 90 days. Kitchen Print Sheet code is not used here. */

var MA_DAYS = 90;
var MA_SHEETS = ['Breakfast Orders', 'Lunch Orders', 'Dinner Orders'];
var MA_PROP = 'MEAL_ARCHIVE_SHEET_IDS';
var MA_AUTO_KEY = 'meal_archive_auto';
var MA_LAST_KEY = 'meal_archive_last_run';
var MA_LAST_LINK = 'meal_archive_last_link';
var MA_HEADERS_AN = ['id', 'serviceDate', 'userEmail', 'userName', 'department', 'mealChoice', 'notes', 'status', 'late', 'createdAt', 'specialNote', 'orderType', 'orderedBy', 'archivedAt'];

function maAdmin(p) {
  var u = getRequester(p || {});
  if (!u || !isAdminPerm(u)) return null;
  return u;
}
function maDate(v) {
  var m = String(v == null ? '' : v).replace(/^'/, '').match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}
function maCutoffDate(now) {
  now = now || getFijiNow();
  return fijiDateString(addFijiDays(now, -MA_DAYS));
}
/** Strictly older than 90 Fiji days: serviceDate < today-90. A row dated exactly 90 days ago stays. */
function maEligible(serviceDate, now) {
  var d = maDate(serviceDate);
  if (!d) return false;
  return d < maCutoffDate(now);
}
function maAutoOn() {
  try {
    var v = String(getSetting(MA_AUTO_KEY, 'false') || 'false').toLowerCase();
    return v === 'true' || v === '1' || v === 'on' || v === 'yes';
  } catch (e) { return false; }
}
function maSheetIds() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(MA_PROP) || '';
    if (!raw) return {};
    var j = JSON.parse(raw);
    return j && typeof j === 'object' ? j : {};
  } catch (e) { return {}; }
}
function maSaveSheetIds(map) {
  PropertiesService.getScriptProperties().setProperty(MA_PROP, JSON.stringify(map || {}));
}
function maYearOf(serviceDate) {
  var d = maDate(serviceDate);
  return d ? d.slice(0, 4) : String(getFijiNow().getUTCFullYear());
}
function maArchiveName(year) { return 'PCR Staff App — Meal Orders Archive ' + year; }

function maCanCreateSpreadsheet() {
  try { return typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.create === 'function'; } catch (e) { return false; }
}
function maOpenById(id) {
  try { return SpreadsheetApp.openById(id); } catch (e) { return null; }
}
/** Open or create the yearly archive spreadsheet. Reuses MEAL_ARCHIVE_SHEET_IDS when set. */
function maGetArchiveSpreadsheet(year) {
  year = String(year);
  var ids = maSheetIds();
  if (ids[year]) {
    var existing = maOpenById(ids[year]);
    if (existing) return { ss: existing, id: ids[year], created: false, fallback: false };
  }
  if (maCanCreateSpreadsheet()) {
    var created = SpreadsheetApp.create(maArchiveName(year));
    ids[year] = created.getId();
    maSaveSheetIds(ids);
    maEnsureArchiveTabs(created);
    return { ss: created, id: ids[year], created: true, fallback: false };
  }
  return { ss: getSS(), id: getSS().getId(), created: false, fallback: true, year: year };
}
function maTabName(sheetName, fallback, year) {
  return fallback ? ('Meal Archive ' + year + ' ' + sheetName) : sheetName;
}
function maEnsureArchiveTabs(ss, fallback, year) {
  MA_SHEETS.forEach(function (name) {
    var tab = maTabName(name, fallback, year);
    var sh = ss.getSheetByName(tab);
    if (!sh) sh = ss.insertSheet(tab);
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var headers = sh.getLastRow() >= 1 ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
    if (!headers[0]) {
      sh.getRange(1, 1, 1, MA_HEADERS_AN.length).setValues([MA_HEADERS_AN]);
    } else {
      MA_HEADERS_AN.forEach(function (h) {
        if (headers.indexOf(h) < 0) {
          sh.getRange(1, headers.length + 1).setValue(h);
          headers.push(h);
        }
      });
    }
  });
}
function maLiveHeaders(sheetName) {
  try {
    var sh = getSS().getSheetByName(sheetName);
    if (!sh) return MA_HEADERS_AN.slice(0, 14);
    var n = Math.max(sh.getLastColumn(), 1);
    return sh.getRange(1, 1, 1, n).getValues()[0].map(String).filter(Boolean);
  } catch (e) {
    return ['id', 'serviceDate', 'userEmail', 'userName', 'department', 'mealChoice', 'notes', 'status', 'late', 'createdAt', 'specialNote'];
  }
}
function maRowValues(headers, obj) {
  return headers.map(function (h) { return obj[h] == null ? '' : obj[h]; });
}

function maCountEligible(now) {
  now = now || getFijiNow();
  var cutoff = maCutoffDate(now), counts = {}, total = 0;
  MA_SHEETS.forEach(function (name) {
    var n = 0;
    try {
      sheetToObjects(name).forEach(function (o) { if (maEligible(o.serviceDate, now)) n++; });
    } catch (e) {}
    counts[name] = n;
    total += n;
  });
  return { cutoffDate: cutoff, days: MA_DAYS, counts: counts, total: total };
}

function maStatusPayload() {
  var elig = maCountEligible();
  var ids = maSheetIds();
  var years = Object.keys(ids).sort();
  var links = years.map(function (y) {
    return { year: y, id: ids[y], url: 'https://docs.google.com/spreadsheets/d/' + ids[y] + '/edit', name: maArchiveName(y) };
  });
  var last = '', lastLink = '';
  try { last = String(getSetting(MA_LAST_KEY, '') || ''); } catch (e) {}
  try { lastLink = String(getSetting(MA_LAST_LINK, '') || ''); } catch (e2) {}
  return {
    days: MA_DAYS,
    cutoffDate: elig.cutoffDate,
    eligible: elig.counts,
    eligibleTotal: elig.total,
    autoEnabled: maAutoOn(),
    lastRun: last,
    lastLink: lastLink,
    archives: links,
    sheetIds: ids,
    fijiNow: formatFiji(getFijiNow())
  };
}

function getMealArchiveStatus(p) {
  if (!maAdmin(p)) return { success: false, error: 'Admin permission required' };
  return { success: true, data: maStatusPayload() };
}
function setMealArchiveAuto(p) {
  var u = maAdmin(p);
  if (!u) return { success: false, error: 'Admin permission required' };
  var on = p.enabled === true || p.enabled === 'true' || p.enabled === 1 || p.enabled === '1' || p.enabled === 'on';
  setSetting(MA_AUTO_KEY, on ? 'true' : 'false', u.email);
  if (on) {
    try { installMealArchiveTrigger(); } catch (e) {}
  }
  return { success: true, data: maStatusPayload() };
}

/**
 * Copy eligible rows to the yearly archive, verify the written count, then delete
 * those rows from the live sheet (bottom-up). dryRun reports counts only.
 */
function runMealArchiveNow(p) {
  p = p || {};
  var scheduled = p.scheduled === true;
  var u = scheduled ? { email: 'system' } : maAdmin(p);
  if (!u) return { success: false, error: 'Admin permission required' };
  var dry = p.dryRun === true || p.dryRun === 'true' || p.dryRun === 1 || p.dryRun === '1';
  var now = getFijiNow();
  var cutoff = maCutoffDate(now);
  if (dry) {
    var preview = maCountEligible(now);
    return { success: true, data: Object.assign({ dryRun: true }, preview, maStatusPayload()) };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { success: false, error: 'Another write is running — try again in a minute' };
  var report = { cutoffDate: cutoff, moved: {}, verified: true, archives: [] };
  try {
    MA_SHEETS.forEach(function (sheetName) {
      var live = [];
      try { live = sheetToObjects(sheetName); } catch (e) { live = []; }
      var pick = live.filter(function (o) { return maEligible(o.serviceDate, now); });
      // Safety: never pick a row inside the last 90 days.
      pick = pick.filter(function (o) { return maDate(o.serviceDate) && maDate(o.serviceDate) < cutoff; });
      if (!pick.length) { report.moved[sheetName] = { moved: 0 }; return; }

      var byYear = {};
      pick.forEach(function (o) {
        var y = maYearOf(o.serviceDate);
        (byYear[y] = byYear[y] || []).push(o);
      });

      Object.keys(byYear).forEach(function (year) {
        var group = byYear[year];
        var opened = maGetArchiveSpreadsheet(year);
        maEnsureArchiveTabs(opened.ss, opened.fallback, year);
        var tab = maTabName(sheetName, opened.fallback, year);
        var arch = opened.ss.getSheetByName(tab);
        var liveHeaders = maLiveHeaders(sheetName);
        var archHeaders = arch.getRange(1, 1, 1, Math.max(arch.getLastColumn(), 1)).getValues()[0].map(String);
        liveHeaders.forEach(function (h) {
          if (archHeaders.indexOf(h) < 0) {
            arch.getRange(1, archHeaders.length + 1).setValue(h);
            archHeaders.push(h);
          }
        });
        if (archHeaders.indexOf('archivedAt') < 0) {
          arch.getRange(1, archHeaders.length + 1).setValue('archivedAt');
          archHeaders.push('archivedAt');
        }
        var stamp = typeof nowIso === 'function' ? nowIso() : formatFiji(now);
        var values = group.map(function (o) {
          return archHeaders.map(function (h) { return h === 'archivedAt' ? stamp : (o[h] == null ? '' : o[h]); });
        });
        var before = arch.getLastRow();
        arch.getRange(before + 1, 1, values.length, archHeaders.length).setValues(values);
        try { SpreadsheetApp.flush(); } catch (eF) {}
        var after = arch.getLastRow();
        var wrote = after - before;
        if (wrote !== group.length) {
          report.verified = false;
          throw new Error('Archive copy verification failed for ' + sheetName + ' ' + year + ' (wrote ' + wrote + ', expected ' + group.length + '). Live rows were left untouched.');
        }
        var idc = archHeaders.indexOf('id');
        if (idc >= 0) {
          var back = arch.getRange(before + 1, idc + 1, group.length, 1).getValues().map(function (r) { return String(r[0]); });
          for (var i = 0; i < group.length; i++) {
            if (back[i] !== String(group[i].id)) {
              report.verified = false;
              throw new Error('Archive copy verification failed for ' + sheetName + ' (id mismatch). Live rows were left untouched.');
            }
          }
        }
        report.archives.push({ year: year, id: opened.id, url: opened.id ? ('https://docs.google.com/spreadsheets/d/' + opened.id + '/edit') : '', tab: tab, wrote: wrote });
      });

      // Delete from live only after every year-group for this sheet verified.
      var src = getSS().getSheetByName(sheetName);
      var ids = {};
      pick.forEach(function (o) { ids[String(o.id)] = 1; });
      var still = sheetToObjects(sheetName);
      var rows = [];
      still.forEach(function (o) {
        if (ids[String(o.id)] && maDate(o.serviceDate) < cutoff) rows.push(o._row);
      });
      rows.sort(function (a, b) { return b - a; });
      var j = 0;
      while (j < rows.length) {
        var end = rows[j], start = end;
        while (j + 1 < rows.length && rows[j + 1] === start - 1) { j++; start = rows[j]; }
        src.deleteRows(start, end - start + 1);
        j++;
      }
      try { SpreadsheetApp.flush(); } catch (eF2) {}
      try { scInvalidateSheet(sheetName); } catch (eI) {}
      report.moved[sheetName] = { moved: pick.length, deleted: rows.length, verified: rows.length === pick.length };
      if (rows.length !== pick.length) report.verified = false;
    });
  } catch (err) {
    try { lock.releaseLock(); } catch (eL) {}
    return { success: false, error: String((err && err.message) || err), data: report };
  }
  try { lock.releaseLock(); } catch (eL2) {}

  var stamp = formatFiji(getFijiNow());
  var link = (report.archives[0] && report.archives[0].url) || '';
  try { setSetting(MA_LAST_KEY, stamp, u.email || 'system'); } catch (eS) {}
  try { if (link) setSetting(MA_LAST_LINK, link, u.email || 'system'); } catch (eS2) {}
  report.lastRun = stamp;
  report.lastLink = link;
  report.status = maStatusPayload();
  return { success: true, data: report };
}

function maReadArchiveMealRows(sheetName) {
  var out = [];
  var ids = maSheetIds();
  Object.keys(ids).forEach(function (year) {
    var ss = maOpenById(ids[year]);
    if (!ss) return;
    var sh = ss.getSheetByName(sheetName);
    if (!sh || sh.getLastRow() < 2) return;
    var values = sh.getDataRange().getValues();
    var headers = values[0].map(String);
    for (var r = 1; r < values.length; r++) {
      var o = {};
      headers.forEach(function (h, c) { o[h] = values[r][c]; });
      if (o.id || o.serviceDate) out.push(o);
    }
  });
  // Fallback tabs on the live spreadsheet (demo / tests without SpreadsheetApp.create).
  try {
    MA_SHEETS.forEach(function () {});
    var live = getSS();
    live.getSheets().forEach(function (sh) {
      var nm = String(sh.getName() || '');
      if (nm.indexOf('Meal Archive ') !== 0 || nm.indexOf(sheetName) < 0) return;
      if (sh.getLastRow() < 2) return;
      var values = sh.getDataRange().getValues();
      var headers = values[0].map(String);
      for (var r = 1; r < values.length; r++) {
        var o = {};
        headers.forEach(function (h, c) { o[h] = values[r][c]; });
        if (o.id || o.serviceDate) out.push(o);
      }
    });
  } catch (e) {}
  return out;
}
function maArchiveNoteForRange(fromDate) {
  var cutoff = maCutoffDate();
  if (!fromDate || fromDate >= cutoff) return '';
  var ids = maSheetIds();
  var years = Object.keys(ids);
  if (!years.length) return 'This range is older than 90 days. Those orders are kept on the yearly meal-order archive after the next archive run.';
  var first = ids[years.sort()[0]];
  return 'This range includes dates older than 90 days. Archived orders are included from the yearly archive spreadsheet: https://docs.google.com/spreadsheets/d/' + first + '/edit';
}

function mealArchiveTick() {
  var now = getFijiNow();
  if (!maAutoOn()) return { skipped: true, reason: 'automatic archive is off' };
  var month = now.getUTCMonth() + 1;
  if (now.getUTCDate() !== 1 || [1, 4, 7, 10].indexOf(month) < 0) return { idle: true };
  if (now.getUTCHours() !== 3) return { idle: true, reason: 'not 03:00 Fiji' };
  var key = 'ma_q_' + fijiDateString(now);
  try {
    var props = PropertiesService.getScriptProperties();
    if (props.getProperty(key)) return { skipped: true, reason: 'already ran today' };
    props.setProperty(key, nowIso());
  } catch (e) {}
  return runMealArchiveNow({ scheduled: true });
}
function mealArchiveQuarterTick() {
  return mealArchiveTick();
}
function installMealArchiveTrigger() {
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() === 'mealArchiveQuarterTick') ScriptApp.deleteTrigger(t);
    });
    ScriptApp.newTrigger('mealArchiveQuarterTick').timeBased().onMonthDay(1).atHour(3).create();
    return { success: true, data: { when: '1st of Jan/Apr/Jul/Oct 3:00 AM Fiji' } };
  } catch (e) {
    return { success: false, error: 'Could not install the archive trigger: ' + String(e && e.message || e) };
  }
}

function routeMealArchive(action, p) {
  var map = {
    getMealArchiveStatus: getMealArchiveStatus,
    runMealArchiveNow: runMealArchiveNow,
    setMealArchiveAuto: setMealArchiveAuto,
    installMealArchiveTrigger: function (q) {
      if (!maAdmin(q)) return { success: false, error: 'Admin permission required' };
      return installMealArchiveTrigger();
    }
  };
  var fn = map[action];
  if (!fn) return null;
  try { return fn(p || {}); } catch (e) { return { success: false, error: String((e && e.message) || e) }; }
}
