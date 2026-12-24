// 3.8.3: week-ending file names and the Home roster gate (no browser).
// Run: node tools/tests/r383-home-roster.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', '..', 'public/assets/v3.js'), 'utf8');
let pass = 0, fail = 0;
function check(name, cond, extra) { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra && !cond ? ' — ' + extra : '')); }
function grab(name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('missing ' + name);
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (!depth) return src.slice(start, i + 1); }
  }
  throw new Error('unclosed ' + name);
}
eval(['r34D', 'r34Iso', 'r34Add', 'r34Monday', 'r34FileWeek'].map(grab).join('\n'));
check('W/E 01ST NOV 2026 → Monday 26 Oct', r34FileWeek('ROSTER W/E 01ST NOV 2026.xlsx') === '2026-10-26');
check('we 16 Dec 2026 → Monday 14 Dec', r34FileWeek('we 16 Dec 2026') === '2026-12-14');
check('W.E. 20 DEC 2026 → Monday 14 Dec', r34FileWeek('ROSTER W.E. 20 DEC 2026.xlsx') === '2026-12-14');
check('week ending 16 December 2026 → Monday 14 Dec', r34FileWeek('week ending 16 December 2026') === '2026-12-14');
check('W.E 16 Dec (no second dot) → Monday 14 Dec', r34FileWeek('W.E 16 Dec 2026') === '2026-12-14');
const on = src.match(/function r34On\(\)\{[^}]+\}/);
check('r34On does not hide staff behind leaders-only', !!(on && on[0].indexOf('r36SchedAllowed') < 0 && on[0].indexOf('feature_my_schedule') >= 0), on && on[0]);
const gate = src.match(/if \(tab === 'schedule' &&[^)]+\)/);
check('Schedule opens for staff when My Schedule is on', !!(gate && gate[0].indexOf('r36SchedAllowed') < 0 && gate[0].indexOf('feature_my_schedule') >= 0), gate && gate[0]);
const docs = fs.readFileSync(path.join(__dirname, '..', '..', 'docs/assets/v3.js'), 'utf8');
check('docs/assets/v3.js matches public', docs === src);
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
