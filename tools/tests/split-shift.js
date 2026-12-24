// 3.9.0: client roster parser keeps both halves of a split shift (template, old single-shift files, grid cells, PCR workbooks).
// Run: node tools/tests/split-shift.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function check(name, cond, extra) { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra && !cond ? ' — ' + extra : '')); }
const src = fs.readFileSync(path.join(root, 'public/assets/v3.js'), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const ctx = { console, Date, Math, String, JSON };
vm.createContext(ctx);
vm.runInContext(cut('/* r34parse:begin-helpers */', '/* r34parse:end-helpers */') + cut('/* r34parse:begin */', '/* r34parse:end */').replace(/^async function r34ReadFile[\s\S]*?\n}\n/m, '') + cut('function r34TemplateRows', 'function r34PeriodOf') + '\n' + src.slice(src.indexOf('function r34PeriodOf'), src.indexOf('async function r34Template')), ctx);
const R = (code) => vm.runInContext(code, ctx);
const per = R("r34PeriodOf('weekly', '2026-10-12')");
check('week of 12 Oct is Mon–Sun', per.start === '2026-10-12' && per.end === '2026-10-18', JSON.stringify(per));

const tpl = R("r34TemplateRows('weekly', '2026-10-12', 'Kitchen')");
check('weekly template has Shift 2 columns', tpl.aoa[0].join('|') === 'Name|Department|Date|Start|End|Shift 2 Start|Shift 2 End|Day off|Code|Notes|Employee code', tpl.aoa[0].join('|'));
const singleEx = tpl.aoa.find(r => r[0] === 'Example Staff (delete row)' && r[2] === '2026-10-12');
const splitEx = tpl.aoa.find(r => r[0] === 'Example Staff split (delete row)' && r[2] === '2026-10-13');
const splitOff = tpl.aoa.find(r => r[0] === 'Example Staff split (delete row)' && r[2] === '2026-10-14');
check('template single-shift example is labeled and leaves Shift 2 blank', singleEx && singleEx[3] === '07:00' && singleEx[4] === '15:00' && singleEx[5] === '' && singleEx[6] === '', JSON.stringify(singleEx));
check('template split example is 06:30–10:30 and 17:00–21:00', splitEx && splitEx[3] === '06:30' && splitEx[4] === '10:30' && splitEx[5] === '17:00' && splitEx[6] === '21:00', JSON.stringify(splitEx));
check('template split example has a day off', splitOff && splitOff[7] === 'yes' && splitOff[3] === '' && splitOff[5] === '', JSON.stringify(splitOff));
const parsed = R('r34ParseTable')({ raw: tpl.aoa, txt: tpl.aoa }, per, { weekly: true, department: 'Kitchen', departments: ['Kitchen'] });
check('template layout is rows', parsed.layout === 'rows', parsed.layout);
check('unedited example rows block the upload', parsed.placeholderBlocked && parsed.rows.length === 0 && parsed.examplesSkipped >= 2 && /placeholder/i.test(parsed.error || ''), JSON.stringify({ n: parsed.rows.length, ex: parsed.examplesSkipped, w: parsed.warnings, err: parsed.error }));
const renamed = [
  ['Name', 'Department', 'Date', 'Start', 'End', 'Shift 2 Start', 'Shift 2 End', 'Day off'],
  ['Example Staff (delete row)', 'Kitchen', '2026-10-12', '07:00', '15:00', '', '', ''],
  ['Sami Lal', 'Kitchen', '2026-10-13', '06:30', '10:30', '17:00', '21:00', '']
];
const renamedP = R('r34ParseTable')({ raw: renamed, txt: renamed }, per, { weekly: true, department: 'Kitchen' });
check('an example row beside a real name still blocks the upload', renamedP.placeholderBlocked && renamedP.rows.length === 0 && /Example Staff/.test(renamedP.error || ''), JSON.stringify(renamedP));
const renamedOnly = R('r34ParseTable')({ raw: [['Name', 'Department', 'Date', 'Start', 'End', 'Shift 2 Start', 'Shift 2 End', 'Day off'], ['Sami Lal', 'Kitchen', '2026-10-13', '06:30', '10:30', '17:00', '21:00', '']], txt: [['Name', 'Department', 'Date', 'Start', 'End', 'Shift 2 Start', 'Shift 2 End', 'Day off'], ['Sami Lal', 'Kitchen', '2026-10-13', '06:30', '10:30', '17:00', '21:00', '']] }, per, { weekly: true, department: 'Kitchen' });
check('a renamed row is kept once the example row is deleted', renamedOnly.rows.length === 1 && renamedOnly.rows[0].rawName === 'Sami Lal' && renamedOnly.rows[0].start2 === '17:00' && !renamedOnly.placeholderBlocked, JSON.stringify(renamedOnly.rows));

