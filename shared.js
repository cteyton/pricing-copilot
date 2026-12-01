// Shared by the pages, loaded before each page's own script:
// - state that follows the reader from page to page (mix, providers, classes, the compare shortlist),
// - links to the same model on another page (?focus=<model>),
// - tooltips that pin on click so those links can be used,
// - and the styles for these pieces.
window.CopilotShared = (() => {
  const KEY = 'copilot-shared';
  // One agent step: files, history and prompt sent, an answer back. A rough size; real ones vary widely.
  const REQUEST_TOKENS = 50000;
  // Prices are held in USD; the pages show them in AI credits (1 credit = $0.01).
  const CREDIT_USD = 0.01;
  // USD amount → credits: one decimal below 10 (7.5), a whole number above (2,500).
  function credits(usd) {
    const c = Math.round(usd / CREDIT_USD * 1e4) / 1e4;
    return c < 10 && c % 1 ? c.toFixed(c * 10 % 1 ? 2 : 1) : Math.round(c).toLocaleString('en-US');
  }
  // Secondary USD figure next to a credit value.
  const usd = v => '$' + (v < 1 && Math.round(v * 1e4) % 100 ? v.toFixed(3) : v.toFixed(2));
  const PAGES = [
    { id: 'cost', href: 'cost.html', label: '1 · Cost & value' },
    { id: 'budget', href: 'tokens.html', label: '2 · Budget' },
    { id: 'compare', href: 'compare.html', label: '3 · Compare' },
    { id: 'timeline', href: 'timeline.html', label: '4 · Timeline' },
  ];

  const css = `
.tip.pinned { pointer-events: auto; border-color: var(--ink-3); }
.tip .t-links { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--rule);
  display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; font-size: 12px; color: var(--ink-3); }
.tip .t-links a { color: var(--ink); font-weight: 500; text-underline-offset: 3px; text-decoration-color: var(--rule-strong); }
.tip .t-links a:hover { text-decoration-color: currentColor; }
.tip .t-hint { margin-top: 10px; font-size: 11.5px; color: var(--ink-3); }
@keyframes focus-flash { from { box-shadow: 0 0 0 3px var(--ink-3); } to { box-shadow: 0 0 0 3px transparent; } }`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);

  // Disclosure panels: the narrow-screen page list and the filter bar's panels.
  // One open at a time; Esc or a click outside closes it.
  let openBtn = null;
  function closePanel(focus) {
    if (!openBtn) return;
    const btn = openBtn;
    openBtn = null;
    btn.setAttribute('aria-expanded', 'false');
    if (btn.classList.contains('steps-btn')) btn.closest('.site-nav').classList.remove('open');
    else document.getElementById(btn.getAttribute('aria-controls')).hidden = true;
    if (focus) btn.focus();
  }
  function openPanel(btn) {
    closePanel(false);
    openBtn = btn;
    btn.setAttribute('aria-expanded', 'true');
    if (btn.classList.contains('steps-btn')) { btn.closest('.site-nav').classList.add('open'); return; }
    const pop = document.getElementById(btn.getAttribute('aria-controls'));
    pop.hidden = false;
    // Flip to the right edge when the panel would overflow the window.
    pop.classList.remove('end');
    if (pop.getBoundingClientRect().right > document.documentElement.clientWidth - 16) pop.classList.add('end');
    pop.querySelector('input, select, button:not(.gl)')?.focus({ preventScroll: true });
  }
  document.querySelectorAll('.steps-btn, .fb-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      openBtn === btn ? closePanel(false) : openPanel(btn);
    });
  });
  document.addEventListener('click', e => {
    if (!openBtn || !e.target.isConnected) return;
    const panel = openBtn.classList.contains('steps-btn') ? openBtn.closest('.site-nav') : document.getElementById(openBtn.getAttribute('aria-controls'));
    if (!panel.contains(e.target) && !e.target.closest?.('.gl-pop')) closePanel(false);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && openBtn && document.getElementById('gl-pop')?.hidden !== false) closePanel(true); });
  document.addEventListener('focusin', e => {
    if (!openBtn) return;
    const panel = openBtn.classList.contains('steps-btn') ? openBtn.closest('.site-nav') : openBtn.closest('.fb-item');
    if (!panel.contains(e.target)) closePanel(false);
  });

  // Each filter-bar button shows what its panel is set to. The pages update the controls
  // inside the panels; the buttons follow by watching them.
  const chipName = c => c.querySelector('span:not(.sw):not(.n):not(.key-bar)')?.textContent ?? '';
  const summaries = {
    // data-sum="chips:<container id>": All, None, the one chosen, or "3 of 6"
    chips(id, btn) {
      const chips = [...document.getElementById(id).querySelectorAll('.chip')];
      const on = chips.filter(c => c.getAttribute('aria-pressed') !== 'false');
      const sw = btn.querySelector('.sw-row');
      // Provider colours next to the value, only for a partial choice small enough to read.
      const partial = on.length && on.length < chips.length && on.length <= 4;
      if (sw) sw.replaceChildren(...(partial ? on : []).filter(c => c.style.getPropertyValue('--c')).map(c => {
        const i = document.createElement('i');
        i.style.setProperty('--c', c.style.getPropertyValue('--c'));
        return i;
      }));
      if (!chips.length || on.length === chips.length) return 'All';
      if (!on.length) return 'None';
      if (on.length === 1) return chipName(on[0]);
      return `${on.length} of ${chips.length}`;
    },
    mix() {
      const i = document.getElementById('mix-in')?.textContent ?? '';
      const o = document.getElementById('mix-o')?.textContent ?? '';
      return `${i.replace('%', '')} / ${o.replace('%', '')}`;
    },
    min: () => '≥ ' + document.getElementById('min').value,
    credits() {
      const v = Number(document.getElementById('credits').value) || 0;
      return v.toLocaleString('en-US');
    },
    // data-sum="period": the release period's label, kept on the control by periodControl().
    period: () => document.querySelector('.period')?.dataset.label ?? null,
  };
  const sumBtns = [...document.querySelectorAll('.fb-btn[data-sum]')];
  function refresh() {
    sumBtns.forEach(btn => {
      const [kind, arg] = btn.dataset.sum.split(':');
      const out = btn.querySelector('.fb-v');
      const v = summaries[kind]?.(arg, btn);
      if (out && v != null && out.textContent !== v) out.textContent = v;
    });
  }
  let queued = false;
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; refresh(); }); } };
  if (sumBtns.length) {
    const mo = new MutationObserver(later);
    document.querySelectorAll('.fb-pop').forEach(p => {
      mo.observe(p, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-pressed', 'class', 'hidden'] });
      p.addEventListener('input', later);
      p.addEventListener('change', later);
    });
    later();
  }

  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch { return {}; }
  }
  // A page may list fewer providers or classes than another (cost.html only lists scored
  // models): what it doesn't know keeps its previous state instead of being dropped, which would
  // make the other pages treat it as new and turn it back on.
  function merge(prev, patch, selKey, knownKey) {
    if (!Array.isArray(patch[knownKey]) || !Array.isArray(prev[knownKey])) return;
    const others = prev[knownKey].filter(n => !patch[knownKey].includes(n));
    const prevSel = Array.isArray(prev[selKey]) ? prev[selKey] : [];
    patch[selKey] = [...patch[selKey], ...others.filter(n => prevSel.includes(n))];
    patch[knownKey] = [...patch[knownKey], ...others];
  }
  function write(patch) {
    const prev = read();
    patch = { ...patch };
    merge(prev, patch, 'active', 'known');
    merge(prev, patch, 'cats', 'knownCats');
    try { localStorage.setItem(KEY, JSON.stringify({ ...prev, ...patch })); } catch {}
  }
  // A saved selection, keeping anything that appeared since it was saved (not in `known`).
  // Returns null when nothing was saved.
  function restore(all, saved, known) {
    if (!Array.isArray(saved)) return null;
    return new Set(all.filter(n => saved.includes(n) || (Array.isArray(known) && !known.includes(n))));
  }

  // ?focus=<model>: read once, then dropped from the URL so a reload doesn't pin it again.
  function takeFocus() {
    const q = new URLSearchParams(location.search);
    const model = q.get('focus');
    if (model == null) return null;
    q.delete('focus');
    const s = q.toString();
    try { history.replaceState(null, '', s ? '?' + s : location.pathname); } catch {}
    return model;
  }

  // "Compare on 2 · Budget · 3 · Compare", the other pages with this model focused.
  function pageLinks(current, model) {
    const box = document.createElement('div');
    box.className = 't-links';
    box.append('Compare on');
    PAGES.filter(p => p.id !== current).forEach(p => {
      const a = document.createElement('a');
      a.href = `${p.href}?focus=${encodeURIComponent(model)}`;
      a.textContent = p.label + ' →';
      box.append(a);
    });
    return box;
  }
  function hint(text) {
    const d = document.createElement('div');
    d.className = 't-hint';
    d.textContent = text;
    return d;
  }

  // Hover or focus previews a tooltip; click, Enter or Space pins it (and its links become usable).
  // Esc, a click elsewhere, or clicking the pinned item again closes it.
  // open(item, pinned) and close() draw the page's own tooltip.
  function pinnable({ tip, open, close }) {
    let pinned = null;
    const unpin = () => { pinned = null; close(); };
    const toggle = item => { if (pinned === item) unpin(); else { pinned = item; open(item, true); } };
    function attach(node, item) {
      node.addEventListener('mouseenter', () => { if (!pinned) open(item, false); });
      node.addEventListener('mouseleave', () => { if (!pinned) close(); });
      node.addEventListener('focus', () => { if (!pinned) open(item, false); });
      node.addEventListener('blur', e => { if (!pinned && !tip.contains(e.relatedTarget)) close(); });
      node.addEventListener('click', e => { e.stopPropagation(); toggle(item); });
      node.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(item); }
      });
    }
    document.addEventListener('click', e => { if (pinned && !tip.contains(e.target)) unpin(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && pinned) unpin(); });
    return {
      attach,
      pin(item) { pinned = item; open(item, true); },
      reset: unpin,
    };
  }

  // Release period: keep the models their provider released in a span of months.
  // A period is { preset: 'all' | '3m' | '6m' | 'ytd' } or { from: 'YYYY-MM', to: 'YYYY-MM' }.
  // Presets are relative to the current month, so a saved "Last 3 months" stays current.
  // It follows the reader across pages (shared state `released`) and is kept in the URL
  // (?rel=3m, or ?from=2026-09&to=2026-11).
  const PRESETS = [
    { id: '3m', label: 'Last 3 months' },
    { id: '6m', label: 'Last 6 months' },
    { id: 'ytd', label: 'This year' },
    { id: 'all', label: 'All' },
  ];
  const ALL_PERIOD = Object.freeze({ preset: 'all' });
  const isMonth = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
  const monthKey = t => new Date(t).toISOString().slice(0, 7);
  const monthStart = k => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, 1);
  const monthEnd = k => Date.UTC(+k.slice(0, 4), +k.slice(5, 7), 1) - 1;
  const addMonths = (k, n) => monthKey(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1 + n, 1));
  const thisMonth = () => monthKey(Date.now());
  const fmtMonth = (k, year = true) => new Date(monthStart(k)).toLocaleDateString('en-US',
    { month: 'short', ...(year && { year: 'numeric' }), timeZone: 'UTC' });

  // Anything malformed reads as All; a reversed range is swapped.
  function normPeriod(p) {
    if (p && PRESETS.some(x => x.id === p.preset)) return p.preset === 'all' ? ALL_PERIOD : { preset: p.preset };
    if (p && isMonth(p.from) && isMonth(p.to)) return p.from <= p.to ? { from: p.from, to: p.to } : { from: p.to, to: p.from };
    return ALL_PERIOD;
  }
  const isAllPeriod = p => normPeriod(p).preset === 'all';
  const samePeriod = (a, b) => { a = normPeriod(a); b = normPeriod(b); return a.preset === b.preset && a.from === b.from && a.to === b.to; };
  // The months a period covers: { from, to, lo, hi } (hi is the last millisecond of `to`), or null for All.
  function resolvePeriod(p) {
    p = normPeriod(p);
    if (p.preset === 'all') return null;
    const now = thisMonth();
    const from = p.preset === '3m' ? addMonths(now, -2) : p.preset === '6m' ? addMonths(now, -5)
      : p.preset === 'ytd' ? now.slice(0, 4) + '-01' : p.from;
    const to = p.preset ? now : p.to;
    return { from, to, lo: monthStart(from), hi: monthEnd(to) };
  }
  // A release date (YYYY-MM-DD) inside the period. With a period set, an unknown date is outside it.
  function inPeriod(date, p) {
    const r = resolvePeriod(p);
    if (!r) return true;
    if (!date) return false;
    const t = Date.parse(date + 'T00:00:00Z');
    return t >= r.lo && t <= r.hi;
  }
  // "Sep 2026", "Sep – Nov 2026", "Dec 2025 – Feb 2026".
  function periodRange(p) {
    const r = resolvePeriod(p);
    if (!r) return 'All';
    if (r.from === r.to) return fmtMonth(r.from);
    return r.from.slice(0, 4) === r.to.slice(0, 4)
      ? `${fmtMonth(r.from, false)} – ${fmtMonth(r.to)}` : `${fmtMonth(r.from)} – ${fmtMonth(r.to)}`;
  }
  // Short name for the filter button: the preset's name, or the range.
  function periodLabel(p) {
    p = normPeriod(p);
    return p.preset ? PRESETS.find(x => x.id === p.preset).label : periodRange(p);
  }
  // From the URL: a period, or null when the link doesn't set one.
  function readPeriod(q) {
    if (q.has('rel')) { const p = normPeriod({ preset: q.get('rel') }); if (p.preset === q.get('rel')) return p; }
    if (isMonth(q.get('from')) && isMonth(q.get('to'))) return normPeriod({ from: q.get('from'), to: q.get('to') });
    return null;
  }
  function writePeriod(q, p) {
    p = normPeriod(p);
    ['rel', 'from', 'to'].forEach(k => q.delete(k));
    if (p.preset && p.preset !== 'all') q.set('rel', p.preset);
    else if (p.from) { q.set('from', p.from); q.set('to', p.to); }
  }
  // The page's starting period: the URL, else what the reader chose on another page, else All.
  function startPeriod(q) {
    return readPeriod(q) || normPeriod(read().released);
  }
  // Copilot model name → release date (YYYY-MM-DD) or null, through the name mapping.
  function releaseIndex(rows, mapping) {
    const dateOf = new Map(rows.map(r => [r.model, r.release_date]));
    return name => (mapping && mapping[name] ? dateOf.get(mapping[name]) || null : null);
  }
  // "9 models with no known release date are hidden"
  function undatedNote(n) {
    return `${n} model${n > 1 ? 's' : ''} with no known release date ${n > 1 ? 'are' : 'is'} hidden`;
  }

  // The panel's contents: From and To months, then the quick picks. `dates` are the release dates
  // the page shows (the month list runs from the earliest one to this month). set(p) is called on
  // every change; the page then re-renders and calls sync().
  function periodControl({ host, dates, get, set }) {
    const known = dates.filter(Boolean).map(d => d.slice(0, 7)).sort();
    const cur = resolvePeriod(get());
    let first = known[0] || thisMonth();
    let last = thisMonth();
    if (cur && cur.from < first) first = cur.from;
    if (cur && cur.to > last) last = cur.to;
    const months = [];
    for (let k = first; k <= last; k = addMonths(k, 1)) months.push(k);

    const root = document.createElement('div');
    root.className = 'period';
    const range = document.createElement('div');
    range.className = 'period-range';
    const select = (label) => {
      const l = document.createElement('label');
      const t = document.createElement('span');
      t.className = 'period-k';
      t.textContent = label;
      const wrap = document.createElement('span');
      wrap.className = 'period-sel';
      const s = document.createElement('select');
      // Newest first: recent months are the usual pick.
      s.append(...[...months].reverse().map(k => new Option(fmtMonth(k), k)));
      wrap.append(s);
      wrap.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5"/></svg>');
      l.append(t, wrap);
      return { l, s };
    };
    const from = select('From'), to = select('To');
    const dash = document.createElement('span');
    dash.className = 'period-dash';
    dash.setAttribute('aria-hidden', 'true');
    dash.textContent = '–';
    range.append(from.l, dash, to.l);

    const presets = document.createElement('div');
    presets.className = 'period-presets';
    presets.setAttribute('role', 'group');
    presets.setAttribute('aria-label', 'Quick picks');
    const btns = PRESETS.map(x => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pp';
      b.textContent = x.label;
      b.addEventListener('click', () => set(normPeriod({ preset: x.id })));
      presets.append(b);
      return { b, id: x.id };
    });
    const onSelect = () => set(normPeriod({ from: from.s.value, to: to.s.value }));
    from.s.addEventListener('change', onSelect);
    to.s.addEventListener('change', onSelect);
    root.append(range, presets);
    host.replaceChildren(root);

    function sync() {
      const p = normPeriod(get());
      const r = resolvePeriod(p);
      from.s.value = r ? r.from : months[0];
      to.s.value = r ? r.to : months[months.length - 1];
      btns.forEach(({ b, id }) => b.setAttribute('aria-pressed', String(p.preset === id)));
      root.dataset.label = periodLabel(p);
      later();
    }
    sync();
    return { sync };
  }

  return { REQUEST_TOKENS, CREDIT_USD, credits, usd, read, write, restore, takeFocus, pageLinks, hint, pinnable,
    ALL_PERIOD, normPeriod, isAllPeriod, samePeriod, resolvePeriod, inPeriod, periodRange, periodLabel,
    readPeriod, writePeriod, startPeriod, releaseIndex, undatedNote, periodControl };
})();
