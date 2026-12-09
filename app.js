(function () {
  'use strict';

  var AD = window.ADHKAR || { sections: [], ayahs: [], source: '' };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };

  var CITIES = [
    { name: 'الجيزة', lat: 30.0131, lon: 31.2089 },
    { name: 'القاهرة', lat: 30.0444, lon: 31.2357 },
    { name: 'الإسكندرية', lat: 31.2001, lon: 29.9187 },
    { name: 'المنصورة', lat: 31.0409, lon: 31.3785 },
    { name: 'أسيوط', lat: 27.1809, lon: 31.1837 },
    { name: 'مكة المكرمة', lat: 21.4225, lon: 39.8262 },
    { name: 'المدينة المنورة', lat: 24.4672, lon: 39.6111 },
    { name: 'الرياض', lat: 24.7136, lon: 46.6753 }
  ];

  var NOTIF = {
    server: 'https://ntfy.sh',
    topic: 'zilal-adhkar-9x4kq7m2',
    key: 'BEMjM0sNxh41x0a6Lz3YaqkJ7AUhZefxsOQgw-at69i0fM1CybVBcj7-QQXf4N_tPCgFnOXdRbQ5jrSrr9Yg9Lc'
  };

  var PRAYERS = [
    ['fajr', 'الفجر'], ['sunrise', 'الشروق'], ['dhuhr', 'الظهر'],
    ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء']
  ];

  var WARD = [
    { id: 'istighfar', text: 'أستغفر الله وأتوب إليه', target: 100 },
    { id: 'tasbih', text: 'سبحان الله وبحمده', target: 100 },
    { id: 'salah', text: 'اللهم صلِّ وسلّم على نبينا محمد', target: 10 }
  ];

  /* ---------------- state ---------------- */
  var KEY = 'zilal.adhkar.v1';

  function todayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function freshDay() { return { date: todayStr(), counts: {}, ward: {} }; }

  function readState() {
    var base = { lat: CITIES[0].lat, lon: CITIES[0].lon, city: CITIES[0].name, favs: [], day: freshDay(), hint: 0 };
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var s = JSON.parse(raw);
        base.lat = typeof s.lat === 'number' ? s.lat : base.lat;
        base.lon = typeof s.lon === 'number' ? s.lon : base.lon;
        base.city = s.city || base.city;
        base.favs = Array.isArray(s.favs) ? s.favs : [];
        base.hint = s.hint || 0;
        if (s.day && s.day.date === todayStr()) base.day = { date: s.day.date, counts: s.day.counts || {}, ward: s.day.ward || {} };
      }
    } catch (e) { /* private mode: keep in-memory */ }
    return base;
  }

  var S = readState();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
  }

  function rollover() {
    if (!S.day || S.day.date !== todayStr()) { S.day = freshDay(); save(); return true; }
    return false;
  }

  /* ---------------- index ---------------- */
  var ITEMS = {};      // id -> {item, section}
  var SECTION = {};    // id -> section
  AD.sections.forEach(function (sec) {
    SECTION[sec.id] = sec;
    sec.items.forEach(function (it) { ITEMS[it.id] = { item: it, section: sec }; });
  });

  var DAILY = ['morning', 'sleep', 'prayer', 'wake'];
  var SITUATIONS = ['sad', 'karb', 'sick', 'travel', 'rain', 'debt', 'istikhara'];
  var EXTRA = ['tasbih'];

  function norm(s) {
    return String(s || '')
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08F0-\u08FF]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/[^\u0621-\u064Aa-zA-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  /* ---------------- counters ---------------- */
  function doneOf(id) { return S.day.counts[id] || 0; }
  function isDone(id) { var it = ITEMS[id]; return it ? doneOf(id) >= it.item.count : false; }

  function bump(id, delta) {
    var it = ITEMS[id];
    if (!it) return;
    var max = it.item.count;
    var v = Math.min(max, Math.max(0, doneOf(id) + delta));
    S.day.counts[id] = v;
    save();
    return v;
  }

  function sectionDone(sec) {
    return sec.items.filter(function (it) { return doneOf(it.id) >= it.count; }).length;
  }

  function totalProgress() {
    var total = 0, done = 0;
    DAILY.forEach(function (id) {
      var sec = SECTION[id]; if (!sec) return;
      total += sec.items.length; done += sectionDone(sec);
    });
    return { total: total, done: done };
  }

  /* ---------------- prayer times ---------------- */
  function lib() { return window.Adhan || window.adhan || null; }

  function ptFor(date) {
    var A = lib();
    if (!A) return null;
    try {
      var coords = new A.Coordinates(S.lat, S.lon);
      var params = A.CalculationMethod.Egyptian();
      params.madhab = A.Madhab.Shafi;
      return new A.PrayerTimes(coords, date, params);
    } catch (e) { return null; }
  }

  function schedule() {
    var now = new Date();
    var pt = ptFor(now);
    if (!pt) return null;
    var list = PRAYERS.map(function (p) { return { key: p[0], name: p[1], time: pt.timeForPrayer(p[0]) }; });
    var next = null;
    for (var i = 0; i < list.length; i++) { if (list[i].time > now) { next = list[i]; break; } }
    var tomorrow = false;
    if (!next) {
      var t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 4, 0, 0);
      var pt2 = ptFor(t);
      next = { key: 'fajr', name: 'الفجر', time: pt2 ? pt2.fajr : t };
      tomorrow = true;
    }
    return { list: list, next: next, tomorrow: tomorrow };
  }

  function fmtTime(d) {
    if (!d) return '--:--';
    try {
      return d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit', hour12: true });
    } catch (e) {
      return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
    }
  }

  function two(n) { return String(n).padStart(2, '0'); }

  function countdownText(target) {
    var ms = target - new Date();
    if (ms < 0) ms = 0;
    var s = Math.floor(ms / 1000);
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return two(h) + ':' + two(m) + ':' + two(sec);
  }

  function hijriToday() {
    try {
      return new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
    } catch (e) { return ''; }
  }

  function gregToday() {
    try {
      return new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
    } catch (e) { return ''; }
  }

  /* ---------------- views ---------------- */
  var view = $('#view');

  function secCard(id) {
    var sec = SECTION[id];
    if (!sec) return '';
    var d = sectionDone(sec);
    var pill = d > 0 ? '<span class="done-pill">' + d + '/' + sec.items.length + '</span>' : '';
    return '<a class="sec-card" href="#/s/' + sec.id + '">' +
      '<span class="ic"><svg><use href="#i-' + sec.icon + '"/></svg></span>' +
      '<span class="txt"><span class="ttl">' + esc(sec.title) + '</span>' +
      '<span class="cnt">' + sec.items.length + ' ذكر</span></span>' + pill + '</a>';
  }

  function viewPrayer() {
    var sc = schedule();
    if (!sc) {
      return '<div class="empty"><span class="display">المواقيت مش متاحة</span>الصفحة محتاجة تحميل ملف الحساب.</div>';
    }
    var now = new Date();
    var times = sc.list.map(function (p) {
      var isNow = sc.next && sc.next.key === p.key && !sc.tomorrow;
      return '<div class="time' + (isNow ? ' now' : '') + '"><span class="n">' + p.name + '</span><span class="t">' + fmtTime(p.time) + '</span></div>';
    }).join('');

    return '<div class="stack">' +
      '<section class="hero">' +
        '<div class="hero-top">' +
          '<div><div class="hero-label">الصلاة الجاية</div><div class="hero-next">' + sc.next.name + '</div></div>' +
          '<div style="text-align:left"><div class="hero-label">' + (sc.tomorrow ? 'بكرة' : 'النهاردة') + '</div>' +
          '<div style="font-family:Jomhuria,serif;font-size:1.5rem;color:#f4e2b0;direction:ltr">' + fmtTime(sc.next.time) + '</div></div>' +
        '</div>' +
        '<div class="countdown" id="cd" data-target="' + sc.next.time.getTime() + '">' + countdownText(sc.next.time) + '</div>' +
        '<div class="hero-label">باقي على ' + sc.next.name + '</div>' +
        '<div class="hero-times">' + times + '</div>' +
      '</section>' +

      '<div class="loc-row"><span class="loc"><svg><use href="#i-pin"/></svg>' + esc(S.city) + '</span>' +
        '<button type="button" id="openSheet">تغيير الموقع</button></div>' +

      '<div class="loc-row"><span class="loc"><svg><use href="#i-bell"/></svg>' +
        '<span>تنبيه بذكر كل ٥ دقايق<br><small style="color:var(--muted);font-size:.76rem">من الفجر للعشاء، وبيشتغل والتطبيق مقفول</small></span></span>' +
        '<button type="button" id="notifBtn">' + (S.notif ? 'وقّف' : 'شغّل') + '</button></div>' +

      '<div class="section-label"><h2>بعد كل صلاة</h2><span>الأذكار اللي بعد السلام</span></div>' +
      '<div>' + secCard('prayer') + '</div>' +

      '<p style="font-size:.76rem;color:var(--muted);margin:6px 4px 0;line-height:1.7">المواقيت محسوبة على إحداثيات ' + esc(S.city) +
      '. لو المسجد عندك بيفرق دقيقة أو دقيقتين، اعتمد أذان المسجد.</p>' +
      '</div>';
  }

  function viewAdhkar() {
    return '<div class="stack">' +
      '<div class="search"><svg><use href="#i-search"/></svg>' +
        '<input id="q" type="search" inputmode="search" placeholder="دوّر على ذكر…" aria-label="بحث في الأذكار">' +
      '</div>' +
      '<div id="results"></div>' +
      '<div id="browse">' +
        '<div class="section-label"><h2>الأذكار اليومية</h2><span>صباح ومساء ونوم وصلاة</span></div>' +
        '<div class="grid">' + DAILY.map(secCard).join('') + '</div>' +
        '<div class="section-label"><h2>أذكار المواقف</h2><span>لما تحتاجها</span></div>' +
        '<div class="grid">' + SITUATIONS.map(secCard).join('') + '</div>' +
        '<div class="section-label"><h2>التسبيح والاستغفار</h2><span>خفيف على اللسان</span></div>' +
        '<div class="grid">' + EXTRA.map(secCard).join('') + '</div>' +
        '<p style="font-size:.76rem;color:var(--muted);margin:16px 4px 0;line-height:1.7">النصوص من «حصن المسلم» للشيخ سعيد بن علي بن وهف القحطاني.</p>' +
      '</div>' +
      '</div>';
  }

  function itemHTML(id, showSection) {
    var ref = ITEMS[id];
    if (!ref) return '';
    var it = ref.item, sec = ref.section;
    var done = doneOf(id);
    var left = Math.max(0, it.count - done);
    var finished = left === 0;
    var fav = S.favs.indexOf(id) > -1;
    var label = finished ? '<svg class="chk"><use href="#i-check"/></svg>'
      : '<span class="num">' + left + '</span>' + (it.count > 1 ? '<small>من ' + it.count + '</small>' : '');
    return '<article class="dhikr' + (finished ? ' done' : '') + '" data-id="' + id + '">' +
      (showSection ? '<div style="font-size:.72rem;color:var(--muted);margin-bottom:4px">' + esc(sec.title) + '</div>' : '') +
      '<p class="text">' + esc(it.text) + '</p>' +
      (it.note ? '<p class="note">' + esc(it.note) + '</p>' : '') +
      '<div class="meta">' +
        '<button type="button" class="count-btn" data-act="count" aria-label="عدّ الذكر">' + label + '</button>' +
        '<button type="button" class="fav-btn' + (fav ? ' on' : '') + '" data-act="fav" aria-label="المفضلة"><svg><use href="#i-star"/></svg></button>' +
      '</div></article>';
  }

  function viewSection(id) {
    var sec = SECTION[id];
    if (!sec) return '<div class="empty"><span class="display">القسم مش موجود</span><a href="#/adhkar">رجوع للأذكار</a></div>';
    var d = sectionDone(sec);
    var pct = Math.round((d / sec.items.length) * 100);
    return '<div>' +
      '<div class="page-head"><a class="back" href="#/adhkar" aria-label="رجوع"><svg><use href="#i-back"/></svg></a>' +
        '<div><h1>' + esc(sec.title) + '</h1><p>' + esc(sec.sub || '') + '</p></div></div>' +
      '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
      '<div class="progress-line"><span>' + d + ' من ' + sec.items.length + ' خلصت</span><span>' + pct + '%</span></div>' +
      '<div class="stack" style="margin-top:12px">' + sec.items.map(function (it) { return itemHTML(it.id, false); }).join('') + '</div>' +
      '</div>';
  }

  function viewFav() {
    var ids = S.favs.filter(function (id) { return ITEMS[id]; });
    if (!ids.length) {
      return '<div class="empty"><span class="display">المفضلة فاضية</span>دوس على النجمة جنب أي ذكر وهو هيقعد هنا.</div>';
    }
    return '<div><div class="section-label" style="margin-top:0"><h2>المفضلة</h2><span>' + ids.length + ' ذكر</span></div>' +
      '<div class="stack">' + ids.map(function (id) { return itemHTML(id, true); }).join('') + '</div></div>';
  }

  function dayIndex() {
    var d = new Date();
    var start = new Date(d.getFullYear(), 0, 0);
    return Math.floor((d - start) / 86400000);
  }

  function viewToday() {
    var di = dayIndex();
    var ayah = (AD.ayahs && AD.ayahs.length) ? AD.ayahs[di % AD.ayahs.length] : null;
    var tasbih = SECTION['tasbih'];
    var dhikr = tasbih ? tasbih.items[di % tasbih.items.length] : null;
    var pr = totalProgress();
    var pct = pr.total ? Math.round((pr.done / pr.total) * 100) : 0;

    var wardRows = WARD.map(function (w) {
      var v = S.day.ward[w.id] || 0;
      var p = Math.min(100, Math.round((v / w.target) * 100));
      return '<div class="ward-row" data-ward="' + w.id + '">' +
        '<div class="w-txt"><b>' + esc(w.text) + '</b><div class="w-bar"><i style="width:' + p + '%"></i></div></div>' +
        '<div class="w-count">' + v + '/' + w.target + '</div></div>';
    }).join('');

    return '<div class="stack">' +
      '<div class="section-label" style="margin-top:0"><h2>' + hijriToday() + '</h2><span>' + gregToday() + '</span></div>' +
      (ayah ? '<section class="ayah"><p class="q">' + esc(ayah.text) + '</p>' +
        '<div class="ref">' + esc(ayah.surah) + ' — الآية ' + ayah.num + '</div></section>' : '') +
      '<div class="section-label"><h2>ذكر اليوم</h2><span>يتغير كل يوم</span></div>' +
      (dhikr ? itemHTML(dhikr.id, false) : '') +
      '<div class="section-label"><h2>ورد اليوم</h2><span>دوس على السطر لما تخلصه</span></div>' +
      '<div class="ward">' + wardRows + '</div>' +
      '<div class="section-label"><h2>أذكار النهاردة</h2><span>الصباح والمساء والنوم والصلاة</span></div>' +
      '<div class="loc-row" style="flex-direction:column;align-items:stretch;gap:8px">' +
        '<div style="display:flex;justify-content:space-between;font-size:.85rem"><span>خلصت ' + pr.done + ' من ' + pr.total + '</span><span>' + pct + '%</span></div>' +
        '<div class="progress" style="margin:0"><i style="width:' + pct + '%"></i></div>' +
      '</div>' +
      '</div>';
  }

  /* ---------------- search ---------------- */
  function runSearch(q) {
    var box = $('#results'), browse = $('#browse');
    if (!box) return;
    var nq = norm(q);
    if (!nq || nq.length < 2) {
      box.innerHTML = '';
      if (browse) browse.hidden = false;
      return;
    }
    if (browse) browse.hidden = true;
    var hits = [];
    AD.sections.forEach(function (sec) {
      sec.items.forEach(function (it) {
        if (norm(it.text).indexOf(nq) > -1 || norm(sec.title).indexOf(nq) > -1) hits.push(it.id);
      });
    });
    box.innerHTML = hits.length
      ? '<div class="section-label" style="margin-top:4px"><h2>نتايج البحث</h2><span>' + hits.length + ' ذكر</span></div>' +
        '<div class="stack">' + hits.slice(0, 60).map(function (id) { return itemHTML(id, true); }).join('') + '</div>'
      : '<div class="empty"><span class="display">مفيش نتيجة</span>جرب كلمة تانية، زي «سفر» أو «هم».</div>';
  }

  /* ---------------- render & route ---------------- */
  function topDate() {
    var el = $('#topbarDate');
    if (!el) return;
    el.innerHTML = '<b>' + esc(hijriToday()) + '</b>' + esc(gregToday());
  }

  function setTab(name) {
    $$('.tabbar a').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-tab') === name); });
  }

  function render() {
    rollover();
    var hash = (location.hash || '').replace(/^#/, '') || '/prayer';
    var parts = hash.split('/').filter(Boolean);
    var head = parts[0] || 'prayer';

    if (head === 's' && parts[1]) {
      view.innerHTML = viewSection(parts[1]);
      setTab('adhkar');
    } else if (head === 'adhkar') {
      view.innerHTML = viewAdhkar();
      setTab('adhkar');
    } else if (head === 'fav') {
      view.innerHTML = viewFav();
      setTab('fav');
    } else if (head === 'today') {
      view.innerHTML = viewToday();
      setTab('today');
    } else {
      view.innerHTML = viewPrayer();
      setTab('prayer');
    }
    topDate();
    window.scrollTo(0, 0);
    bind();
  }

  /* ---------------- events ---------------- */
  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = '<span>' + esc(msg) + '</span>';
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 1600);
  }

  function bind() {
    var sheet = $('#sheet');
    var openSheet = $('#openSheet');
    if (openSheet) openSheet.addEventListener('click', function () { openSheetEl(); });
    if (sheet) {
      $('#sheetClose').addEventListener('click', function () { sheet.hidden = true; });
      sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.hidden = true; });
      $$('#cityGrid .city-btn').forEach(function (b) {
        b.addEventListener('click', function () {
          S.lat = parseFloat(b.dataset.lat);
          S.lon = parseFloat(b.dataset.lon);
          S.city = b.dataset.name;
          save(); sheet.hidden = true; render(); toast('تم تغيير الموقع إلى ' + S.city);
        });
      });
      $('#geoBtn').addEventListener('click', useGeo);
    }

    var nb = $('#notifBtn');
    if (nb) nb.addEventListener('click', function () { if (S.notif) disableNotifications(); else enableNotifications(); });

    var q = $('#q');
    if (q) {
      q.addEventListener('input', function () { runSearch(q.value); });
      q.addEventListener('search', function () { runSearch(q.value); });
    }

    $$('[data-ward]').forEach(function (row) {
      row.addEventListener('click', function () {
        var id = row.dataset.ward;
        var w = WARD.filter(function (x) { return x.id === id; })[0];
        var v = (S.day.ward[id] || 0) + 1;
        if (v > w.target) v = w.target;
        S.day.ward[id] = v; save();
        row.querySelector('.w-count').textContent = v + '/' + w.target;
        row.querySelector('.w-bar i').style.width = Math.min(100, Math.round((v / w.target) * 100)) + '%';
        if (navigator.vibrate) navigator.vibrate(8);
        if (v === w.target) toast('تم الورد');
      });
    });
  }

  function openSheetEl() {
    var sheet = $('#sheet');
    var grid = $('#cityGrid');
    grid.innerHTML = CITIES.map(function (c) {
      var on = Math.abs(c.lat - S.lat) < 0.01 && Math.abs(c.lon - S.lon) < 0.01;
      return '<button type="button" class="city-btn' + (on ? ' on' : '') + '" data-name="' + c.name + '" data-lat="' + c.lat + '" data-lon="' + c.lon + '">' + c.name + '</button>';
    }).join('');
    grid.querySelectorAll('.city-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        S.lat = parseFloat(b.dataset.lat); S.lon = parseFloat(b.dataset.lon); S.city = b.dataset.name;
        save(); sheet.hidden = true; render(); toast('تم تغيير الموقع إلى ' + S.city);
      });
    });
    sheet.hidden = false;
  }

  function useGeo() {
    if (!navigator.geolocation) { toast('المتصفح مش بيدعم تحديد الموقع'); return; }
    var btn = $('#geoBtn');
    btn.disabled = true;
    btn.textContent = 'بحدد موقعك…';
    navigator.geolocation.getCurrentPosition(function (pos) {
      S.lat = pos.coords.latitude; S.lon = pos.coords.longitude; S.city = 'موقعي الحالي';
      save(); $('#sheet').hidden = true; render(); toast('تم تحديد موقعك');
    }, function () {
      btn.disabled = false;
      btn.innerHTML = '<svg><use href="#i-pin"/></svg> استخدم موقعي الحالي';
      toast('مقدرتش أجيب موقعك، اختار مدينة من اللستة');
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 600000 });
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var card = btn.closest('.dhikr');
    if (!card) return;
    var id = card.dataset.id;
    var act = btn.dataset.act;

    if (act === 'count') {
      var it = ITEMS[id]; if (!it) return;
      var cur = doneOf(id);
      var next;
      if (cur >= it.item.count) { S.day.counts[id] = 0; save(); next = 0; }
      else { next = bump(id, 1); }
      renderCount(card, id);
      updateProgress();
      if (navigator.vibrate) navigator.vibrate(next === it.item.count ? 18 : 8);
      if (next === it.item.count && it.item.count > 1) toast('تم الذكر');
    } else if (act === 'fav') {
      var i = S.favs.indexOf(id);
      if (i > -1) S.favs.splice(i, 1); else S.favs.push(id);
      save();
      btn.classList.toggle('on', i === -1);
      toast(i === -1 ? 'اتضاف للمفضلة' : 'اتشال من المفضلة');
    }
  });

  function updateProgress() {
    var sec = currentSection();
    if (!sec) return;
    var d = sectionDone(sec);
    var pct = Math.round((d / sec.items.length) * 100);
    var bar = $('.progress i'), line = $('.progress-line');
    if (bar) bar.style.width = pct + '%';
    if (line) line.innerHTML = '<span>' + d + ' من ' + sec.items.length + ' خلصت</span><span>' + pct + '%</span>';
  }

  function currentSection() {
    var parts = (location.hash || '').replace(/^#/, '').split('/').filter(Boolean);
    return parts[0] === 's' ? SECTION[parts[1]] : null;
  }

  function renderCount(card, id) {
    var it = ITEMS[id].item;
    var left = Math.max(0, it.count - doneOf(id));
    var btn = card.querySelector('.count-btn');
    if (left === 0) {
      card.classList.add('done');
      btn.innerHTML = '<svg class="chk"><use href="#i-check"/></svg>';
    } else {
      card.classList.remove('done');
      btn.innerHTML = '<span class="num">' + left + '</span>' + (it.count > 1 ? '<small>من ' + it.count + '</small>' : '');
    }
  }


  /* ---------------- push notifications (ntfy web push) ---------------- */
  function b64ToU8(s) {
    var pad = '='.repeat((4 - (s.length % 4)) % 4);
    var b = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var u = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  }

  function pushSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  function registerPush() {
    if (!pushSupported()) return Promise.reject(new Error('unsupported'));
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (sub) {
        if (sub) return sub;
        return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(NOTIF.key) });
      });
    }).then(function (sub) {
      var j = sub.toJSON();
      return fetch(NOTIF.server + '/v1/webpush', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint, auth: j.keys.auth, p256dh: j.keys.p256dh, topics: [NOTIF.topic] })
      }).then(function (r) {
        if (!r.ok) throw new Error('subscribe ' + r.status);
        return sub;
      });
    });
  }

  function unregisterPush() {
    if (!pushSupported()) return Promise.resolve();
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (!sub) return null;
      var j = sub.toJSON();
      return fetch(NOTIF.server + '/v1/webpush', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint, auth: j.keys.auth })
      }).catch(function () {}).then(function () { return sub.unsubscribe(); });
    });
  }

  function setNotifBtn(label) {
    var b = $('#notifBtn');
    if (b) b.textContent = label;
  }

  function enableNotifications() {
    if (!pushSupported()) { toast('المتصفح ده مش بيدعم التنبيهات'); return; }
    setNotifBtn('بشغّل…');
    var perm = (Notification.permission === 'granted')
      ? Promise.resolve('granted') : Notification.requestPermission();
    perm.then(function (p) {
      if (p !== 'granted') { setNotifBtn('شغّل'); toast('لازم تسمح بالتنبيهات من المتصفح'); throw new Error('denied'); }
      return registerPush();
    }).then(function () {
      S.notif = 1; save(); setNotifBtn('وقّف');
      toast('التنبيهات شغالة');
    }).catch(function (e) {
      if (e && e.message === 'denied') return;
      setNotifBtn('شغّل');
      toast('مقدرتش أشغّل التنبيهات، جرب تاني');
    });
  }

  function disableNotifications() {
    setNotifBtn('بوقف…');
    unregisterPush().then(function () {
      S.notif = 0; save(); setNotifBtn('شغّل');
      toast('التنبيهات وقفت');
    }).catch(function () {
      S.notif = 0; save(); setNotifBtn('شغّل');
    });
  }

  function syncNotifications() {
    if (!S.notif) return;
    if (!pushSupported() || Notification.permission !== 'granted') return;
    registerPush().catch(function () {});
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'push-test') {
        console.log('PUSH_RECEIVED', e.data.body);
        toast('وصل تنبيه: ' + e.data.body);
      }
    });
  }

  /* ---------------- countdown tick ---------------- */
  setInterval(function () {
    var cd = $('#cd');
    if (!cd) return;
    var target = parseInt(cd.dataset.target, 10);
    if (!target) return;
    if (target - Date.now() <= 0) { render(); return; }
    cd.textContent = countdownText(target);
  }, 1000);

  setInterval(function () {
    if (rollover()) render();
  }, 60000);

  /* ---------------- install hint ---------------- */
  var deferredPrompt = null;
  function showHint() {
    var el = $('#install');
    if (!el) return;
    if (window.matchMedia('(display-mode: standalone)').matches) return;
    if (S.hint) return;
    el.hidden = false;
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferredPrompt = e; showHint();
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest('#installClose')) {
      S.hint = 1; save(); $('#install').hidden = true;
    }
  });
  setTimeout(showHint, 3500);

  /* ---------------- make room for a host's bottom banner ---------------- */
  function hostSpace() {
    var h = 0;
    var els = document.querySelectorAll('body *');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.closest('.app') || el.closest('.sheet') || el.closest('.toast')) continue;
      var st = getComputedStyle(el);
      if (st.position !== 'fixed' && st.position !== 'sticky') continue;
      var r = el.getBoundingClientRect();
      if (r.height > 18 && r.height < 130 && r.width > 60 && r.width < innerWidth && (innerHeight - r.bottom) < 40) {
        h = Math.max(h, r.height + (innerHeight - r.bottom));
      }
    }
    if (h > 0) document.documentElement.style.setProperty('--host-space', Math.round(h + 6) + 'px');
  }

  /* ---------------- boot ---------------- */
  window.addEventListener('hashchange', render);
  render();
  syncNotifications();
  hostSpace();
  setTimeout(hostSpace, 1200);
  setTimeout(hostSpace, 3000);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