const old = [
  ['Name', 'Department', 'Date', 'Start', 'End', 'Day off', 'Code'],
  ['Sami Lal', 'Kitchen', '2026-10-12', '07:00', '15:00', '', ''],
  ['Sami Lal', 'Kitchen', '2026-10-13', '', '', 'yes', '']
];
const oldP = R('r34ParseTable')({ raw: old, txt: old }, per, { weekly: true, department: 'Kitchen' });
check('old Start/End file still parses', oldP.layout === 'rows' && oldP.rows[0].start === '07:00' && oldP.rows[0].end === '15:00' && !oldP.rows[0].start2, JSON.stringify(oldP.rows[0]));
check('old file day off still parses', oldP.rows[1].dayOff === 'yes' && !oldP.rows[1].start);
const oldPh = [
  ['Name', 'Department', 'Date', 'Start', 'End', 'Day off', 'Code'],
  ['Sami Lal', 'Kitchen', '2026-10-12', '07:00', '15:00', '', ''],
  ['Example Person', 'Kitchen', '2026-10-14', '09:00', '17:00', '', '']
];
const oldPhP = R('r34ParseTable')({ raw: oldPh, txt: oldPh }, per, { weekly: true, department: 'Kitchen' });
check('old template name Example Person blocks the upload', oldPhP.placeholderBlocked && oldPhP.rows.length === 0 && /Example Person/.test(oldPhP.error || ''), JSON.stringify(oldPhP));

const inline = [
  ['Name', 'Department', 'Date', 'Start', 'End'],
  ['Sami Lal', 'Kitchen', '2026-10-13', '06:30-10:30 & 17:00-21:00', '']
];
const inlineP = R('r34ParseTable')({ raw: inline, txt: inline }, per, { weekly: true, department: 'Kitchen' });
check('a split typed in the Start cell is kept as one cell for the server', inlineP.rows[0] && inlineP.rows[0].cell === '06:30-10:30 & 17:00-21:00' && !inlineP.rows[0].start, JSON.stringify(inlineP.rows[0]));

const days = ['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18'];
const grid = [['Name', 'Department'].concat(days), ['Sami Lal', 'Kitchen'].concat(days.map(() => '06:30-10:30 & 17:00-21:00')), ['Vicky Singh', 'Front Office'].concat(days.map((d, i) => i === 2 ? 'OFF' : '2pm-10pm'))];
const gridP = R('r34ParseTable')({ raw: grid, txt: grid }, per, { weekly: false, allDept: true, departments: ['Kitchen', 'Front Office'] });
check('grid layout reads the split cell', gridP.layout === 'grid' && gridP.rows.some(r => r.rawName === 'Sami Lal' && r.cell === '06:30-10:30 & 17:00-21:00' && r.date === '2026-10-13'), gridP.layout);
check('grid single shift is unchanged', gridP.rows.some(r => r.rawName === 'Vicky Singh' && r.date === '2026-10-12' && r.cell === '2pm-10pm'));
check('two files with the same split have the same signature', (() => {
  const a = [{ rawName: 'Sami Lal', department: 'Kitchen', date: '2026-10-13', start: '06:30', end: '10:30', start2: '17:00', end2: '21:00' }];
  const b = [{ rawName: 'Sami Lal', department: 'Kitchen', date: '2026-10-20', start: '06:30', end: '10:30', start2: '17:00', end2: '21:00' }];
  const single = [{ rawName: 'Sami Lal', department: 'Kitchen', date: '2026-10-13', start: '06:30', end: '10:30' }];
  return R('r34WeekSig')(a, '2026-10-12') === R('r34WeekSig')(b, '2026-10-19') && R('r34WeekSig')(a, '2026-10-12') !== R('r34WeekSig')(single, '2026-10-12');
})());

