// Prezentare ISU Cluj: harta raioanelor (SVG, fara dependinte) + bare laterale + card statistici.
(function () {
  'use strict';
  const R = window.RAIOANE, S = window.STAT;
  const SU = S.subunitati, UNITS = Object.keys(SU);
  const ORDER = S.detasamente.flatMap(d => d.subunitati);
  const DT = Object.fromEntries(S.detasamente.map(d => [d.key, d]));
  const TYPES = Object.fromEntries(S.tipuri.map(t => [t.key, t]));
  const NS = 'http://www.w3.org/2000/svg';
  const fmt = new Intl.NumberFormat('ro-RO');
  const fmt1 = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

  const st = { year: 2, type: 'interventii', mode: 'abs', focus: null };  // focus: {kind:'u'|'d', key}

  // ---------- date ----------
  function val(key, type, yi) {
    const d = SU[key].date, t = TYPES[type];
    const keys = t.sum || [type];
    let s = 0;
    for (const k of keys) { const v = d[k][yi]; if (v == null) return null; s += v; }
    return s;
  }
  function sumOf(keys, type, yi) {
    let s = 0, any = false;
    for (const k of keys) { const v = val(k, type, yi); if (v != null) { s += v; any = true; } }
    return any ? s : null;
  }
  const popOf = keys => keys.reduce((a, k) => a + SU[k].pop, 0);
  const metric = (key, type, yi) => {
    const v = val(key, type, yi);
    if (v == null) return null;
    return st.mode === 'pop' ? v / SU[key].pop * 1000 : v;
  };
  const showNum = v => v == null ? '–' : (st.mode === 'pop' ? fmt1.format(v) : fmt.format(Math.round(v)));
  function delta(cur, prev) {
    if (cur == null || prev == null || prev === 0) return '';
    const p = (cur - prev) / prev * 100;
    const cls = p > 0.05 ? 'up' : p < -0.05 ? 'down' : '';
    const arrow = p > 0.05 ? '▲' : p < -0.05 ? '▼' : '=';
    return `<span class="d ${cls}">${arrow} ${fmt1.format(Math.abs(p))}%</span>`;
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const BUB_R = 30;  // raza (px) a cercului pentru valoarea maxima
  // ---------- culori ----------
  const STOPS = ['#25305a', '#5b3a82', '#a8437a', '#e45d4f', '#ffa94d'];
  function hex(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }
  function color(t) {
    if (t == null || isNaN(t)) return '#2a323d';
    t = Math.max(0, Math.min(1, t)) * (STOPS.length - 1);
    const i = Math.min(Math.floor(t), STOPS.length - 2), f = t - i;
    const a = hex(STOPS[i]), b = hex(STOPS[i + 1]);
    return 'rgb(' + a.map((x, j) => Math.round(x + (b[j] - x) * f)).join(',') + ')';
  }
  function scale() {
    const vs = UNITS.map(k => metric(k, st.type, st.year)).filter(v => v != null);
    const max = Math.max(...vs), min = Math.min(...vs);
    return { min, max, t: v => v == null ? null : (max === min ? 1 : 0.08 + 0.92 * (v - min) / (max - min)) };
  }

  // ---------- proiectie + harta ----------
  const LAT0 = 46.8, LON0 = 23.6, KX = Math.cos(LAT0 * Math.PI / 180) * 1000, KY = 1000;
  const P = ([lon, lat]) => [(lon - LON0) * KX, -(lat - LAT0) * KY];
  function pathOf(g) {
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null;
    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : null;
    let d = '';
    const ring = (r, close) => {
      r.forEach((c, i) => { const [x, y] = P(c); d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); });
      if (close) d += 'Z';
    };
    if (polys) polys.forEach(p => p.forEach(r => ring(r, true)));
    if (lines) lines.forEach(r => ring(r, false));
    return d;
  }
  function bboxOf(g) {
    let b = [Infinity, Infinity, -Infinity, -Infinity];
    const walk = c => {
      if (typeof c[0] === 'number') {
        const [x, y] = P(c);
        b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
      } else c.forEach(walk);
    };
    walk(g.coordinates);
    return b;
  }
  const union = bs => bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

  const svg = document.getElementById('map');
  const wrap = document.getElementById('mapwrap');
  const labelsEl = document.getElementById('labels');
  const tip = document.getElementById('tip');
  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };

  const defs = el('defs', {}, svg);
  const gRaion = el('g', {}, svg);
  const gExtra = el('g', {}, svg);
  el('path', { d: pathOf(R.communeLines), class: 'clines' }, svg);
  el('path', { d: pathOf(R.county), class: 'county' }, svg);

  const raionEls = {}, extraEls = [], bbox = {};
  for (const k of UNITS) {
    const p = el('path', { d: pathOf(R.raioane[k].g), class: 'raion' }, gRaion);
    p.addEventListener('click', e => { e.stopPropagation(); toggleFocus({ kind: 'u', key: k }); });
    p.addEventListener('mousemove', e => showTip(e, k));
    p.addEventListener('mouseleave', () => { tip.hidden = true; });
    raionEls[k] = p;
    bbox[k] = bboxOf(R.raioane[k].g);
  }
  R.extra.forEach((x, i) => {
    const pat = el('pattern', { id: 'h' + i, width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    const line = el('rect', { width: 3, height: 7 }, pat);
    const p = el('path', { d: pathOf(x.g), class: 'extra', fill: `url(#h${i})` }, gExtra);
    p.addEventListener('click', e => { e.stopPropagation(); toggleFocus({ kind: 'u', key: x.r }); });
    p.addEventListener('mousemove', e => showTip(e, x.r, x.n));
    p.addEventListener('mouseleave', () => { tip.hidden = true; });
    extraEls.push({ p, line, r: x.r });
  });
  const countyBox = bboxOf(R.county);
  svg.addEventListener('click', () => { if (st.focus) setFocus(null); });

  // etichete HTML (dimensiune constanta pe ecran)
  const labels = [];
  const leaders = document.createElementNS(NS, 'svg');
  leaders.setAttribute('class', 'leaders');
  labelsEl.appendChild(leaders);
  for (const k of UNITS) {
    const lab = document.createElement('div');
    lab.className = 'lbl';
    labelsEl.appendChild(lab);
    labels.push({ el: lab, xy: P(R.raioane[k].label), unit: k, kind: 'r' });
    const bub = document.createElement('div');
    bub.className = 'bub';
    bub.style.setProperty('--c', SU[k].culoare);
    labelsEl.appendChild(bub);
    labels.push({ el: bub, xy: P(SU[k].pos), unit: k, kind: 'b' });
    const s = document.createElement('div');
    s.className = 'st' + (SU[k].tip === 'Gardă' ? '' : ' pl');
    s.title = SU[k].nume;
    labelsEl.appendChild(s);
    labels.push({ el: s, xy: P(SU[k].pos), unit: k, kind: 's' });
  }
  for (const c of R.communes) {
    const lab = document.createElement('div');
    lab.className = 'lbl comm hide';
    lab.textContent = c.n;
    labelsEl.appendChild(lab);
    labels.push({ el: lab, xy: P(c.c), units: c.r, kind: 'c', pop: c.pop || 0 });
  }
  R.extra.forEach(x => {
    const lab = document.createElement('div');
    lab.className = 'lbl comm x hide';
    lab.textContent = x.n + (x.r === 'turda' ? ' (AB)' : ' (SJ)');
    labelsEl.appendChild(lab);
    const b = bboxOf(x.g);
    labels.push({ el: lab, xy: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], units: [x.r], kind: 'c' });
  });

  // ---------- viewBox animat ----------
  let vb = null, anim = null;
  function size() { return [wrap.clientWidth, wrap.clientHeight]; }
  // harta nu se redimensioneaza dupa card: cardul de detalii se suprapune (translucid);
  // se rezerva doar loc pentru banda de jos. Cardul sta in dreapta (ecran lat) sau jos (4:3 / 5:4).
  function cardSpace() {
    const [W, H] = size();
    wrap.classList.toggle('dock', W / H < 1.2);
    return { r: 0, b: 78 };
  }
  // cardul mare cu statistici: doar la cerere („Detalii ›” / S); implicit banda compacta de jos
  const cardOpen = { judet: false, focus: false };
  const applyCard = () => {
    wrap.classList.toggle('nocard', !cardOpen[st.focus ? 'focus' : 'judet']);
    wrap.classList.toggle('pe-judet', !st.focus);
  };
  const setCard = open => {
    cardOpen[st.focus ? 'focus' : 'judet'] = open;
    applyCard();
    if (vb) goTo(targetVB());  // harta aluneca (fara sa se micsoreze) ca sa nu stea sub card
  };
  document.getElementById('cardbtn').addEventListener('click', () => setCard(true));
  document.getElementById('strip').addEventListener('click', e => { if (e.target.closest('#stripmore')) setCard(true); });
  document.getElementById('card').addEventListener('click', e => {
    if (e.target.closest('.cardx')) setCard(false);
  });
  function fitBox(b, pad) {
    const [W, H] = size();
    const cs = cardSpace();
    const docked = false;
    const pl = pad + 10, pr = pad + cs.r, pt = pad + 16 + (docked ? 60 : 0), pb = pad + 24 + cs.b;
    const bw = Math.max(b[2] - b[0], 1), bh = Math.max(b[3] - b[1], 1);
    const s = Math.min((W - pl - pr) / bw, (H - pt - pb) / bh);
    let x = b[0] - (pl + ((W - pl - pr) - bw * s) / 2) / s;
    let y = b[1] - (pt + ((H - pt - pb) - bh * s) / 2) / s;
    // card deschis: aceeasi scara, harta mutata spre stanga (sau in sus, cand cardul e jos)
    const card = document.getElementById('card');
    if (!wrap.classList.contains('nocard') && getComputedStyle(card).position === 'absolute') {
      if (wrap.classList.contains('dock')) {
        const slack = ((H - pt - pb) - bh * s) / 2 + pt - 8;
        y += Math.max(0, Math.min((card.offsetHeight + 24 - pb) / 2, slack)) / s;
      } else {
        const slack = ((W - pl - pr) - bw * s) / 2 + pl - 8;
        x += Math.max(0, Math.min((card.offsetWidth + 28 - pr) / 2, slack)) / s;
      }
    }
    return [x, y, W / s, H / s];
  }
  function applyVB(v) {
    vb = v;
    svg.setAttribute('viewBox', v.map(n => n.toFixed(2)).join(' '));
    const [W] = size(), s = W / v[2];
    const rl = [], cl = [], circles = [];
    for (const l of labels) {
      const x = (l.xy[0] - v[0]) * s, y = (l.xy[1] - v[1]) * s;
      if (l.kind === 'c') {
        if (!l.el.classList.contains('hide')) cl.push({ l, x, y });
        else l.el.style.visibility = 'hidden';
        continue;
      }
      if (l.kind === 'b' && !l.el.classList.contains('dimst')) circles.push({ x, y, r: (parseFloat(l.el.style.width) || 0) / 2 + 3 });
      if (l.kind === 's') circles.push({ x, y, r: 10 });
      if (l.kind === 'r' && !l.el.classList.contains('hide')) {
        rl.push({ l, ax: x, ay: y, x, y, w: l.w || 90, h: l.h || 36 });
      } else {
        // statiile sunt obstacole fixe pentru etichete
        if (l.kind === 's' && !l.el.classList.contains('dimst')) rl.push({ fixed: true, x, y, w: 6, h: 6 });
        l.el.style.left = x + 'px';
        l.el.style.top = y + 'px';
      }
    }
    relax(rl);
    let lines = '';
    for (const r of rl) {
      if (r.fixed) continue;
      r.l.el.style.left = r.x + 'px';
      r.l.el.style.top = r.y + 'px';
      if (Math.hypot(r.x - r.ax, r.y - r.ay) > 16) {
        // linie de legatura pana la marginea etichetei
        const dx = r.x - r.ax, dy = r.y - r.ay;
        const k = Math.min(Math.abs((r.w / 2) / (dx || 1e-9)), Math.abs((r.h / 2) / (dy || 1e-9)), 1);
        lines += `<line x1="${r.ax}" y1="${r.ay}" x2="${r.x - dx * k}" y2="${r.y - dy * k}"/>`;
      }
    }
    leaders.innerHTML = lines;
    placeCommunes(cl, circles, rl.filter(r => !r.fixed));
  }

  // numele comunelor: coboara sub cercul statiei; ascunse daca tot se suprapun cu alte etichete
  function placeCommunes(cl, circles, big) {
    const placed = big.map(r => ({ x: r.x, y: r.y, w: r.w + 8, h: r.h + 4 }));
    cl.sort((a, b) => (b.l.pop || 0) - (a.l.pop || 0));  // comunele mari au prioritate
    const hit = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
    for (const c of cl) {
      const l = c.l;
      if (!l.cw) { l.cw = l.el.offsetWidth; l.ch = l.el.offsetHeight; }
      const r = { x: c.x, y: c.y, w: l.cw + 6, h: l.ch + 2 };
      for (const o of circles) {
        if (Math.abs(r.x - o.x) < r.w / 2 + o.r && Math.abs(r.y - o.y) < r.h / 2 + o.r) r.y = o.y + o.r + r.h / 2;
      }
      const ok = !placed.some(p => hit(p, r));
      l.el.style.left = r.x + 'px';
      l.el.style.top = r.y + 'px';
      l.el.style.visibility = ok ? '' : 'hidden';
      if (ok) placed.push(r);
    }
  }

  // etichete care se suprapun: impinse in afara, cu linie de legatura
  function relax(rl) {
    const M = 12;
    for (let it = 0; it < 60; it++) {
      let moved = false;
      for (let i = 0; i < rl.length; i++) {
        for (let j = i + 1; j < rl.length; j++) {
          const a = rl[i], b = rl[j];
          const ox = (a.w + b.w) / 2 + M - Math.abs(a.x - b.x);
          const oy = (a.h + b.h) / 2 + M - Math.abs(a.y - b.y);
          if (ox <= 0 || oy <= 0 || (a.fixed && b.fixed)) continue;
          moved = true;
          const fa = a.fixed ? 0 : b.fixed ? 1 : 0.5, fb = 1 - fa;
          if (oy < ox) {
            const s = (a.y < b.y || (a.y === b.y && i < j)) ? -1 : 1;
            a.y += s * oy * fa; b.y -= s * oy * fb;
          } else {
            const s = (a.x < b.x || (a.x === b.x && i < j)) ? -1 : 1;
            a.x += s * ox * fa; b.x -= s * ox * fb;
          }
        }
      }
      if (!moved) break;
    }
  }
  function goTo(target, instant) {
    if (anim) cancelAnimationFrame(anim);
    if (!vb || instant) { applyVB(target); return; }
    const from = vb.slice(), t0 = performance.now(), dur = 750;
    const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const step = now => {
      const t = Math.min(1, (now - t0) / dur), e = ease(t);
      applyVB(from.map((a, i) => a + (target[i] - a) * e));
      if (t < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  function focusUnits() {
    if (!st.focus) return null;
    return st.focus.kind === 'u' ? [st.focus.key] : DT[st.focus.key].subunitati;
  }
  function targetVB() {
    const us = focusUnits();
    if (!us) return fitBox(countyBox, 8);
    const ex = R.extra.filter(x => us.includes(x.r)).map(x => bboxOf(x.g));
    return fitBox(union(us.map(k => bbox[k]).concat(ex)), 90);
  }

  // ---------- randare ----------
  function render(instantView) {
    const sc = scale(), us = focusUnits();
    for (const k of UNITS) {
      const v = metric(k, st.type, st.year);
      raionEls[k].setAttribute('fill', SU[k].culoare);
      raionEls[k].classList.toggle('dim', !!us && !us.includes(k));
      raionEls[k].classList.toggle('sel', !!us && us.includes(k));
    }
    for (const x of extraEls) {
      const c = SU[x.r].culoare;
      x.line.setAttribute('fill', c);
      x.p.setAttribute('stroke', c);
      x.p.classList.toggle('dim', !!us && !us.includes(x.r));
    }
    for (const l of labels) {
      if (l.kind === 'r') {
        const k = l.unit, v = metric(k, st.type, st.year), pv = st.year ? metric(k, st.type, st.year - 1) : null;
        const inF = us && us.includes(k);
        l.el.className = 'lbl' + (us && !inF ? ' hide' : '') + (inF && us.length === 1 ? ' big' : '');
        // in vederea pe judet doar numele + valoarea (variatia e in barele laterale)
        l.el.innerHTML = `<div class="n">${esc(SU[k].scurt)}</div><div class="v">${showNum(v)}${inF ? delta(v, pv) : ''}</div>`;
        l.w = l.el.offsetWidth;
        l.h = l.el.offsetHeight;
      } else if (l.kind === 's') {
        l.el.classList.toggle('dimst', !!us && !us.includes(l.unit));
      } else if (l.kind === 'b') {
        // aria cercului proportionala cu valoarea tipului ales
        const v = metric(l.unit, st.type, st.year);
        const d = v == null ? 0 : 2 * BUB_R * Math.sqrt(v / sc.max);
        l.el.style.width = l.el.style.height = d.toFixed(1) + 'px';
        l.el.classList.toggle('dimst', !!us && !us.includes(l.unit));
      } else {
        l.el.classList.toggle('hide', !us || !l.units.some(u => us.includes(u)));
      }
    }
    renderLegend(sc);
    renderUnits(sc);
    renderTypes();
    renderCard();
    renderStrip();
    renderStep();
    applyCard();
    document.getElementById('home').disabled = !st.focus;
    goTo(targetVB(), instantView);
  }

  function renderStrip() {
    const yi = st.year, t = TYPES[st.type], Y = S.ani[yi];
    const J = S.judet.timpRaspuns;
    const item = (l, b, extra = '', cls = '') => `<div class="si ${cls}"><span>${l}</span><b>${b}</b>${extra}</div>`;
    let h = '';
    if (!st.focus) {
      const v = sumOf(UNITS, st.type, yi), pv = yi ? sumOf(UNITS, st.type, yi - 1) : null;
      h += item(esc(t.nume) + ' · ' + Y, fmt.format(v), delta(v, pv));
      if (st.type !== 'pompieri') h += item('Pompieri', fmt.format(sumOf(UNITS, 'pompieri', yi)));
      if (st.type !== 'smurd') h += item('SMURD', fmt.format(sumOf(UNITS, 'smurd', yi)));
      h += item('Persoane asistate SMURD', fmt.format(S.judet.persoaneSmurd[yi]), '', 'opt');
      h += item('Timp mediu de răspuns 2025', `${J.pompieri.media} <small>pompieri</small> · ${J.smurd.media} <small>SMURD</small>`);
    } else {
      // subunitate sau detasament: aceleasi cifre-cheie, pe scurt
      const keys = focusUnits(), isU = st.focus.kind === 'u';
      const u = isU ? SU[st.focus.key] : null, d = isU ? DT[u.dt] : DT[st.focus.key];
      const v = sumOf(keys, st.type, yi), pv = yi ? sumOf(keys, st.type, yi - 1) : null;
      const pop = popOf(keys), interv = sumOf(keys, 'interventii', yi);
      h += `<div class="si who"><span>${esc(isU ? d.scurt : 'Detașament')}</span><b><i class="dsw" style="background:${isU ? u.culoare : d.culoare}"></i>${esc(isU ? u.lista : d.nume)}</b></div>`;
      h += item(esc(t.nume) + ' · ' + Y, v == null ? '–' : fmt.format(v), delta(v, pv));
      h += item('Din județ', v == null ? '–' : fmt1.format(v / sumOf(UNITS, st.type, yi) * 100) + '%', '', 'opt');
      h += item('Populație', fmt.format(pop), '', 'opt');
      h += item('Intervenții / 1.000 loc.', interv == null ? '–' : fmt1.format(interv / pop * 1000));
      h += item(`Răspuns ${esc(d.scurt)}`, `${d.timpi.pompieri.urban}–${d.timpi.pompieri.rural} <small>pompieri</small> · ${d.timpi.smurd.urban}–${d.timpi.smurd.rural} <small>SMURD</small>`, '', 'opt2');
    }
    h += `<button class="si more" id="stripmore" title="Toate statisticile (S)">Detalii ›</button>`;
    document.getElementById('strip').innerHTML = h;
  }

  function renderLegend(sc) {
    const t = TYPES[st.type];
    document.getElementById('legend').innerHTML =
      `<div class="lt">${esc(t.nume)} · ${S.ani[st.year]}${st.mode === 'pop' ? ' · la 1.000 locuitori' : ''}</div>
       <div class="bscale">${[1, 0.25].map(f => `<span><i style="width:${2 * BUB_R * Math.sqrt(f)}px;height:${2 * BUB_R * Math.sqrt(f)}px"></i>${showNum(sc.max * f)}</span>`).join('')}</div>
       <div class="dts">${S.detasamente.map(d => `<div><span class="sw">${d.subunitati.map(k =>
         `<i style="background:${SU[k].culoare}"></i>`).join('')}</span>${esc(d.scurt)}</div>`).join('')}</div>
       <div class="keys"><span><i></i>Gardă</span><span><i class="pl"></i>Punct de lucru</span></div>`;
  }

  function renderUnits(sc) {
    const nav = document.getElementById('units');
    const f = st.focus;
    nav.innerHTML = S.detasamente.map(d => {
      const dv = sumOf(d.subunitati, st.type, st.year);
      const dvShow = st.mode === 'pop' ? (dv == null ? null : dv / popOf(d.subunitati) * 1000) : dv;
      // detasamentul = link spre toate raioanele lui; garda / punctul de lucru = doar raionul propriu
      return `<div class="dt">
        <button class="dt-head${f && f.kind === 'd' && f.key === d.key ? ' on' : ''}" data-dt="${d.key}"
          title="Arată toate raioanele detașamentului">
          <span class="dn"><i class="dsw" style="background:${d.culoare}"></i>${esc(d.nume)}</span><span class="dv">${showNum(dvShow)}</span></button>
        <div class="dt-units">
        ${d.subunitati.map(k => {
          const v = metric(k, st.type, st.year);
          return `<button class="unit${f && f.kind === 'u' && f.key === k ? ' on' : ''}" data-u="${k}">
            <span class="dot${SU[k].tip === 'Gardă' ? '' : ' pl'}" style="background:${SU[k].culoare}"></span>
            <span class="nm">${esc(SU[k].lista || SU[k].scurt)}</span>
            <span class="val">${showNum(v)}</span></button>`;
        }).join('')}
        </div>
      </div>`;
    }).join('');
  }

  function renderTypes() {
    // in focus: valorile subunitatii / detasamentului selectat; altfel totalul judetului
    const keys = focusUnits() || UNITS;
    const f = st.focus;
    const who = !f ? 'Județul Cluj' : f.kind === 'u' ? SU[f.key].lista : DT[f.key].nume;
    const col = !f ? '' : f.kind === 'u' ? SU[f.key].culoare : DT[f.key].culoare;
    document.getElementById('types-who').innerHTML =
      (col ? `<i class="dsw" style="background:${col}"></i>` : '') + esc(who) + ' · ' + S.ani[st.year];
    const nav = document.getElementById('types');
    nav.innerHTML = S.tipuri.map(t => {
      const v = sumOf(keys, t.key, st.year), pv = st.year ? sumOf(keys, t.key, st.year - 1) : null;
      return `<button class="type${st.type === t.key ? ' on' : ''}" data-t="${t.key}">
        <div class="t1"><span>${esc(t.nume)}</span><b>${v == null ? '–' : fmt.format(v)}</b></div>
        <div class="t2"><span>${esc(t.sub)}</span>${delta(v, pv)}</div></button>`;
    }).join('');
  }

  function barsHTML(rows, max, opts = {}) {
    return `<div class="bars">${rows.map(r => `
      <div class="row${r.cur ? ' cur' : ''}${r.mut ? ' mut' : ''}${r.click ? ' click' : ''}" ${r.click || ''}>
        <span class="lab">${esc(r.lab)}${r.small ? `<small>${esc(r.small)}</small>` : ''}</span>
        <span class="num">${r.numHTML || showNum(r.v)}</span>
        <div class="track"><div class="fill" style="${r.color ? 'background:' + r.color + ';' : ''}width:${max ? Math.max(0.5, (r.v || 0) / max * 100) : 0}%"></div></div>
        ${r.note ? `<div class="note">${esc(r.note)}</div>` : ''}
      </div>`).join('')}</div>`;
  }

  function trendHTML(series) {
    const max = Math.max(...series.filter(v => v != null), 1);
    return `<div class="trend">${series.map((v, i) => `
      <div class="col${i === st.year ? ' cur' : ''}">
        <span class="cv">${v == null ? '–' : showNum(v)}</span>
        <div class="colbar" style="height:${v == null ? 0 : Math.max(2, v / max * 62)}px"></div>
        <span class="cy">${S.ani[i]}</span></div>`).join('')}</div>`;
  }

  // etichete scurte in tabelul pe ani (sa nu treaca pe doua randuri)
  const SHORT = { sprijin: 'Sprijin', deplasari: 'Fără intervenție', actiuni: 'Total acțiuni' };
  function yearsTable(keys) {
    const base = ['pompieri', 'smurd', 'sprijin', 'recunoasteri', 'exercitii', 'deplasari', 'actiuni'];
    return `<table class="yrs"><tr><th></th>${S.ani.map(a => `<th>${a}</th>`).join('')}<th>Δ</th></tr>
      ${base.map(t => {
        const ser = S.ani.map((_, i) => sumOf(keys, t, i));
        const cur = t === st.type || (st.type === 'interventii' && (t === 'pompieri' || t === 'smurd'));
        return `<tr class="${cur ? 'cur' : ''}"><td>${esc(SHORT[t] || TYPES[t].nume)}</td>
          ${ser.map(v => `<td>${v == null ? '–' : fmt.format(v)}</td>`).join('')}
          <td>${delta(ser[2], ser[1]) || '–'}</td></tr>`;
      }).join('')}</table>`;
  }

  function timesHTML(dts) {
    const J = S.judet.timpRaspuns;
    const rows = [['Pompieri', 'pompieri'], ['SMURD', 'smurd']];
    if (!dts) {
      return `<div class="times"><span class="h"></span><span class="h">urban</span><span class="h">rural</span>
        ${rows.map(([n, k]) => `<span>${n} <small>medie ${J[k].media}</small></span><b>${J[k].urban}</b><b>${J[k].rural}</b>`).join('')}</div>`;
    }
    const d = DT[dts];
    return `<div class="times"><span class="h">${esc(d.scurt)}</span><span class="h">urban</span><span class="h">rural</span>
      ${rows.map(([n, k]) => `<span>${n}</span><b>${d.timpi[k].urban} <small>jud. ${J[k].urban}</small></b>
        <b>${d.timpi[k].rural} <small>jud. ${J[k].rural}</small></b>`).join('')}</div>`;
  }

  function renderCard() {
    const card = document.getElementById('card');
    const t = TYPES[st.type], yi = st.year, Y = S.ani[yi];
    const f = st.focus;
    let h = '';
    if (!f) {
      const tot = sumOf(UNITS, st.type, yi), prev = yi ? sumOf(UNITS, st.type, yi - 1) : null;
      const per = tot / popOf(UNITS) * 1000;
      h += `<div class="eyebrow">Județul Cluj · ${Y}</div><h3>${esc(t.nume)}</h3>
        <p class="subt">12 subunități în 5 detașamente · ${fmt.format(popOf(UNITS))} locuitori</p>
        <div class="hero"><b>${fmt.format(tot)}</b>${delta(tot, prev)}</div>
        <div class="hero-l">${esc(t.sub || t.nume)} · ${fmt1.format(per)} la 1.000 locuitori${yi ? ' · față de ' + S.ani[yi - 1] : ''}</div>`;
      if (st.type === 'interventii' || st.type === 'actiuni') {
        const p = sumOf(UNITS, 'pompieri', yi), s = sumOf(UNITS, 'smurd', yi);
        h += `<div class="kpis">
          <div class="kpi"><span>Pompieri</span><b>${fmt.format(p)}</b></div>
          <div class="kpi"><span>SMURD</span><b>${fmt.format(s)}</b></div>
          <div class="kpi"><span>Persoane asistate SMURD</span><b>${fmt.format(S.judet.persoaneSmurd[yi])}</b></div>
          <div class="kpi"><span>Salvate de pompieri</span><b>${fmt.format(S.judet.salvate[yi])}</b></div></div>`;
      }
      const cats = S.judet.categorii[st.type] || (st.type === 'interventii' ? null : null);
      if (cats) {
        const rows = cats.map(c => ({ lab: c.n, v: c.v[yi], note: c.d, numHTML: fmt.format(c.v[yi]) }));
        h += `<div class="sec"><h4>Pe categorii · județ</h4>${barsHTML(rows, Math.max(...rows.map(r => r.v)))}</div>`;
      }
      const rank = UNITS.map(k => ({ k, v: metric(k, st.type, yi) })).filter(r => r.v != null).sort((a, b) => b.v - a.v);
      h += `<div class="sec"><h4>Pe subunități${st.mode === 'pop' ? ' · la 1.000 loc.' : ''}</h4>${barsHTML(rank.map(r => ({
        lab: SU[r.k].lista, small: DT[SU[r.k].dt].scurt, v: r.v, click: `data-u="${r.k}"`, color: SU[r.k].culoare,
      })), rank[0].v)}</div>`;
      if ((st.type === 'interventii' || st.type === 'pompieri' || st.type === 'smurd') && yi === 2) {
        const m = S.judet.lunar, mx = Math.max(...m);
        h += `<div class="sec"><h4>Intervenții pe luni · ${Y}</h4>
          <div class="months">${m.map(v => `<div style="height:${v / mx * 100}%" title="${fmt.format(v)}"></div>`).join('')}</div>
          <div class="months-l"><span>ian</span><span>apr</span><span>iul</span><span>oct</span><span>dec</span></div></div>`;
      }
      h += `<div class="sec"><h4>Timp mediu de răspuns · 2025</h4>${timesHTML(null)}</div>`;
    } else {
      const keys = focusUnits();
      const isU = f.kind === 'u', u = isU ? SU[f.key] : null, d = isU ? DT[u.dt] : DT[f.key];
      const tot = sumOf(keys, st.type, yi), prev = yi ? sumOf(keys, st.type, yi - 1) : null;
      const pop = popOf(keys), supr = keys.reduce((a, k) => a + SU[k].supr, 0);
      const jud = sumOf(UNITS, st.type, yi);
      const interv = sumOf(keys, 'interventii', yi);
      h += `<div class="eyebrow">${isU ? esc(d.nume) : 'Detașament'} · ${Y}</div>
        <h3>${esc(isU ? u.nume : d.nume)}</h3>
        <p class="subt">${isU ? esc(u.tip) + ' · ' : ''}${esc(t.nume)}${t.sub ? ' (' + esc(t.sub) + ')' : ''}</p>
        <div class="hero"><b>${tot == null ? '–' : fmt.format(tot)}</b>${delta(tot, prev)}</div>
        <div class="hero-l">${tot == null ? 'fără date în ' + Y : fmt1.format(tot / jud * 100) + '% din județ' + (yi ? ' · față de ' + S.ani[yi - 1] : '')}</div>
        <div class="kpis">
          <div class="kpi"><span>Populație deservită</span><b>${fmt.format(pop)}</b></div>
          <div class="kpi"><span>Suprafață raion</span><b>${fmt.format(Math.round(supr))}<small>km²</small></b></div>
          <div class="kpi"><span>Intervenții / 1.000 loc.</span><b>${interv == null ? '–' : fmt1.format(interv / pop * 1000)}</b></div>
          <div class="kpi"><span>Intervenții / zi</span><b>${interv == null ? '–' : fmt1.format(interv / 365)}</b></div>
        </div>`;
      const ser = S.ani.map((_, i) => {
        const v = sumOf(keys, st.type, i);
        return v == null ? null : (st.mode === 'pop' ? v / pop * 1000 : v);
      });
      h += `<div class="sec"><h4>${esc(t.nume)} · evoluție</h4>${trendHTML(ser)}</div>`;
      const parts = ['pompieri', 'smurd', 'sprijin', 'recunoasteri', 'exercitii', 'deplasari']
        .map(k => ({ lab: TYPES[k].nume, v: sumOf(keys, k, yi), numHTML: fmt.format(sumOf(keys, k, yi) || 0),
          cur: k === st.type || (st.type === 'interventii' && (k === 'pompieri' || k === 'smurd')),
          mut: !(k === st.type || st.type === 'actiuni' || (st.type === 'interventii' && (k === 'pompieri' || k === 'smurd'))) }));
      h += `<div class="sec struct"><h4>Structura acțiunilor · ${Y}</h4>${barsHTML(parts, Math.max(...parts.map(p => p.v || 0)))}</div>`;
      if (!isU) {
        const rows = keys.map(k => ({ lab: SU[k].lista, v: metric(k, st.type, yi), click: `data-u="${k}"`, color: SU[k].culoare }));
        h += `<div class="sec"><h4>Pe subunități</h4>${barsHTML(rows, Math.max(...rows.map(r => r.v || 0)))}</div>`;
      }
      h += `<div class="sec"><h4>Pe ani</h4>${yearsTable(keys)}</div>`;
      // timpii + raionul (+ detalii) intr-o singura coloana a grilei
      h += `<div class="sec"><h4>Timp mediu de răspuns · 2025</h4>${timesHTML(d.key)}`;
      if (isU) {
        h += `<h4 class="h4b">Raionul de intervenție</h4><p class="text">${esc(u.raion)}</p>`;
        if (u.note) h += `<h4 class="h4b">Detalii</h4><p class="text">${esc(u.note)}</p>`;
      }
      h += '</div>';
    }
    // antetul (titlu, cifra mare, indicatori) intr-un singur bloc; fiecare sectiune e un bloc al grilei
    const i = h.indexOf('<div class="sec">');
    if (i > 0) h = '<div class="cg">' + h.slice(0, i) + '</div>' + h.slice(i);
    card.innerHTML = '<button class="cardx" title="Ascunde statisticile (S)" aria-label="Ascunde statisticile">›</button>' + h;
    card.scrollTop = 0;
    card.scrollLeft = 0;
  }

  function showTip(e, k, extraName) {
    const r = wrap.getBoundingClientRect();
    const v = metric(k, st.type, st.year);
    tip.innerHTML = `<b>${esc(SU[k].nume)}</b>${extraName ? esc(extraName) + ' (județ vecin, urgența I)<br>' : ''}
      ${esc(TYPES[st.type].nume)} ${S.ani[st.year]}: ${showNum(v)}`;
    tip.hidden = false;
    let x = e.clientX - r.left + 14, y = e.clientY - r.top + 14;
    if (x + 270 > r.width) x -= 290;
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
  }

  // ---------- interactiune ----------
  function setFocus(f) { st.focus = f; tip.hidden = true; render(); }
  function toggleFocus(f) {
    const same = st.focus && st.focus.kind === f.kind && st.focus.key === f.key;
    setFocus(same ? null : f);
  }

  document.getElementById('units').addEventListener('click', e => {
    const b = e.target.closest('[data-u],[data-dt]');
    if (!b) return;
    toggleFocus(b.dataset.u ? { kind: 'u', key: b.dataset.u } : { kind: 'd', key: b.dataset.dt });
  });
  document.getElementById('card').addEventListener('click', e => {
    const b = e.target.closest('[data-u]');
    if (b) setFocus({ kind: 'u', key: b.dataset.u });
  });
  document.getElementById('types').addEventListener('click', e => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    st.type = b.dataset.t;
    st.focus = null;   // tipul se vede la nivel de judet
    render();
  });
  document.getElementById('home').addEventListener('click', () => setFocus(null));

  const years = document.getElementById('years');
  years.innerHTML = S.ani.map((a, i) => `<button data-y="${i}">${a}</button>`).join('');
  const syncSeg = () => {
    years.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.y === st.year));
    document.querySelectorAll('#mode button').forEach(b => b.classList.toggle('on', b.dataset.mode === st.mode));
  };
  years.addEventListener('click', e => {
    const b = e.target.closest('[data-y]');
    if (b) { st.year = +b.dataset.y; syncSeg(); render(); }
  });
  document.getElementById('mode').addEventListener('click', e => {
    const b = e.target.closest('[data-mode]');
    if (b) { st.mode = b.dataset.mode; syncSeg(); render(); }
  });
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
  };
  document.getElementById('fs').addEventListener('click', fullscreen);

  // ---------- mod prezentare: judet -> detasament -> garzile / punctele lui de lucru -> ...
  // tastele clickerelor de prezentare: PageDown/PageUp, sageti, Space
  const SEQ = [null].concat(...S.detasamente.map(d =>
    [{ kind: 'd', key: d.key }].concat(d.subunitati.map(k => ({ kind: 'u', key: k })))));
  const NEXT = ['ArrowRight', 'ArrowDown', 'PageDown', ' '], PREV = ['ArrowLeft', 'ArrowUp', 'PageUp'];
  const seqIndex = () => SEQ.findIndex(x => (x === null && !st.focus) ||
    (x && st.focus && x.kind === st.focus.kind && x.key === st.focus.key));
  function step(dir) {
    const i = seqIndex(), n = SEQ.length;
    setFocus(SEQ[((i < 0 ? 0 : i) + dir + n) % n]);
  }
  function renderStep() {
    const i = seqIndex(), el = document.getElementById('stepper');
    if (i < 0) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `<button data-step="-1" aria-label="Înapoi">‹</button>
      <span>${i + 1} / ${SEQ.length}</span><button data-step="1" aria-label="Înainte">›</button>`;
  }
  document.getElementById('stepper').addEventListener('click', e => {
    const b = e.target.closest('[data-step]');
    if (b) step(+b.dataset.step);
  });

  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') setFocus(null);
    else if (e.key === 'f' || e.key === 'F') fullscreen();
    else if (e.key === 's' || e.key === 'S') setCard(wrap.classList.contains('nocard'));
    else if (NEXT.includes(e.key) || PREV.includes(e.key)) {
      // Space pe un buton focalizat l-ar apasa din nou
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur();
      step(NEXT.includes(e.key) ? 1 : -1);
      e.preventDefault();
    } else if (e.key === 'Home') { setFocus(null); e.preventDefault(); }
  });

  let rt;
  new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => goTo(targetVB(), true), 60); }).observe(wrap);

  syncSeg();
  render(true);
})();
