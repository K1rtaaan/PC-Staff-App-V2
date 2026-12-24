// 3.0.0: wraps apps-script/V3.gs + Release3.gs (+ Admin31.gs in 3.1.0) so the ?demo=1 mode runs the SAME server logic against the phone's demo data.
// Run: node tools/build-demo-server.js  (also part of `npm run build`)
const fs = require('fs'), path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'apps-script', f), 'utf8');
const src = read('V3.gs') + '\n' + read('Release3.gs') + '\n' + read('Admin31.gs') + '\n' + read('Reports31.gs') + '\n' + read('Resort33.gs') + '\n' + read('Behalf36.gs') + '\n' + read('Ops393.gs') + '\n' + read('MealArchive.gs') + '\n' + read('MealReports.gs'); // 3.9.3 ops + meal archive // 3.9.2 management meal reports // 3.3.0: + resort boat // 3.1.0: + admin log / superadmin rules
const shim = ['APP_VERSION','ORDER_HEADERS','SHEET_ID','SUPERADMIN_EMAIL','WEEKDAY_NAMES','addFijiDays','appendRow','breakfastCutoffInfo',
  'cachedRows','cleanSpecialNote','countedMealStatus','countsInBreakfastTotal','dinnerCutoffInfo','displayUserName','ensureColumns','ensureSheet',
  'fijiDateString','findOrder','findUserByEmail','formatFiji','getDinnerMenus','getFijiNow','getRequester','getSS','getSetting','isAdminPerm',
  'isChefPerm','isSuperPerm','kitchenNoteOf','lunchCutoffInfo','mealRangeStats','normalizeStaffLocation','nowIso','publicUser','scBump','scGetJson',
  'scKey','scPutJson','sheetToObjects','truthy','uid','updateRowById','userPermissions','withIdempotency','setSetting','stationsExclusive','ALL_PERMISSIONS','permissionsToString','primaryRoleFromPermissions','sendAppMail','Utilities','MailApp',
  'LockService','CacheService','PropertiesService','A31IO','buildPrepPayload','preferredNameMap','decorateOrderNotes','pad2','dsumSaveSnapshot','dsumTryPdf','scInvalidateSheet','SpreadsheetApp','ScriptApp'];
// same meaning as Code.gs 3.0.0: chef or admin / boat_manager or admin (roles column merged by userPermissions)
const perms = `
isChefPerm = function (u) { if (!u) return false; var p = userPermissions(u); return p.indexOf('chef') >= 0 || p.indexOf('kitchen') >= 0 || isAdminPerm(u); };
function isBoatCaptainPerm(u) { if (!u) return false; return userPermissions(u).indexOf('boat_captain') >= 0 || isBoatManagerPerm(u); }
function isBoatManagerPerm(u) { if (!u) return false; var p = userPermissions(u); return p.indexOf('boat_manager') >= 0 || p.indexOf('boat') >= 0 || isAdminPerm(u); }
r3NotifyMany = function (rows) { (rows || []).forEach(function (r) { appendRow('Notifications', r); }); };
`;
const exportsList = ['routeV3','getV3Home','v3Role','isAsstHod','deptStatusOf','deptApproved','v3Notify','deptLeads','canActForDept',
  'v3RoleCounts','v3UserOut','v3UserWarnings','v3CutoffReminders','getLeaveCalendar',
  'isChefPerm','isBoatManagerPerm','routeRelease3','routeResort33','r33Counts','a31Handle','a31Pre','a31Post','routeAdmin31','routeReports31','a31SuperBlock','mealTick','mealTimes','mealTimesOut','mealWindow','mealPhase','userRoles','roleButtons','rolesPatch','routeMealReports','routeMealArchive','routeOps393'];
const out = '/* GENERATED from apps-script/V3.gs + Release3.gs + Admin31.gs by tools/build-demo-server.js — demo mode only. Do not edit. */\n' +
  'window.PCRV3Server = function (S) {\n' + shim.map(n => 'var ' + n + ' = S.' + n + ';').join('\n') + '\n' + src + perms +
  '\nreturn { ' + exportsList.map(n => n + ': ' + n).join(', ') + ' };\n};\n';
fs.writeFileSync(path.join(__dirname, '..', 'public', 'assets', 'v3-demo-server.js'), out);
console.log('wrote public/assets/v3-demo-server.js', out.length, 'bytes');