function serial(iso) {
  const p = iso.split('-');
  return Math.round((Date.UTC(+p[0], +p[1] - 1, +p[2]) - Date.UTC(1899, 11, 30)) / 86400000);
}
const dateRow = [''];
days.forEach(d => dateRow.push(serial(d), ''));
const blank = dateRow.map(() => '');
const samiTimes = (a, b) => { const row = ['']; days.forEach(() => row.push(a, b)); return row; };
const wb = [{
  name: 'Kitchen',
  raw: [dateRow, ['Sami Lal'].concat(blank.slice(1)), samiTimes('06:30', '10:30'), samiTimes('17:00', '21:00'), ['Vicky Singh'].concat(blank.slice(1)), samiTimes('08:00', '16:00')],
  txt: [dateRow.map(String), ['Sami Lal'].concat(blank.slice(1)), samiTimes('06:30', '10:30'), samiTimes('17:00', '21:00'), ['Vicky Singh'].concat(blank.slice(1)), samiTimes('08:00', '16:00')]
}];
const book = R('r34ParseWorkbook')(wb, per, { codes: { OFF: 'Day off', AL: 'Annual leave' }, departments: ['Kitchen'] });
const samiWb = book[0].rows.filter(r => r.rawName === 'Sami Lal' && r.date === '2026-10-13');
const vickyWb = book[0].rows.filter(r => r.rawName === 'Vicky Singh' && r.date === '2026-10-13');
check('workbook stores both time rows (not one 06:30–21:00 span)', samiWb.length === 1 && samiWb[0].start === '06:30' && samiWb[0].end === '10:30' && samiWb[0].start2 === '17:00' && samiWb[0].end2 === '21:00' && !/06:30/.test(samiWb[0].roleLabel || ''), JSON.stringify(samiWb[0]));
check('workbook single shift stays one segment', vickyWb.length === 1 && vickyWb[0].start === '08:00' && vickyWb[0].end === '16:00' && !vickyWb[0].start2, JSON.stringify(vickyWb[0]));
check('one row per person per day', book[0].rows.filter(r => r.rawName === 'Sami Lal').length === 7);

