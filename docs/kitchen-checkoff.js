/* PCR Staff App — Live Check-Off (Trial). Side-by-side with the printed kitchen sheet.
 * Printing is unchanged. Loaded after v3.js; patches Kitchen Admin navigation only. */
(function () {
  var KCO_TAB = 'kitchencheckoff';
  var KCO = {
    date: '',
    meal: '',
    q: '',
    filter: 'all',
    data: null,
    busy: {},
    prompt: null,
    walkin: false
  };

  function kcoEsc(s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function kcoToday() { return typeof fijiDateString === 'function' ? fijiDateString() : new Date(Date.now() + 12 * 3600e3).toISOString().slice(0, 10); }
  function kcoYesterday() {
    if (typeof addFijiDays === 'function' && typeof getFijiNow === 'function') return fijiDateString(addFijiDays(getFijiNow(), -1));
    return kcoToday();
  }
  function kcoDefaultMeal() {
    var h = 12;
    try { h = getFijiNow().getUTCHours(); } catch (e) {}
    if (h < 10) return 'breakfast';
    if (h < 15) return 'lunch';
    return 'dinner';
  }
  function kcoCan() { return typeof v3CanChef === 'function' ? v3CanChef() : false; }
  function kcoMealLabel(m) { return m === 'breakfast' ? 'Breakfast' : (m === 'dinner' ? 'Dinner' : 'Lunch'); }

  function kcoInstallNav() {
    if (typeof V35_HUBS === 'undefined' || !V35_HUBS.kitchen) return;
    var tabs = V35_HUBS.kitchen.tabs;
    if (!tabs.some(function (t) { return t[0] === KCO_TAB; })) {
      tabs.splice(1, 0, [KCO_TAB, 'Check-Off', 'fa-clipboard-check']);
    }
    if (typeof V35_PAGES !== 'undefined' && V35_PAGES.indexOf(KCO_TAB) < 0) V35_PAGES.push(KCO_TAB);
    if (typeof V3_TITLES !== 'undefined') V3_TITLES[KCO_TAB] = 'Live Check-Off (Trial)';
    if (typeof V3_ROLE_TABS !== 'undefined') V3_ROLE_TABS[KCO_TAB] = 'kitchen';
    if (typeof A32_GUIDE_TABS !== 'undefined') A32_GUIDE_TABS[KCO_TAB] = 'kitchen';

    if (typeof canPrivilegedTab === 'function') {
      var baseCan = canPrivilegedTab;
      canPrivilegedTab = function (tab) {
        var t = typeof v35Target === 'function' ? v35Target(tab).tab : tab;
        if (t === KCO_TAB) return kcoCan();
        return baseCan(tab);
      };
    }

    if (typeof v35Navigate === 'function') {
      var origNav = v35Navigate;
      v35Navigate = function (tab) {
        var T = typeof v35Target === 'function' ? v35Target(tab) : { tab: tab };
        if (T.tab !== KCO_TAB) return origNav(tab);
        if (!canPrivilegedTab(KCO_TAB)) { toast('That area is not part of your role', 'error'); return origNav('home'); }
        if (state._v3Timer) { clearInterval(state._v3Timer); state._v3Timer = null; }
        if (state._homeRemTimer) { clearInterval(state._homeRemTimer); state._homeRemTimer = null; }
        if (typeof V35 !== 'undefined') V35.tok++;
        state.tab = KCO_TAB;
        state._roleMode = 'kitchen';
        var ht = document.getElementById('header-title');
        if (ht) ht.textContent = 'Kitchen Admin';
        var sticky = document.getElementById('app-sticky');
        if (sticky) sticky.classList.remove('hidden');
        try { history.replaceState(null, '', location.pathname + location.search + '#' + KCO_TAB); } catch (e) {}
        Promise.resolve().then(kcoRender).catch(function (e) { console.error(e); toast('Could not open Live Check-Off', 'error'); });
        if (typeof renderNav === 'function') renderNav('#bottom-nav');
        if (typeof renderDataStatus === 'function') renderDataStatus();
        var mc = document.getElementById('main-content'); if (mc) mc.scrollTop = 0;
        try { window.scrollTo(0, 0); } catch (e2) {}
        if (typeof v3PollNotifications === 'function') v3PollNotifications();
        if (typeof a32AfterNav === 'function') a32AfterNav(KCO_TAB);
      };
      navigate = function (tab) { return v35Navigate(tab); };
    }
  }

  function kcoCounted(meal, o) {
    var st = String((o && o.status) || '');
    if (meal === 'breakfast') return ['ordered', 'late_approved', 'approved', 'prepared', 'served'].indexOf(st) >= 0;
    return !!st && ['cancelled', 'rejected', 'declined', 'late_pending', 'special_pending'].indexOf(st) < 0;
  }
  function kcoNote(o) {
    if (typeof kitchenNoteOf === 'function') return kitchenNoteOf(o);
    return String((o && (o.specialNote || o.notes)) || '').trim();
  }
  function kcoWaitHint(note) { return /wait\s*list|waiting\s*list|give to waiting/i.test(String(note || '')); }
  function kcoHhmm(stamp) {
    var m = String(stamp || '').match(/(\d{1,2}):(\d{2})/);
    if (!m) return '';
    return (m[1].length < 2 ? '0' : '') + m[1] + ':' + m[2];
  }
  function kcoDemoUser() {
    var db = loadDemo();
    var email = String((state.user && state.user.email) || '').toLowerCase();
    return (db.users || []).find(function (u) { return String(u.email).toLowerCase() === email; }) || state.user;
  }
  function kcoDemoCan(u) {
    if (!u) return false;
    var p = typeof v3ParsePerms === 'function' ? v3ParsePerms(u) : [];
    return p.indexOf('chef') >= 0 || p.indexOf('kitchen') >= 0 || p.indexOf('admin') >= 0 || p.indexOf('super_admin') >= 0;
  }
  function kcoDemoName(u) {
    if (!u) return '';
    var pref = String(u.preferredName || '').trim();
    return pref || ((u.firstName || '') + ' ' + (u.lastName || '')).trim() || u.userName || '';
  }
  function kcoDemoList(p) {
    var db = loadDemo();
    var me = kcoDemoUser();
    if (!kcoDemoCan(me)) return { success: false, error: 'Chef / kitchen / admin only' };
    var meal = String(p.mealType || p.meal || 'lunch').toLowerCase();
    if (['breakfast', 'lunch', 'dinner'].indexOf(meal) < 0) meal = 'lunch';
    var date = String(p.serviceDate || kcoToday()).slice(0, 10);
    var key = meal === 'breakfast' ? 'breakfastOrders' : (meal === 'dinner' ? 'dinnerOrders' : 'lunchOrders');
    db.kitchenCheckoffs = db.kitchenCheckoffs || [];
    var recs = db.kitchenCheckoffs;
    var orders = (db[key] || []).filter(function (o) { return String(o.serviceDate).slice(0, 10) === date && kcoCounted(meal, o); }).map(function (o) {
      var rec = recs.find(function (r) { return String(r.orderId) === String(o.id) && r.mealType === meal && String(r.serviceDate).slice(0, 10) === date; });
      var note = kcoNote(o);
      var st = rec ? String(rec.checkoffStatus || 'waiting') : 'waiting';
      if (st !== 'served' && st !== 'waitlist') st = 'waiting';
      var u = (db.users || []).find(function (x) { return String(x.email).toLowerCase() === String(o.userEmail || '').toLowerCase(); });
      return {
        orderId: o.id, userEmail: o.userEmail, userName: kcoDemoName(u) || o.userName || '', department: o.department || '',
        mealChoice: o.mealChoice || (meal === 'dinner' ? 'Standard' : kcoMealLabel(meal)),
        note: note, waitlistHint: kcoWaitHint(note), checkoffStatus: st,
        servedAt: rec ? rec.servedAt || '' : '', servedTime: rec ? kcoHhmm(rec.servedAt) : '',
        servedBy: rec ? rec.servedBy || '' : '', waitlistRecipient: rec ? rec.waitlistRecipient || '' : '',
        waitlistNote: rec ? rec.waitlistNote || '' : '', checkoffId: rec ? rec.id : ''
      };
    });
    orders.sort(function (a, b) {
      var aw = a.checkoffStatus === 'waiting' ? 0 : 1, bw = b.checkoffStatus === 'waiting' ? 0 : 1;
      return aw !== bw ? aw - bw : String(a.userName).localeCompare(String(b.userName));
    });
    var walkins = recs.filter(function (r) { return String(r.serviceDate).slice(0, 10) === date && r.mealType === meal && r.checkoffStatus === 'walkin'; }).map(function (r) {
      return { id: r.id, userName: r.userName, department: r.department || '', mealChoice: r.mealChoice || '', waitlistRecipient: r.waitlistRecipient || r.userName, waitlistNote: r.waitlistNote || '', servedAt: r.servedAt || '', servedTime: kcoHhmm(r.servedAt), servedBy: r.servedBy || '', checkoffStatus: 'walkin' };
    });
    var served = 0, waitlistReleased = 0, remaining = 0;
    orders.forEach(function (o) { if (o.checkoffStatus === 'served') served++; else if (o.checkoffStatus === 'waitlist') waitlistReleased++; else remaining++; });
    var staff = (db.users || []).filter(function (u) { return u.active !== false; }).map(function (u) { return { email: u.email, name: kcoDemoName(u), department: u.department || '' }; });
    return { success: true, data: { serviceDate: date, mealType: meal, today: kcoToday(), orders: orders, walkins: walkins, staff: staff,
      summary: { ordered: orders.length, served: served, remaining: remaining, waitlistReleased: waitlistReleased, walkinsServed: walkins.length, waitlistSpare: waitlistReleased + walkins.length } } };
  }
  function kcoDemoMark(p) {
    var db = loadDemo();
    var me = kcoDemoUser();
    if (!kcoDemoCan(me)) return { success: false, error: 'Chef / kitchen / admin only' };
    var meal = String(p.mealType || p.meal || '').toLowerCase();
    var date = String(p.serviceDate || kcoToday()).slice(0, 10);
    var orderId = String(p.orderId || p.id || '');
    var action = String(p.status || '').toLowerCase();
    if (action === 'waiting') action = 'undo';
    var key = meal === 'breakfast' ? 'breakfastOrders' : (meal === 'dinner' ? 'dinnerOrders' : 'lunchOrders');
    var order = (db[key] || []).find(function (o) { return String(o.id) === orderId && String(o.serviceDate).slice(0, 10) === date; });
    if (!order) return { success: false, error: 'Order not found for this meal and date' };
    db.kitchenCheckoffs = db.kitchenCheckoffs || [];
    var rec = db.kitchenCheckoffs.find(function (r) { return String(r.orderId) === orderId && r.mealType === meal && String(r.serviceDate).slice(0, 10) === date; });
    var now = formatFiji();
    if (!rec) {
      rec = { id: uid('kco'), serviceDate: date, mealType: meal, orderId: orderId, userEmail: order.userEmail, userName: order.userName, department: order.department, mealChoice: order.mealChoice };
      db.kitchenCheckoffs.push(rec);
    }
    rec.checkoffStatus = action === 'undo' ? 'waiting' : action;
    rec.servedAt = action === 'undo' ? '' : now;
    rec.servedBy = action === 'undo' ? '' : String(me.email || '');
    rec.waitlistRecipient = action === 'waitlist' ? String(p.waitlistRecipient || '') : '';
    rec.waitlistNote = action === 'waitlist' ? String(p.waitlistNote || '') : '';
    rec.updatedAt = now;
    saveDemo(db);
    return { success: true, data: { checkoff: rec, list: kcoDemoList({ mealType: meal, serviceDate: date }).data } };
  }
  function kcoDemoWalkin(p) {
    var db = loadDemo();
    var me = kcoDemoUser();
    if (!kcoDemoCan(me)) return { success: false, error: 'Chef / kitchen / admin only' };
    var name = String(p.userName || p.waitlistRecipient || '').trim();
    if (!name) return { success: false, error: 'Enter the staff name who collected the plate' };
    var meal = String(p.mealType || p.meal || 'lunch').toLowerCase();
    var date = String(p.serviceDate || kcoToday()).slice(0, 10);
    db.kitchenCheckoffs = db.kitchenCheckoffs || [];
    var now = formatFiji();
    var row = { id: uid('kcw'), serviceDate: date, mealType: meal, orderId: '', userEmail: p.userEmail || '', userName: name, department: p.department || '',
      mealChoice: p.mealChoice || kcoMealLabel(meal), checkoffStatus: 'walkin', servedAt: now, servedBy: String(me.email || ''), waitlistRecipient: name, waitlistNote: p.note || p.waitlistNote || '', updatedAt: now };
    db.kitchenCheckoffs.push(row);
    saveDemo(db);
    return { success: true, data: { walkin: row, list: kcoDemoList({ mealType: meal, serviceDate: date }).data } };
  }

  function kcoWrapDemo() {
    if (typeof demoApiCore !== 'function') return;
    var prev = demoApiCore;
    demoApiCore = async function (action, p) {
      if (action === 'getKitchenCheckoffList') return kcoDemoList(p || {});
      if (action === 'markMealCheckoff') return kcoDemoMark(p || {});
      if (action === 'logKitchenWaitlistPlate') return kcoDemoWalkin(p || {});
      return prev(action, p);
    };
  }

  function kcoEnsureState() {
    if (!KCO.date) KCO.date = kcoToday();
    if (!KCO.meal) KCO.meal = kcoDefaultMeal();
  }

  function kcoFiltered() {
    var d = KCO.data || { orders: [], walkins: [] };
    var q = String(KCO.q || '').trim().toLowerCase();
    var orders = (d.orders || []).filter(function (o) {
      if (KCO.filter === 'waiting' && o.checkoffStatus !== 'waiting') return false;
      if (KCO.filter === 'served' && o.checkoffStatus !== 'served') return false;
      if (KCO.filter === 'waitlist' && o.checkoffStatus !== 'waitlist') return false;
      if (!q) return true;
      return (String(o.userName) + ' ' + String(o.department) + ' ' + String(o.mealChoice) + ' ' + String(o.note)).toLowerCase().indexOf(q) >= 0;
    });
    var walkins = (d.walkins || []).filter(function (w) {
      if (KCO.filter === 'waiting' || KCO.filter === 'served') return false;
      if (!q) return KCO.filter === 'all' || KCO.filter === 'waitlist';
      return (String(w.userName) + ' ' + String(w.department) + ' ' + String(w.mealChoice) + ' ' + String(w.waitlistNote)).toLowerCase().indexOf(q) >= 0;
    });
    return { orders: orders, walkins: walkins };
  }

  function kcoSummaryHtml(s) {
    s = s || {};
    function cell(id, label, n, cls) {
      return '<div class="rounded-xl bg-slate-900/50 border border-slate-700/50 p-2 text-center min-w-0"><p class="text-[10px] uppercase tracking-wide text-slate-400">' + label + '</p><p class="text-2xl font-bold ' + cls + '" id="' + id + '">' + (n || 0) + '</p></div>';
    }
    return '<div class="grid grid-cols-4 gap-1.5" id="kco-summary">' +
      cell('kco-n-ordered', 'Ordered', s.ordered, 'text-slate-100') +
      cell('kco-n-served', 'Served', s.served, 'text-emerald-300') +
      cell('kco-n-remain', 'Remaining', s.remaining, 'text-amber-200') +
      cell('kco-n-wait', 'Waitlist / Spare', s.waitlistSpare, 'text-sky-200') +
      '</div>';
  }

  function kcoRowHtml(o) {
    var served = o.checkoffStatus === 'served';
    var wait = o.checkoffStatus === 'waitlist';
    var note = o.note ? '<p class="text-xs mt-1 ' + (o.waitlistHint ? 'text-amber-100' : 'text-amber-200') + ' break-words">' +
      (o.waitlistHint ? '<span class="inline-block rounded-md bg-amber-500/25 border border-amber-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-100 mr-1">WAITLIST</span>' : '') +
      kcoEsc(o.note) + '</p>' : '';
    var actions;
    if (served) {
      actions = '<div class="flex flex-col gap-1.5 shrink-0 w-[7.5rem]">' +
        '<div class="rounded-xl bg-emerald-600 text-white text-center py-3 text-sm font-semibold">Served · ' + kcoEsc(o.servedTime || '') + '</div>' +
        '<button type="button" class="kco-undo rounded-xl py-2 text-xs border border-slate-500 text-slate-200" data-id="' + kcoEsc(o.orderId) + '">Undo</button></div>';
    } else if (wait) {
      actions = '<div class="flex flex-col gap-1.5 shrink-0 w-[7.5rem]">' +
        '<div class="rounded-xl bg-sky-700/80 text-white text-center py-3 text-xs font-semibold">Waitlist' + (o.waitlistRecipient ? '<br>' + kcoEsc(o.waitlistRecipient) : '') + '</div>' +
        '<button type="button" class="kco-undo rounded-xl py-2 text-xs border border-slate-500 text-slate-200" data-id="' + kcoEsc(o.orderId) + '">Undo</button></div>';
    } else {
      actions = '<div class="flex flex-col gap-1.5 shrink-0 w-[7.5rem]">' +
        '<button type="button" class="kco-served rounded-xl bg-teal-600 text-white py-3.5 text-base font-bold" data-id="' + kcoEsc(o.orderId) + '">Served</button>' +
        '<button type="button" class="kco-wait rounded-xl py-2 text-xs border border-sky-500/50 text-sky-200" data-id="' + kcoEsc(o.orderId) + '">Move to Waitlist</button></div>';
    }
    return '<article class="glass rounded-2xl p-3 flex gap-3 items-stretch min-w-0 kco-row" data-id="' + kcoEsc(o.orderId) + '" data-status="' + kcoEsc(o.checkoffStatus) + '">' +
      '<div class="min-w-0 flex-1"><p class="text-base font-semibold text-slate-100 break-words">' + kcoEsc(o.userName) + '</p>' +
      '<p class="text-xs text-slate-400">' + kcoEsc(o.department || '') + '</p>' +
      '<p class="text-sm text-teal-200 mt-1 break-words">' + kcoEsc(o.mealChoice || '') + '</p>' + note +
      (wait && o.waitlistNote ? '<p class="text-[11px] text-sky-200 mt-1">' + kcoEsc(o.waitlistNote) + '</p>' : '') +
      '</div>' + actions + '</article>';
  }

  function kcoWalkinHtml(w) {
    return '<article class="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-3 min-w-0">' +
      '<p class="text-sm font-semibold text-slate-100">' + kcoEsc(w.userName) + ' <span class="text-[10px] text-sky-200">walk-in / spare</span></p>' +
      '<p class="text-xs text-slate-400">' + kcoEsc(w.department || '') + (w.mealChoice ? ' · ' + kcoEsc(w.mealChoice) : '') + '</p>' +
      (w.waitlistNote ? '<p class="text-[11px] text-sky-100 mt-1">' + kcoEsc(w.waitlistNote) + '</p>' : '') +
      '<p class="text-[10px] text-slate-500 mt-1">Given ' + kcoEsc(w.servedTime || '') + '</p></article>';
  }

  function kcoPromptHtml() {
    if (!KCO.prompt) return '';
    var staff = ((KCO.data && KCO.data.staff) || []).slice(0, 80);
    return '<div class="fixed inset-0 z-[180] bg-black/60 flex items-end sm:items-center justify-center p-3" id="kco-prompt">' +
      '<div class="glass rounded-2xl p-4 w-full max-w-md space-y-2">' +
      '<p class="text-sm font-semibold text-slate-100">Release plate to waitlist</p>' +
      '<p class="text-[11px] text-slate-400">Optional: who collected it.</p>' +
      '<input id="kco-wl-name" class="ui-input w-full" maxlength="80" placeholder="Staff name or free text" list="kco-staff-list"/>' +
      '<datalist id="kco-staff-list">' + staff.map(function (s) { return '<option value="' + kcoEsc(s.name) + '">' + kcoEsc(s.department) + '</option>'; }).join('') + '</datalist>' +
      '<input id="kco-wl-note" class="ui-input w-full" maxlength="160" placeholder="Note (optional)"/>' +
      '<div class="flex gap-2"><button type="button" id="kco-wl-cancel" class="flex-1 rounded-xl py-2.5 text-sm border border-slate-600 text-slate-200">Cancel</button>' +
      '<button type="button" id="kco-wl-go" class="flex-1 rounded-xl py-2.5 text-sm bg-sky-600 text-white font-semibold">Release plate</button></div></div></div>';
  }

  function kcoWalkinFormHtml() {
    if (!KCO.walkin) return '';
    return '<section class="glass rounded-2xl p-4 space-y-2" id="kco-walkin-form">' +
      '<p class="text-sm font-semibold text-slate-100">Add walk-in / waitlist plate</p>' +
      '<input id="kco-wi-name" class="ui-input w-full" maxlength="80" placeholder="Staff name"/>' +
      '<input id="kco-wi-dept" class="ui-input w-full" maxlength="40" placeholder="Department (optional)"/>' +
      '<input id="kco-wi-dish" class="ui-input w-full" maxlength="80" placeholder="Meal / dish"/>' +
      '<input id="kco-wi-note" class="ui-input w-full" maxlength="160" placeholder="Note (optional)"/>' +
      '<div class="flex gap-2"><button type="button" id="kco-wi-cancel" class="flex-1 rounded-xl py-2.5 text-sm border border-slate-600">Cancel</button>' +
      '<button type="button" id="kco-wi-save" class="flex-1 rounded-xl py-2.5 text-sm bg-teal-600 text-white font-semibold">Log plate</button></div></section>';
  }

  function kcoPaint() {
    var root = document.getElementById('kco-root');
    if (!root) return;
    kcoEnsureState();
    var d = KCO.data;
    var filt = kcoFiltered();
    var today = kcoToday(), yest = kcoYesterday();
    var pills = [['all', 'All'], ['waiting', 'Waiting'], ['served', 'Served'], ['waitlist', 'Waitlist / Released']];
    root.innerHTML =
      '<h2 class="text-base font-semibold text-slate-100 px-1" id="kco-title">Live Check-Off (Trial)</h2>' +
      '<div class="rounded-2xl border border-teal-500/30 bg-teal-500/10 px-3 py-2 text-xs text-teal-100" id="kco-trial-banner">Trial mode — runs side-by-side with the printed sheet. Printing is unchanged.</div>' +
      '<section class="glass rounded-2xl p-3 space-y-2">' +
      '<div class="flex gap-2 items-center"><input type="date" id="kco-date" class="ui-input flex-1 min-w-0" value="' + kcoEsc(KCO.date) + '"/>' +
      '<button type="button" class="kco-day rounded-lg px-2 py-2 text-[11px] ' + (KCO.date === yest ? 'bg-teal-600 text-white' : 'border border-slate-600 text-slate-300') + '" data-day="' + yest + '">Yesterday</button>' +
      '<button type="button" class="kco-day rounded-lg px-2 py-2 text-[11px] ' + (KCO.date === today ? 'bg-teal-600 text-white' : 'border border-slate-600 text-slate-300') + '" data-day="' + today + '">Today</button></div>' +
      '<div class="grid grid-cols-3 gap-1" id="kco-meals">' + ['breakfast', 'lunch', 'dinner'].map(function (m) {
        return '<button type="button" class="kco-meal rounded-xl py-2.5 text-sm ' + (KCO.meal === m ? 'bg-teal-600 text-white font-semibold' : 'bg-slate-800/70 text-slate-300') + '" data-meal="' + m + '">' + kcoMealLabel(m) + '</button>';
      }).join('') + '</div></section>' +
      (d ? kcoSummaryHtml(d.summary) : '<div class="glass rounded-2xl p-4 text-sm text-slate-400">Loading check-off list…</div>') +
      '<section class="glass rounded-2xl p-3 space-y-2">' +
      '<input id="kco-search" class="ui-input w-full" placeholder="Search name or department" value="' + kcoEsc(KCO.q) + '"/>' +
      '<div class="flex flex-wrap gap-1" id="kco-filters">' + pills.map(function (p) {
        return '<button type="button" class="kco-filter rounded-full px-3 py-1.5 text-[11px] ' + (KCO.filter === p[0] ? 'bg-teal-600 text-white font-semibold' : 'border border-slate-600 text-slate-300') + '" data-f="' + p[0] + '">' + p[1] + '</button>';
      }).join('') + '</div></section>' +
      '<button type="button" id="kco-add-walkin" class="w-full rounded-xl py-3 text-sm border border-sky-500/40 text-sky-100 font-semibold">Add Walk-In / Waitlist Plate</button>' +
      kcoWalkinFormHtml() +
      '<div class="space-y-2" id="kco-list">' +
      (d ? ((filt.orders.length || filt.walkins.length) ? filt.orders.map(kcoRowHtml).join('') + filt.walkins.map(kcoWalkinHtml).join('') : '<p class="text-sm text-slate-400 px-1">No plates match this filter.</p>') : '') +
      '</div>' + kcoPromptHtml();
    kcoBind();
  }

  function kcoBind() {
    var dateEl = document.getElementById('kco-date');
    if (dateEl) dateEl.onchange = function () { KCO.date = dateEl.value || kcoToday(); kcoLoad(); };
    document.querySelectorAll('.kco-day').forEach(function (b) { b.onclick = function () { KCO.date = b.dataset.day; kcoLoad(); }; });
    document.querySelectorAll('.kco-meal').forEach(function (b) { b.onclick = function () { KCO.meal = b.dataset.meal; kcoLoad(); }; });
    document.querySelectorAll('.kco-filter').forEach(function (b) { b.onclick = function () { KCO.filter = b.dataset.f; kcoPaint(); }; });
    var search = document.getElementById('kco-search');
    if (search) search.oninput = function () { KCO.q = search.value; var keep = search.selectionStart; kcoPaint(); var s2 = document.getElementById('kco-search'); if (s2) { s2.focus(); try { s2.setSelectionRange(keep, keep); } catch (e) {} } };
    document.querySelectorAll('.kco-served').forEach(function (b) { b.onclick = function () { kcoMark(b.dataset.id, 'served'); }; });
    document.querySelectorAll('.kco-undo').forEach(function (b) { b.onclick = function () { kcoMark(b.dataset.id, 'undo'); }; });
    document.querySelectorAll('.kco-wait').forEach(function (b) { b.onclick = function () { KCO.prompt = b.dataset.id; kcoPaint(); }; });
    var add = document.getElementById('kco-add-walkin');
    if (add) add.onclick = function () { KCO.walkin = true; kcoPaint(); };
    var wc = document.getElementById('kco-wi-cancel'); if (wc) wc.onclick = function () { KCO.walkin = false; kcoPaint(); };
    var ws = document.getElementById('kco-wi-save'); if (ws) ws.onclick = kcoSaveWalkin;
    var pc = document.getElementById('kco-wl-cancel'); if (pc) pc.onclick = function () { KCO.prompt = null; kcoPaint(); };
    var pg = document.getElementById('kco-wl-go'); if (pg) pg.onclick = function () {
      var name = (document.getElementById('kco-wl-name') || {}).value || '';
      var note = (document.getElementById('kco-wl-note') || {}).value || '';
      var id = KCO.prompt; KCO.prompt = null;
      kcoMark(id, 'waitlist', { waitlistRecipient: name, waitlistNote: note });
    };
  }

  function kcoApplyLocal(orderId, status, extra) {
    if (!KCO.data) return;
    (KCO.data.orders || []).forEach(function (o) {
      if (String(o.orderId) !== String(orderId)) return;
      if (status === 'undo') { o.checkoffStatus = 'waiting'; o.servedAt = ''; o.servedTime = ''; o.waitlistRecipient = ''; o.waitlistNote = ''; }
      else if (status === 'served') { o.checkoffStatus = 'served'; o.servedTime = kcoHhmm(formatFiji()); o.servedAt = formatFiji(); }
      else if (status === 'waitlist') { o.checkoffStatus = 'waitlist'; o.servedTime = kcoHhmm(formatFiji()); o.waitlistRecipient = (extra && extra.waitlistRecipient) || ''; o.waitlistNote = (extra && extra.waitlistNote) || ''; }
    });
    var served = 0, waitlistReleased = 0, remaining = 0;
    (KCO.data.orders || []).forEach(function (o) { if (o.checkoffStatus === 'served') served++; else if (o.checkoffStatus === 'waitlist') waitlistReleased++; else remaining++; });
    var walk = (KCO.data.walkins || []).length;
    KCO.data.summary = { ordered: (KCO.data.orders || []).length, served: served, remaining: remaining, waitlistReleased: waitlistReleased, walkinsServed: walk, waitlistSpare: waitlistReleased + walk };
  }

  async function kcoLoad() {
    kcoEnsureState();
    kcoPaint();
    try {
      var r = await api('getKitchenCheckoffList', { serviceDate: KCO.date, mealType: KCO.meal });
      if (state.tab !== KCO_TAB) return;
      if (!r || !r.success) { toast((r && r.error) || 'Could not load check-off list', 'error'); return; }
      KCO.data = r.data;
      kcoPaint();
    } catch (e) {
      if (typeof toastNetworkError === 'function') toastNetworkError(kcoLoad);
      else toast('Couldn\'t reach kitchen / server — try again', 'error');
    }
  }

  async function kcoMark(orderId, status, extra) {
    if (KCO.busy[orderId]) return;
    KCO.busy[orderId] = 1;
    var snap = KCO.data ? JSON.parse(JSON.stringify(KCO.data)) : null;
    kcoApplyLocal(orderId, status, extra);
    kcoPaint();
    var payload = Object.assign({ orderId: orderId, mealType: KCO.meal, serviceDate: KCO.date, status: status }, extra || {});
    try {
      var r = await api('markMealCheckoff', payload);
      if (!r || !r.success) throw new Error((r && r.error) || 'Could not save');
      if (r.data && r.data.list) KCO.data = r.data.list;
      kcoPaint();
    } catch (e) {
      if (snap) KCO.data = snap;
      kcoPaint();
      var retry = function () { kcoMark(orderId, status, extra); };
      if (e && e.network && typeof toastNetworkError === 'function') toastNetworkError(retry);
      else toast((e && e.message) || 'Could not save — try again', 'error');
    }
    delete KCO.busy[orderId];
  }

  async function kcoSaveWalkin() {
    var name = String((document.getElementById('kco-wi-name') || {}).value || '').trim();
    if (!name) { toast('Enter the staff name', 'error'); return; }
    var payload = {
      serviceDate: KCO.date, mealType: KCO.meal, userName: name,
      department: String((document.getElementById('kco-wi-dept') || {}).value || '').trim(),
      mealChoice: String((document.getElementById('kco-wi-dish') || {}).value || '').trim(),
      note: String((document.getElementById('kco-wi-note') || {}).value || '').trim()
    };
    try {
      var r = await api('logKitchenWaitlistPlate', payload);
      if (!r || !r.success) { toast((r && r.error) || 'Could not log plate', 'error'); return; }
      KCO.walkin = false;
      if (r.data && r.data.list) KCO.data = r.data.list;
      kcoPaint();
      toast('Walk-in plate logged', 'ok');
    } catch (e) {
      if (typeof toastNetworkError === 'function') toastNetworkError(kcoSaveWalkin);
      else toast('Couldn\'t reach kitchen / server — try again', 'error');
    }
  }

  async function kcoRender() {
    kcoEnsureState();
    var page = typeof v3Page === 'function' ? v3Page('<div id="kco-root" class="space-y-3"></div>', 'kitchencheckoff-root') : '<div id="kco-root"></div>';
    var main = document.getElementById('main-content');
    if (main) main.innerHTML = page;
    await kcoLoad();
  }

  kcoInstallNav();
  kcoWrapDemo();
  window.kcoRender = kcoRender;
  try {
    var hash = String(location.hash || '').replace(/^#/, '');
    if (hash === KCO_TAB && state.user && kcoCan()) navigate(KCO_TAB);
  } catch (e) {}
})();
