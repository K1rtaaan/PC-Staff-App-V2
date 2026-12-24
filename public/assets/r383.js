/* 3.8.3: Admin › Management Meal Reports — recipients (max 10), weekly/monthly on-off, send now / test. */
function r383Back(){ return v3IsSuper() ? v3Back('manage','Manage') : v3Back('adminhub','Admin'); }
function r383OkEmail(v){ return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v||'').trim()); }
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
    if (!r383OkEmail(email)) { msg('Enter a valid email address.', true); toast('Enter a valid email address','error'); return; }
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
}