const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const legacy = html.slice(html.indexOf('function rosterWhenText'), html.indexOf('async function parseRosterFile'));
const lctx = { console };
vm.createContext(lctx);
vm.runInContext(legacy, lctx);
const leg = lctx.sheetRowsToShifts([
  ['Name', 'Department', 'Date', 'Start', 'End', 'Shift 2 Start', 'Shift 2 End', 'Day off'],
  ['Sami Lal', 'Kitchen', '2026-10-13', '06:30', '10:30', '17:00', '21:00', ''],
  ['Vicky Singh', 'Kitchen', '2026-10-13', '08:00', '16:00', '', '', '']
], 'Kitchen');
check('older uploader reads Shift 2 columns', leg[0].start2 === '17:00' && leg[0].end2 === '21:00' && !leg[1].start2, JSON.stringify(leg));
check('older uploader joins both halves for the preview', lctx.rosterWhenText(leg[0]) === '06:30–10:30 & 17:00–21:00' && lctx.rosterWhenText(leg[1]) === '08:00–16:00');
const legGrid = lctx.sheetRowsToShifts([
  ['Name', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15'],
  ['Sami Lal', '06:30-10:30 & 17:00-21:00', 'OFF', '7:00-15:00', '06:30-10:30 and 17:00-21:00']
], 'Kitchen');
check('older uploader reads a split grid cell', legGrid.some(s => s.date === '2026-10-12' && s.start === '06:30' && s.end2 === '21:00') && legGrid.some(s => s.date === '2026-10-13' && s.dayOff) && legGrid.some(s => s.date === '2026-10-14' && s.start === '7:00' && !s.start2), JSON.stringify(legGrid));
const legKeep = lctx.sheetRowsToShifts([
  ['Name', 'Department', 'Date', 'Start', 'End'],
  ['Example Staff (delete row)', 'Kitchen', '2026-10-12', '07:00', '15:00']
], 'Kitchen');
check('older uploader keeps the row when the example helper is not loaded', legKeep.length === 1);
lctx.r34ExampleName = ctx.r34ExampleName;
const legEx = lctx.sheetRowsToShifts([
  ['Name', 'Department', 'Date', 'Start', 'End'],
  ['Example Staff (delete row)', 'Kitchen', '2026-10-12', '07:00', '15:00'],
  ['Sami Lal', 'Kitchen', '2026-10-12', '08:00', '16:00']
], 'Kitchen');
check('older uploader skips an example row when the helper is loaded', legEx.length === 1 && legEx[0].rawName === 'Sami Lal', JSON.stringify(legEx));

check('confirm card, cancel, alias search and copy last week are in the client', src.indexOf('Confirm upload') >= 0 && src.indexOf('id="r34-cancel"') >= 0 && src.indexOf('class="ui-input w-full r34-q"') >= 0 && src.indexOf('Copy last week') >= 0 && src.indexOf('saved as an alias') >= 0);
check('hours warning, swap request and shift-updated badge are in the client', src.indexOf('id="r34-confirm-warn"') >= 0 && src.indexOf('Request a swap') >= 0 && src.indexOf('Shift updated') >= 0 && src.indexOf('r34-swap-q') >= 0 && fs.readFileSync(path.join(root, 'public/assets/r380.js'), 'utf8').indexOf('id="r38-swaps"') >= 0);

function grabFn(file, name) {
  const body = fs.readFileSync(file, 'utf8');
  const start = body.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('missing ' + name);
  let i = body.indexOf('{', start), depth = 0;
  for (; i < body.length; i++) {
    if (body[i] === '{') depth++;
    else if (body[i] === '}') { depth--; if (!depth) return body.slice(start, i + 1); }
  }
  throw new Error('unclosed ' + name);
}
const liveSrc = ['r38Mins', 'r38LiveStatus'].map(n => grabFn(path.join(root, 'public/assets/r380.js'), n)).join('\n');
const live = { console };
vm.createContext(live);
vm.runInContext(liveSrc, live);
const shift = { start: '06:30', end: '10:30', start2: '17:00', end2: '21:00' };
check('08:00 is On now', live.r38LiveStatus(shift, '08:00') === 'now');
check('12:00 is On break between the halves', live.r38LiveStatus(shift, '12:00') === 'break');
check('18:00 is On now for the second half', live.r38LiveStatus(shift, '18:00') === 'now');
check('05:00 is Later', live.r38LiveStatus(shift, '05:00') === 'later');
check('22:00 is Finished', live.r38LiveStatus(shift, '22:00') === 'finished');
check('a single shift at 09:00 is On now and at 16:00 is Finished', live.r38LiveStatus({ start: '07:00', end: '15:00' }, '09:00') === 'now' && live.r38LiveStatus({ start: '07:00', end: '15:00' }, '16:00') === 'finished');
check('docs r380.js matches public', fs.readFileSync(path.join(root, 'docs/assets/r380.js'), 'utf8') === fs.readFileSync(path.join(root, 'public/assets/r380.js'), 'utf8'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
