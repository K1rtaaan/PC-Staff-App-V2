/* 3.9.2: Admin › Management Meal Reports — recipients (max 10), weekly/monthly on-off, send now / test, custom date + item filters. */
function r383Back(){ return v3IsSuper() ? v3Back('manage','Manage') : v3Back('adminhub','Admin'); }
function r383OkEmail(v){ return typeof validateEmailAddress === 'function' ? validateEmailAddress(v).ok : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v||'').trim()); }
function r383EmailError(v){ return typeof validateEmailAddress === 'function' ? (validateEmailAddress(v).error || 'Enter a valid email address.') : 'Enter a valid email address.'; }
var r383Form = { fromDate:'', toDate:'', mealFilter:'all', itemFilter:[], departmentFilter:'', itemSearch:'' };
var r383Last = null;
function r383DefaultRange(d){
  const def = (d && d.defaultCustom) || {};
  if (def.fromDate && def.toDate) return def;
  const end = fijiDateString();
  return { fromDate: fijiDateString(addFijiDays(getFijiNow(), -13)), toDate: end };
}
function r383EnsureForm(d){
  const def = r383DefaultRange(d);
  if (!r383Form.fromDate) r383Form.fromDate = def.fromDate;
  if (!r383Form.toDate) r383Form.toDate = def.toDate;
}
function r383ReadForm(){
  const fromEl = $('#mmr-from'), toEl = $('#mmr-to'), mealEl = $('#mmr-meal'), deptEl = $('#mmr-dept'), searchEl = $('#mmr-item-q');
  if (fromEl) r383Form.fromDate = String(fromEl.value || '');
  if (toEl) r383Form.toDate = String(toEl.value || '');
  if (mealEl) r383Form.mealFilter = String(mealEl.value || 'all');
  if (deptEl) r383Form.departmentFilter = String(deptEl.value || '');
  if (searchEl) r383Form.itemSearch = String(searchEl.value || '');
  const boxes = document.querySelectorAll('.mmr-item-cb');
  if (boxes.length) {
    r383Form.itemFilter = [];
    boxes.forEach(function(cb){ if (cb.checked) r383Form.itemFilter.push(cb.value); });
  }
  return r383Form;
}
function r383SpanOk(from, to){
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return 'Enter dates as YYYY-MM-DD.';
  if (from > to) return 'From date must be on or before the to date.';
  const days = Math.round((Date.parse(to+'T12:00:00Z') - Date.parse(from+'T12:00:00Z')) / 86400000) + 1;
  if (days > 366) return 'Choose a date range of 366 days or fewer.';
  return '';
}
function r383Payload(){
  r383ReadForm();
  return {
    period: 'custom', kind: 'custom',
    fromDate: r383Form.fromDate, toDate: r383Form.toDate,
    mealFilter: r383Form.mealFilter || 'all',
    itemFilter: (r383Form.mealFilter === 'breakfast' || r383Form.mealFilter === 'lunch') ? [] : (r383Form.itemFilter || []).slice(),
    departmentFilter: r383Form.departmentFilter || ''
  };
}
function r383ItemList(d){
  const dishes = (d && d.dishes) || [];
  const q = String(r383Form.itemSearch || '').trim().toLowerCase();
  const picked = {};
  (r383Form.itemFilter || []).forEach(function(x){ picked[String(x).toLowerCase()] = 1; });
  const shown = dishes.filter(function(name){ return !q || String(name).toLowerCase().indexOf(q) >= 0; });
  const meal = r383Form.mealFilter || 'all';
  const dishOn = meal === 'all' || meal === 'dinner';
  if (!dishOn) return '<p class="text-[11px] text-slate-500">Dish filter applies when Dinner or All meals is selected.</p>';
  const allOn = !(r383Form.itemFilter || []).length;
  return '<label class="flex items-center gap-2 text-sm text-slate-100"><input type="checkbox" id="mmr-item-all"'+(allOn?' checked':'')+'/> All items</label>'+
    '<input id="mmr-item-q" type="search" class="ui-input w-full" placeholder="Search dishes" value="'+esc(r383Form.itemSearch || '')+'"/>'+
    '<div class="max-h-60 overflow-y-auto space-y-1" id="mmr-item-list">'+
    (shown.length ? shown.map(function(name){
      return '<label class="flex items-center gap-2 text-xs text-slate-200"><input type="checkbox" class="mmr-item-cb" value="'+esc(name)+'"'+(picked[String(name).toLowerCase()]?' checked':'')+'/> '+esc(name)+'</label>';
    }).join('') : '<p class="text-[11px] text-slate-500">No matching dishes on the live menu or in dinner orders.</p>')+
    '</div>';
}
function r383PreviewHtml(data){
  const rep = (data && data.report) || {}, meals = rep.meals || {}, roster = rep.roster || {};
  const items = rep.itemCounts || [];
  const days = rep.byDay || [];
  const most = rep.mostOrdered || [], least = rep.leastOrdered || [];
  const dishRows = function(list){
    if (!list.length) return '<p class="text-[11px] text-slate-500">None in this period.</p>';
    return list.map(function(x, i){ return '<div class="v3-row text-xs"><span class="truncate min-w-0">'+(i+1)+'. '+esc(x.item)+'</span><span class="text-slate-300">'+x.count+'</span></div>'; }).join('');
  };
  return '<div class="space-y-2" id="mmr-custom-out">'+
    ((data && data.archiveNote) || rep.archiveNote ? '<p class="text-[11px] text-amber-200">'+esc((data && data.archiveNote) || rep.archiveNote)+'</p>' : '')+
    '<div class="grid grid-cols-2 gap-2 text-center">'+
      '<div class="rounded-xl bg-slate-900/50 border border-slate-700/60 p-2"><p class="text-[10px] text-slate-400">Breakfast</p><p class="text-lg font-semibold text-slate-100">'+(meals.breakfast||0)+'</p></div>'+
      '<div class="rounded-xl bg-slate-900/50 border border-slate-700/60 p-2"><p class="text-[10px] text-slate-400">Lunch</p><p class="text-lg font-semibold text-slate-100">'+(meals.lunch||0)+'</p></div>'+
      '<div class="rounded-xl bg-slate-900/50 border border-slate-700/60 p-2"><p class="text-[10px] text-slate-400">Dinner</p><p class="text-lg font-semibold text-slate-100">'+(meals.dinner||0)+'</p></div>'+
      '<div class="rounded-xl bg-slate-900/50 border border-slate-700/60 p-2"><p class="text-[10px] text-slate-400">Total orders</p><p class="text-lg font-semibold text-slate-100">'+(meals.total||0)+'</p></div>'+
    '</div>'+
    '<p class="text-[11px] text-slate-300">Meals ordered vs rostered staff: '+(roster.missing ? esc(roster.note || 'No roster for this period.') : (esc(String(roster.staffDays||0))+' staff-days · uptake '+(roster.uptakePct==null?'—':roster.uptakePct+'%')))+'</p>'+
    '<p class="text-[10px] text-slate-500">'+esc(roster.note || '')+'</p>'+
    '<p class="v3-section-title pt-1">Filtered item counts</p>'+
    (items.length ? items.map(function(x){ return '<div class="v3-row text-xs"><span class="truncate min-w-0">'+esc(x.item)+'</span><span class="text-slate-300">'+x.count+'</span></div>'; }).join('') : '<p class="text-[11px] text-slate-500">None in this period.</p>')+
    '<p class="v3-section-title pt-1">Most ordered dishes</p>'+dishRows(most)+
    '<p class="v3-section-title pt-1">Least ordered dishes</p>'+dishRows(least)+
    '<p class="v3-section-title pt-1">Daily breakdown</p>'+
    '<div class="overflow-x-auto"><table class="w-full text-[10px] text-left"><thead><tr class="text-slate-400"><th class="py-1">Date</th><th>B</th><th>L</th><th>D</th><th>Total</th></tr></thead><tbody>'+
    days.map(function(r){ return '<tr class="border-t border-slate-700/40 text-slate-200"><td class="py-1">'+esc(r.date)+'</td><td>'+r.breakfast+'</td><td>'+r.lunch+'</td><td>'+r.dinner+'</td><td>'+r.total+'</td></tr>'; }).join('')+
    '</tbody></table></div>'+
    '<pre class="text-[11px] text-slate-300 whitespace-pre-wrap break-words bg-slate-950/50 rounded-xl p-3">'+esc((data && data.text) || '')+'</pre></div>';
}
function r383CustomCard(d){
  r383EnsureForm(d);
  const depts = (d.departments && d.departments.length) ? d.departments : (typeof PCR_DEPARTMENTS !== 'undefined' ? PCR_DEPARTMENTS : []);
  return v3Card(v3Title('fa-calendar-days','Custom Report')+
    '<p class="text-[11px] text-slate-400">Pick any dates (up to 366 days) and optional meal, dish and department filters. Defaults to the last 14 days. Preview, print, download CSV, or send to the current recipient list.</p>'+
    '<div class="grid grid-cols-2 gap-2">'+
      '<div class="space-y-1 min-w-0"><label class="text-[11px] text-slate-400" for="mmr-from">From date</label><input id="mmr-from" type="date" class="ui-input w-full" value="'+esc(r383Form.fromDate)+'"/></div>'+
      '<div class="space-y-1 min-w-0"><label class="text-[11px] text-slate-400" for="mmr-to">To date</label><input id="mmr-to" type="date" class="ui-input w-full" value="'+esc(r383Form.toDate)+'"/></div>'+
    '</div>'+
    '<div class="space-y-1"><label class="text-[11px] text-slate-400" for="mmr-meal">Meal filter</label>'+
      '<select id="mmr-meal" class="ui-input w-full"><option value="all"'+(r383Form.mealFilter==='all'?' selected':'')+'>All meals</option>'+
      '<option value="breakfast"'+(r383Form.mealFilter==='breakfast'?' selected':'')+'>Breakfast</option>'+
      '<option value="lunch"'+(r383Form.mealFilter==='lunch'?' selected':'')+'>Lunch</option>'+
      '<option value="dinner"'+(r383Form.mealFilter==='dinner'?' selected':'')+'>Dinner</option></select></div>'+
    '<div class="space-y-1" id="mmr-items-wrap"><label class="text-[11px] text-slate-400">Item / dish filter</label>'+r383ItemList(d)+'</div>'+
    '<div class="space-y-1"><label class="text-[11px] text-slate-400" for="mmr-dept">Department filter</label>'+
      '<select id="mmr-dept" class="ui-input w-full"><option value="">All departments</option>'+
      depts.map(function(x){ return '<option value="'+esc(x)+'"'+(r383Form.departmentFilter===x?' selected':'')+'>'+esc(x)+'</option>'; }).join('')+
      '</select></div>'+
    '<p class="text-[11px] text-rose-300 hidden" id="mmr-custom-err"></p>'+
    '<button type="button" id="mmr-custom-go" class="btn-primary w-full rounded-xl py-2.5 text-sm text-white font-semibold">Generate / Preview</button>'+
    '<div class="grid grid-cols-3 gap-2">'+
      '<button type="button" id="mmr-custom-print" class="rounded-xl py-2 text-xs border border-slate-600 text-slate-200"><i class="fa-solid fa-print mr-1"></i>Print / PDF</button>'+
      '<button type="button" id="mmr-custom-csv" class="rounded-xl py-2 text-xs border border-slate-600 text-slate-200"><i class="fa-solid fa-download mr-1"></i>Download CSV</button>'+
      '<button type="button" id="mmr-custom-send" class="rounded-xl py-2 text-xs border border-teal-500/40 text-teal-200">Send Now</button>'+
    '</div>'+
    '<div id="mmr-custom-preview">'+(r383Last ? r383PreviewHtml(r383Last) : '')+'</div>', 'mmr-custom-card');
}
function r383Paint(d){
  const rec = d.recipients || [], n = rec.length, max = d.max || 10;
  const list = rec.length ? rec.map(function(em){
    return '<div class="flex items-center gap-2 min-w-0" data-email="'+esc(em)+'"><p class="flex-1 min-w-0 text-sm text-slate-100 truncate">'+esc(em)+'</p>'+
      '<button type="button" class="mmr-rm shrink-0 rounded-lg px-3 py-1.5 text-xs border border-rose-500/40 text-rose-200" data-email="'+esc(em)+'">Remove</button></div>';
  }).join('') : '<p class="text-xs text-slate-400">No recipients yet. Add at least one email before sending.</p>';
  const weekly = d.weeklyWindow || {}, monthly = d.monthlyWindow || {};
  return r383Back() +
    v3Card(v3Title('fa-envelope-open-text','Management Meal Reports', '<span class="text-xs text-amber-200 font-semibold" id="mmr-count">'+n+' / '+max+'</span>')+
      '<p class="text-[11px] text-slate-400">Who receives the weekly (W.E. Sunday) and monthly management meal reports. Maximum 10 emails.</p>'+
      '<div class="space-y-2" id="mmr-list">'+list+'</div>'+
      '<div class="flex gap-2"><input id="mmr-email" type="email" class="ui-input flex-1 min-w-0" placeholder="Add an email address" maxlength="120"/>'+
      '<button type="button" id="mmr-add" class="rounded-xl px-3 text-xs border border-teal-500/40 text-teal-200">Add</button></div>'+
      '<p class="text-[11px] text-slate-500" id="mmr-msg">'+(d.customized ? 'Saved list.' : 'Using the default recipients until you add or remove someone.')+'</p>', 'mmr-rec-card')+
    v3Card(v3Title('fa-toggle-on','Automatic sends')+
      '<div class="flex items-center justify-between gap-2"><div><p class="text-sm text-slate-100">Weekly report</p><p class="text-[10px] text-slate-500">Monday morning Fiji · previous Mon–Sun'+(weekly.start ? ' · next window '+esc(weekly.start)+' to '+esc(weekly.end) : '')+'</p></div>'+
      '<button type="button" id="mmr-wk" class="rounded-lg px-3 py-1.5 text-xs '+(d.weeklyEnabled?'bg-teal-600 text-white':'bg-slate-700 text-slate-200')+'">'+(d.weeklyEnabled?'ON':'OFF')+'</button></div>'+
      '<div class="flex items-center justify-between gap-2"><div><p class="text-sm text-slate-100">Monthly report</p><p class="text-[10px] text-slate-500">1st of the month Fiji · previous calendar month'+(monthly.start ? ' · next window '+esc(monthly.start)+' to '+esc(monthly.end) : '')+'</p></div>'+
      '<button type="button" id="mmr-mo" class="rounded-lg px-3 py-1.5 text-xs '+(d.monthlyEnabled?'bg-teal-600 text-white':'bg-slate-700 text-slate-200')+'">'+(d.monthlyEnabled?'ON':'OFF')+'</button></div>'+
      '<button type="button" id="mmr-trig" class="w-full rounded-xl py-2 text-xs border border-slate-600 text-slate-200">Install Monday / 1st-of-month triggers</button>', 'mmr-auto-card')+
    r383CustomCard(d)+
    v3Card(v3Title('fa-paper-plane','Send now / test report')+
      '<p class="text-[11px] text-slate-400">Sends the real report to the current recipient list so you can check it on the Test app before going live.</p>'+
      '<div class="grid grid-cols-2 gap-2"><button type="button" id="mmr-send-w" class="btn-primary rounded-xl py-2.5 text-sm text-white font-semibold">Send weekly</button>'+
      '<button type="button" id="mmr-send-m" class="btn-primary rounded-xl py-2.5 text-sm text-white font-semibold">Send monthly</button></div>'+
      '<div class="grid grid-cols-2 gap-2"><button type="button" id="mmr-prev-w" class="rounded-xl py-2 text-xs border border-slate-600 text-slate-200">Preview weekly</button>'+
      '<button type="button" id="mmr-prev-m" class="rounded-xl py-2 text-xs border border-slate-600 text-slate-200">Preview monthly</button></div>'+
      '<pre id="mmr-preview" class="hidden text-[11px] text-slate-300 whitespace-pre-wrap break-words bg-slate-950/50 rounded-xl p-3"></pre>', 'mmr-send-card');
}
async function r383RenderMealReports(){
  if (!v3IsAdmin()) { toast('Admin only','error'); navigate('more'); return; }
  const tk = V35.tok;
  $('#main-content').innerHTML = v3Page(v3Card(v3Loading()), 'mealreports-root');
  const r = await api('getManagementMealReports', {}).catch(function(){ return null; });
  if (V35.tok !== tk) return;
  if (!r || !r.success) { $('#main-content').innerHTML = v3Page(r383Back() + v3Card('<p class="text-sm text-rose-300">'+esc((r && r.error) || 'Could not load Management Meal Reports')+'</p>')); return; }
  const paint = function(d){
    if (V35.tok !== tk || state.tab !== 'mealreports') return;
    r383ReadForm();
    $('#main-content').innerHTML = v3Page(r383Paint(d), 'mealreports-root');
    r383Bind(d, paint);
  };
  paint(r.data || {});
}
function r383Bind(d, paint){
  const msg = function(t, bad){ const el = $('#mmr-msg'); if (el) { el.textContent = t; el.className = 'text-[11px] '+(bad ? 'text-rose-300' : 'text-slate-500'); } };
  const add = $('#mmr-add'), inp = $('#mmr-email');
  if (add) add.onclick = async function(){
    const email = String(inp && inp.value || '').trim().toLowerCase();
    if (!r383OkEmail(email)) { const err = r383EmailError(email); msg(err, true); toast(err,'error'); return; }
    if ((d.recipients || []).map(function(x){ return String(x).toLowerCase(); }).indexOf(email) >= 0) { msg('That email is already on the list.', true); toast('That email is already on the list','error'); return; }
    if ((d.recipients || []).length >= (d.max || 10)) { msg('You can add up to 10 email addresses only.', true); toast('You can add up to 10 email addresses only','error'); return; }
    add.disabled = true;
    const r = await api('addManagementMealReportRecipient', { email: email }).catch(function(){ return null; });
    add.disabled = false;
    if (!r || !r.success) { msg((r && r.error) || 'Could not add that email', true); toast((r && r.error) || 'Could not add that email','error'); return; }
    toast('Recipient added','ok'); paint(r.data);
  };
  document.querySelectorAll('.mmr-rm').forEach(function(b){
    b.onclick = async function(){
      const email = b.dataset.email;
      if (!confirm('Remove '+email+' from the management meal reports?')) return;
      const r = await api('removeManagementMealReportRecipient', { email: email }).catch(function(){ return null; });
      if (!r || !r.success) { toast((r && r.error) || 'Could not remove that email','error'); return; }
      toast('Recipient removed','ok'); paint(r.data);
    };
  });
  const tog = async function(key, on){
    const payload = {}; payload[key] = !on;
    const r = await api('setManagementMealReportFlags', payload).catch(function(){ return null; });
    if (!r || !r.success) { toast((r && r.error) || 'Could not update','error'); return; }
    paint(r.data);
  };
  const wk = $('#mmr-wk'); if (wk) wk.onclick = function(){ tog('weeklyEnabled', !!d.weeklyEnabled); };
  const mo = $('#mmr-mo'); if (mo) mo.onclick = function(){ tog('monthlyEnabled', !!d.monthlyEnabled); };
  const send = async function(kind){
    const label = kind === 'monthly' ? 'monthly' : 'weekly';
    if (!confirm('Send the '+label+' management meal report now to '+(d.count||0)+' recipient'+((d.count||0)===1?'':'s')+'?')) return;
    const r = await api('sendManagementMealReportNow', { kind: kind }).catch(function(){ return null; });
    if (!r || !r.success) { toast((r && r.error) || 'Could not send the report','error'); return; }
    toast('Report sent to '+(r.data && r.data.to)+' recipient'+((r.data && r.data.to)===1?'':'s'),'ok');
  };
  const sw = $('#mmr-send-w'); if (sw) sw.onclick = function(){ send('weekly'); };
  const sm = $('#mmr-send-m'); if (sm) sm.onclick = function(){ send('monthly'); };
  const preview = async function(kind){
    const box = $('#mmr-preview'); if (box) { box.classList.remove('hidden'); box.textContent = 'Building preview…'; }
    const r = await api('previewManagementMealReport', { kind: kind }).catch(function(){ return null; });
    if (!box) return;
    if (!r || !r.success) { box.textContent = (r && r.error) || 'Could not build the preview'; return; }
    box.textContent = (r.data && r.data.text) || '';
  };
  const pw = $('#mmr-prev-w'); if (pw) pw.onclick = function(){ preview('weekly'); };
  const pm = $('#mmr-prev-m'); if (pm) pm.onclick = function(){ preview('monthly'); };
  const tr = $('#mmr-trig'); if (tr) tr.onclick = async function(){
    if (!confirm('Install the Monday 7:00 Fiji weekly trigger and the 1st-of-month 7:00 Fiji monthly trigger?')) return;
    const r = await api('installManagementMealReportTriggers', {}).catch(function(){ return null; });
    toast(r && r.success ? 'Automatic report triggers installed' : ((r && r.error) || 'Could not install triggers'), r && r.success ? 'ok' : 'error');
  };
  const err = function(t){ const el = $('#mmr-custom-err'); if (!el) return; if (t) { el.textContent = t; el.classList.remove('hidden'); } else { el.textContent = ''; el.classList.add('hidden'); } };
  const refreshItems = function(){
    r383ReadForm();
    const wrap = $('#mmr-items-wrap');
    if (wrap) wrap.innerHTML = '<label class="text-[11px] text-slate-400">Item / dish filter</label>'+r383ItemList(d);
    r383BindItems();
  };
  const r383BindItems = function(){
    const all = $('#mmr-item-all');
    if (all) all.onchange = function(){
      if (all.checked) { r383Form.itemFilter = []; document.querySelectorAll('.mmr-item-cb').forEach(function(cb){ cb.checked = false; }); }
    };
    document.querySelectorAll('.mmr-item-cb').forEach(function(cb){
      cb.onchange = function(){
        r383ReadForm();
        const a = $('#mmr-item-all'); if (a) a.checked = !(r383Form.itemFilter || []).length;
      };
    });
    const q = $('#mmr-item-q');
    if (q) q.oninput = function(){ r383Form.itemSearch = q.value; refreshItems(); const nq = $('#mmr-item-q'); if (nq) { nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); } };
  };
  r383BindItems();
  const meal = $('#mmr-meal'); if (meal) meal.onchange = function(){ r383Form.mealFilter = meal.value; if (meal.value === 'breakfast' || meal.value === 'lunch') r383Form.itemFilter = []; refreshItems(); };
  const generate = async function(){
    const payload = r383Payload();
    const bad = r383SpanOk(payload.fromDate, payload.toDate);
    if (bad) { err(bad); toast(bad, 'error'); r383Last = null; const box = $('#mmr-custom-preview'); if (box) box.innerHTML = ''; return null; }
    err('');
    const box = $('#mmr-custom-preview'); if (box) box.innerHTML = '<p class="text-[11px] text-slate-400">Building preview…</p>';
    const r = await api('previewManagementMealReport', payload).catch(function(){ return null; });
    if (!r || !r.success) { if (box) box.innerHTML = ''; err((r && r.error) || 'Could not build the preview'); toast((r && r.error) || 'Could not build the preview','error'); return null; }
    r383Last = r.data;
    if (box) box.innerHTML = r383PreviewHtml(r.data);
    return r.data;
  };
  const go = $('#mmr-custom-go'); if (go) go.onclick = function(){ generate(); };
  const need = async function(){ return r383Last && r383Last.report ? r383Last : await generate(); };
  const pr = $('#mmr-custom-print'); if (pr) pr.onclick = async function(){
    const data = await need(); if (!data) return;
    const title = 'Custom management meal report ' + ((data.report && data.report.window && data.report.window.start) || '') + ' to ' + ((data.report && data.report.window && data.report.window.end) || '');
    v3Print(title, data.html || '');
  };
  const csv = $('#mmr-custom-csv'); if (csv) csv.onclick = async function(){
    const data = await need(); if (!data) return;
    const name = 'management-meal-report-'+((data.report && data.report.window && data.report.window.start) || 'from')+'-to-'+((data.report && data.report.window && data.report.window.end) || 'to')+'.csv';
    downloadText(name, data.csv || '');
  };
  const cs = $('#mmr-custom-send'); if (cs) cs.onclick = async function(){
    const payload = r383Payload();
    const bad = r383SpanOk(payload.fromDate, payload.toDate);
    if (bad) { err(bad); toast(bad, 'error'); r383Last = null; const box = $('#mmr-custom-preview'); if (box) box.innerHTML = ''; return; }
    if (!confirm('Send this custom management meal report now to '+(d.count||0)+' recipient'+((d.count||0)===1?'':'s')+'?')) return;
    const r = await api('sendManagementMealReportNow', payload).catch(function(){ return null; });
    if (!r || !r.success) { toast((r && r.error) || 'Could not send the report','error'); return; }
    toast('Report sent to '+(r.data && r.data.to)+' recipient'+((r.data && r.data.to)===1?'':'s'),'ok');
  };
}
