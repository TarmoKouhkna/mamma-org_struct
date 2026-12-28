// Toimetamisleht: puu, muutmispaneel, lohistamine, tagasivõtmine, mustand ja faili allalaadimine.
// Seisu kuju ja failitöö on failis fail.js.

const DATA_URL = '../andmed/struktuur.xlsx', TEMPLATE_URL = 'mall.xlsx';
const DRAFT_KEY = 'mamma-struktuur-mustand';
const RECEIVER = 'Tarmo Kõuhkna';   // kellele valmis fail saadetakse; aadress võetakse struktuurist
const NEW_COLOURS = ['#0891B2', '#65A30D', '#B45309', '#BE185D', '#4F46E5', '#0F766E', '#7C2D12'];

const $ = id => document.getElementById(id);
const ICON = {
  plus: '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 4.500v11M4.5 10h11"/></svg>',
  grip: '<svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="7.5" cy="5" r="1.5"/><circle cx="12.5" cy="5" r="1.5"/><circle cx="7.5" cy="10" r="1.5"/><circle cx="12.5" cy="10" r="1.5"/><circle cx="7.5" cy="15" r="1.5"/><circle cx="12.5" cy="15" r="1.5"/></svg>',
  close: '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M5 5l10 10M15 5 5 15"/></svg>',
  up: '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 16V4.500M5 9l5-5 5 5"/></svg>',
  down: '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 4v11.500M5 11l5 5 5-5"/></svg>',
  uus: '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 4.500v11M4.5 10h11"/></svg>',
  eemaldatud: '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M4.5 10h11"/></svg>',
  muudetud: '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M4 16l.8-3.400L13 4.400l2.6 2.6-8.2 8.200L4 16z"/></svg>',
  liikunud: '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M3.5 10h13M12 5.500l4.5 4.5-4.5 4.5"/></svg>',
  alert: '<svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7"/><path d="M10 6.500v4M10 13.300v.1"/></svg>',
};

let base = null, baseHash = '';        // avalikul lehel olev seis
let state = null;                      // toimetatav seis
let selected = null;                   // { type: 'person' | 'dept', id }
let tab = 'tree', asking = null;       // asking: eemaldamise küsimus paneelis
let undoStack = [], redoStack = [], lastKey = null, newCount = 0;
let banner = null, savedDraft = null, report = { changes: [], tags: new Map(), errors: [], warnings: [] };

// ── Muutmine ja tagasivõtmine ──
// key: sama välja järjestikused muudatused (tippimine) lähevad ühte tagasivõtmise sammu.
function change(fn, key = null) {
  if (!key || key !== lastKey) { undoStack.push(JSON.stringify(state)); if (undoStack.length > 200) undoStack.shift(); }
  lastKey = key; redoStack = [];
  fn(state);
  refresh();
}
function step(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(state));
  state = JSON.parse(from.pop());
  lastKey = null; asking = null;
  if (selected && !(selected.type === 'dept' ? deptById : personById)(state, selected.id)) selected = null;
  hideToast(); refresh(); renderPanel(); renderExtra();
}

function refresh() {
  const d = diffStates(base, state), c = checkState(state, base);
  report = { ...d, ...c };
  renderTree();
  const n = report.changes.length, e = report.errors.length;
  const count = $('count');
  count.textContent = e ? `${e} viga parandada` : n ? `${n} ${n === 1 ? 'muudatus' : 'muudatust'}` : 'Muudatusi pole';
  count.classList.toggle('has-errors', e > 0);
  $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length;
  if (!selected) renderPanel(); else panelHints();
  saveDraft();
}

// ── Mustand brauseris: töö jääb alles ka siis, kui leht kogemata suletakse. ──
function saveDraft() {
  try {
    if (report.changes.length || report.errors.length) {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ state, baseHash, at: Date.now(), newCount }));
    } else if (savedDraft) localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));   // otsus vana töö kohta on veel tegemata
    else localStorage.removeItem(DRAFT_KEY);
  } catch (e) { /* privaatne aken või täis mälu: toimetamine töötab ka mustandita */ }
}
function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY));
    return d && d.state && Array.isArray(d.state.people) && ceoOf(d.state) ? d : null;
  } catch (e) { return null; }
}

// ── Puu ──
function rowHtml(p, opts = {}) {
  const errs = report.errors.some(e => e.target.type === 'person' && e.target.id === p.id);
  const cls = ['r', 'e-row', (p.titleNote || '').trim().toLowerCase() === 'teenusena' ? 'r-service' : '',
    selected?.type === 'person' && selected.id === p.id ? 'sel' : '', errs ? 'bad' : '', opts.fixed ? 'fixed' : ''].filter(Boolean).join(' ');
  const title = (p.title.trim() ? esc(p.title) : '<span class="missing">amet puudub</span>') +
    (p.count ? ` <span class="r-count">(${esc(p.count)})</span>` : '') + (p.titleNote ? ` <span class="r-note">(${esc(p.titleNote)})</span>` : '');
  const name = esc(p.name) + (p.note ? `${p.name ? ' ' : ''}<span class="r-note">(${esc(p.note)})</span>` : '');
  const boss = opts.root && p.boss !== ceoOf(state).id ? personById(state, p.boss) : null;
  const tag = report.tags.get(p.id);
  return `<div class="${cls}" data-id="${esc(p.id)}"><div class="r-pip"></div>` +
    `<button type="button" class="e-main" data-act="select">` +
    `<span class="r-title">${title}</span>${name ? `<span class="r-name">${name}</span>` : ''}` +
    (boss ? `<span class="reports">allub: ${esc(personLabel(boss))}</span>` : '') + '</button>' +
    (tag ? `<span class="e-tag">${tag}</span>` : '') +
    '<span class="e-tools">' +
    (opts.noAdd ? '' : `<button type="button" class="e-add" data-act="add-child" title="Lisa alluv" aria-label="Lisa alluv: ${esc(personLabel(p))}">${ICON.plus}</button>`) +
    (opts.fixed ? '' : `<span class="e-grip" title="Lohista teise kohta">${ICON.grip}</span>`) + '</span></div>';
}

function renderTree() {
  const focusId = document.activeElement?.closest?.('.e-row')?.dataset.id, act = document.activeElement?.dataset?.act;
  const ceo = ceoOf(state), staff = staffOf(state);
  const li = (p, root) => {
    const kids = childrenOf(state, p.id).filter(c => c.dept === p.dept);
    return `<li>${rowHtml(p, { root })}${kids.length ? `<ul>${kids.map(c => li(c, false)).join('')}</ul>` : ''}</li>`;
  };
  $('view-tree').innerHTML =
    `<div class="top-cards"><div class="top-card ceo" style="--dot: var(--red)">${rowHtml(ceo, { fixed: true, noAdd: true })}</div>` +
    `<div class="trunk"><div class="trunk-line" aria-hidden="true"></div><div class="staff" data-staff style="--dot: ${esc(state.staffColor)}">` +
    staff.map(p => `<div class="staff-item"><div class="staff-branch" aria-hidden="true"></div><div class="top-card staff-card">${rowHtml(p, { noAdd: true })}</div></div>`).join('') +
    `<div class="staff-item"><div class="staff-branch" aria-hidden="true"></div><button type="button" class="tb" data-act="add-staff">Lisa tegevjuhi kõrvale</button></div>` +
    '</div></div><div class="rail"><span class="arr-label">Osakonnad</span></div></div>' +
    '<div class="grid">' + state.depts.map(d => {
      const roots = deptRoots(state, d.id), head = roots[0];
      const bad = report.errors.some(e => e.target.type === 'dept' && e.target.id === d.id);
      const n = state.people.filter(p => p.dept === d.id).length;
      return `<div class="dept open${selected?.type === 'dept' && selected.id === d.id ? ' sel' : ''}${bad ? ' bad' : ''}" data-dept="${esc(d.id)}" style="--dept-color: ${esc(d.color)}">` +
        `<div class="dh-row"><h2 class="dh-h"><button type="button" class="dh" data-act="select-dept" title="Muuda osakonna nime ja värvi">` +
        `<span class="dh-dot"></span><span class="dh-text"><span class="dh-title">${d.title.trim() ? esc(d.title) : '<span class="missing">Nimeta osakond</span>'}</span>` +
        `<span class="dh-sub">${head ? esc([head.name, head.title].filter(Boolean).join(' · ')) : 'Ametikohti veel pole'}</span></span></button></h2></div>` +
        `<div class="db"><div class="dc"><div class="dc-divider"></div>` +
        (n ? `<ul class="tree">${roots.map(p => li(p, true)).join('')}</ul>`
          : `<div class="empty">Lisa kõigepealt osakonna juht või lohista siia olemasolev ametikoht.<br><button type="button" class="tb" data-act="add-head">Lisa osakonna juht</button></div>`) +
        '</div></div></div>';
    }).join('') + `<button type="button" class="add-dept" data-act="add-dept">${ICON.plus}Lisa osakond</button></div>`;
  doSearch();
  if (focusId) document.querySelector(`.e-row[data-id="${CSS.escape(focusId)}"] [data-act="${act || 'select'}"]`)?.focus({ preventScroll: true });
}

// ── Otsing ──
function doSearch(scroll) {
  const raw = $('search').value.trim(), status = $('search-status');
  const rows = [...document.querySelectorAll('.e-row')];
  rows.forEach(r => r.classList.remove('match'));
  status.textContent = '';
  if (raw.length < 2) return;
  const tokens = fold(raw).split(/\s+/).filter(Boolean);
  const hits = rows.filter(r => {
    const p = personById(state, r.dataset.id);
    return matches(fold([p.title, p.name, p.note, p.titleNote, p.keywords].join(' ')), tokens);
  });
  hits.forEach(r => r.classList.add('match'));
  status.textContent = hits.length ? `${hits.length} ${hits.length === 1 ? 'vaste' : 'vastet'}` : 'Ei leitud';
  if (scroll && hits[0]) hits[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
}

// ── Valik ──
function dropBlankNew() {
  // Äsja lisatud, aga täitmata jäetud koht kaob vaikselt, et sellest ei jääks viga maha.
  if (selected?.type !== 'person') return;
  const p = personById(state, selected.id);
  if (!p || !p.isNew || childrenOf(state, p.id).length) return;
  if (['title', 'name', 'email', 'count', 'note', 'titleNote', 'keywords'].some(k => p[k].trim())) return;
  state.people = state.people.filter(x => x !== p);
  lastKey = null;
}
function select(target, focus) {
  if (selected && (!target || target.id !== selected.id)) dropBlankNew();
  selected = target; asking = null; lastKey = null;
  refresh(); renderPanel();
  if (focus) { const f = $('panel').querySelector('input, select, button'); f?.focus({ preventScroll: true }); }
}
function reveal(target) {
  if (target.type === 'person' || target.type === 'dept') {
    showTab('tree'); select(target);
    const sel = target.type === 'person' ? `.e-row[data-id="${CSS.escape(target.id)}"]` : `[data-dept="${CSS.escape(target.id)}"]`;
    document.querySelector(sel)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } else if (['contact', 'abbr', 'setting'].includes(target.type)) {
    showTab('extra');
    const el = $('view-extra').querySelector(`[data-${target.type}="${target.id}"]`);
    el?.scrollIntoView({ block: 'center' }); el?.focus();
  }
}
function showTab(t) {
  tab = t;
  if (t === 'extra' && selected) select(null);
  for (const k of ['tree', 'extra']) {
    $('view-' + k).hidden = k !== t;
    $('tab-' + k).setAttribute('aria-selected', String(k === t));
    $('tab-' + k).tabIndex = k === t ? 0 : -1;
  }
  document.querySelector('.bar .search-wrap').hidden = t !== 'tree';
  $('search-status').hidden = t !== 'tree';
}

// ── Paneel ──
function renderPanel() {
  const el = $('panel');
  const open = !!selected || el.dataset.changes === 'on';
  el.hidden = false;
  el.classList.toggle('open', open);
  document.body.classList.toggle('has-panel', open);
  if (selected?.type === 'person') el.innerHTML = personPanel(personById(state, selected.id));
  else if (selected?.type === 'dept') el.innerHTML = deptPanel(deptById(state, selected.id));
  else el.innerHTML = changesPanel();
  if (selected) { el.scrollTop = 0; panelHints(); }
}
const closeBtn = '<button type="button" class="tb icon close" data-act="close" aria-label="Sulge" title="Sulge (Esc)">' + ICON.close + '</button>';
const field = (label, key, value, extra = '', small = '') =>
  `<label class="field"><span>${label}${small ? ` <i>${small}</i>` : ''}</span><input class="in" data-f="${key}" value="${esc(value)}" autocomplete="off" ${extra}></label>`;

function personPanel(p) {
  const ceo = ceoOf(state), isCeo = p === ceo;
  const kids = childrenOf(state, p.id), below = new Set([p.id, ...descendants(state, p.id).map(x => x.id)]);
  const titles = [...new Set(state.people.map(x => x.title).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'et'));
  let place = '';
  if (!isCeo) {
    const opt = (x, on) => `<option value="${esc(x.id)}"${on ? ' selected' : ''}>${esc([x.title || 'amet puudub', x.name].filter(Boolean).join(' – '))}</option>`;
    const groups = state.depts.map(d => {
      const list = [];
      const walk = x => { if (!below.has(x.id)) { list.push(x); childrenOf(state, x.id).filter(c => c.dept === d.id).forEach(walk); } };
      deptRoots(state, d.id).forEach(walk);
      return list.length ? `<optgroup label="${esc(d.title || 'Nimeta osakond')}">${list.map(x => opt(x, x.id === p.boss)).join('')}</optgroup>` : '';
    }).join('');
    const boss = personById(state, p.boss);
    const oddBoss = boss !== ceo && boss.dept === STAFF_ID ? opt(boss, true) : '';
    place = `<label class="field"><span>Ülemus</span><select class="in" data-f="boss">${opt(ceo, p.boss === ceo.id)}${oddBoss}${groups}</select></label>`;
    if (p.boss === ceo.id) {
      place += `<label class="field"><span>Osakond</span><select class="in" data-f="dept">` +
        (kids.length ? '' : `<option value="${STAFF_ID}"${p.dept === STAFF_ID ? ' selected' : ''}>Tegevjuhi kõrval (ilma osakonnata)</option>`) +
        state.depts.map(d => `<option value="${esc(d.id)}"${d.id === p.dept ? ' selected' : ''}>${esc(d.title || 'Nimeta osakond')}</option>`).join('') + '</select></label>';
    } else place += `<p class="hint">Osakond: ${esc(deptTitle(state, p.dept))}</p>`;
  }
  const sibs = siblings(p), at = sibs.indexOf(p);
  const extra = p.count || p.titleNote || p.keywords;
  return `<div class="panel-head"><h2>${esc(personLabel(p))}</h2>${closeBtn}</div>` +
    field('Amet', 'title', p.title, 'list="titles"') + `<datalist id="titles">${titles.map(t => `<option value="${esc(t)}">`).join('')}</datalist>` +
    '<p class="hint bad" data-hint="title" hidden></p>' +
    field('Nimi', 'name', p.name) +
    field('E-post', 'email', p.email, 'type="email" inputmode="email" spellcheck="false"') +
    '<p class="hint bad" data-hint="email" hidden></p><p class="hint" data-hint="old" hidden></p>' +
    field('Märkus nime järel', 'note', p.note, 'list="notes" placeholder="nt vanemapuhkusel"') + '<datalist id="notes"><option value="vanemapuhkusel"><option value="vakantne"></datalist>' +
    place +
    `<details${extra ? ' open' : ''}><summary>Grupirida, ameti märkus ja otsingusõnad</summary>` +
    field('Inimeste arv', 'count', p.count, 'inputmode="numeric"', 'ainult grupi real, nt Kokk (2)') + '<p class="hint bad" data-hint="count" hidden></p>' +
    field('Märkus ameti järel', 'titleNote', p.titleNote, 'list="tnotes"', 'nt teenusena') + '<datalist id="tnotes"><option value="teenusena"></datalist>' +
    field('Otsingusõnad', 'keywords', p.keywords, '', 'mille järgi otsing veel leiab') + '</details>' +
    (asking === 'remove' ? removeQuestion(p, kids) :
      '<div class="acts">' +
      (p.dept === STAFF_ID ? '' : `<button type="button" class="tb" data-act="add-child">Lisa alluv</button>`) +
      (sibs.length > 1 ? `<button type="button" class="tb icon" data-act="up" aria-label="Tõsta ettepoole" title="Tõsta ettepoole"${at === 0 ? ' disabled' : ''}>${ICON.up}</button>` +
        `<button type="button" class="tb icon" data-act="down" aria-label="Tõsta tahapoole" title="Tõsta tahapoole"${at === sibs.length - 1 ? ' disabled' : ''}>${ICON.down}</button>` : '') +
      (p.name ? '<button type="button" class="tb" data-act="vacate">Märgi vakantseks</button>' : '') +
      (isCeo ? '' : '<button type="button" class="tb danger" data-act="remove">Eemalda ametikoht</button>') + '</div>');
}

function removeQuestion(p, kids) {
  const boss = personById(state, p.boss), head = boss === ceoOf(state);
  const all = descendants(state, p.id).length;
  return `<div class="ask" role="alert"><p>Sellel kohal on ${all} ${all === 1 ? 'alluv' : 'alluvat'}. Mis neist saab?</p>` +
    (head ? '' : `<button type="button" class="tb" data-act="remove-lift">Alluvad lähevad edasi: ${esc(personLabel(boss))}</button>`) +
    (p.name ? '<button type="button" class="tb" data-act="vacate">Jäta koht alles ja märgi vakantseks</button>' : '') +
    `<button type="button" class="tb danger" data-act="remove-all">Eemalda koos ${all === 1 ? 'alluvaga' : 'kõigi alluvatega'}</button>` +
    '<button type="button" class="tb" data-act="cancel-ask">Loobu</button></div>';
}

function deptPanel(d) {
  const i = state.depts.indexOf(d), n = state.people.filter(p => p.dept === d.id).length;
  return `<div class="panel-head"><h2>${esc(d.title || 'Uus osakond')}</h2>${closeBtn}</div>` +
    field('Osakonna nimi', 'd-title', d.title, 'maxlength="60" placeholder="nt Logistikaosakond"') + '<p class="hint bad" data-hint="d-title" hidden></p>' +
    `<label class="field"><span>Värv</span><input type="color" class="in" data-f="d-color" value="${esc(d.color)}"></label>` +
    '<div class="acts">' +
    `<button type="button" class="tb" data-act="${n ? 'add-child-head' : 'add-head'}">${n ? 'Lisa ametikoht' : 'Lisa osakonna juht'}</button>` +
    `<button type="button" class="tb icon" data-act="dept-up" aria-label="Tõsta osakond ettepoole" title="Tõsta osakond ettepoole"${i === 0 ? ' disabled' : ''}>${ICON.up}</button>` +
    `<button type="button" class="tb icon" data-act="dept-down" aria-label="Tõsta osakond tahapoole" title="Tõsta osakond tahapoole"${i === state.depts.length - 1 ? ' disabled' : ''}>${ICON.down}</button>` +
    `<button type="button" class="tb danger" data-act="remove-dept"${n ? ' disabled' : ''}>Eemalda osakond</button></div>` +
    (n ? `<p class="hint">Osakonna saab eemaldada, kui seal pole enam ametikohti (praegu ${n}). Vii need mujale või eemalda.</p>` : '');
}

function changesPanel() {
  const list = (items, icon) => items.map(c => {
    const ic = ICON[icon || c.kind];
    return `<li>${c.target.type === 'none' ? `<div class="goto">${ic}<span>${esc(c.text || c.msg)}</span></div>`
      : `<button type="button" class="goto" data-act="goto" data-type="${c.target.type}" data-to="${esc(c.target.id)}">${ic}<span>${esc(c.text || c.msg)}</span></button>`}</li>`;
  }).join('');
  const { changes, errors, warnings } = report;
  return `<div class="panel-head"><h2>${changes.length ? 'Muudatused' : 'Kuidas toimetada'}</h2>` +
    '<button type="button" class="tb icon close only-narrow" data-act="close" aria-label="Sulge">' + ICON.close + '</button></div>' +
    (errors.length ? `<h3 style="margin-top:0">Vajab parandamist</h3><ul class="list errors">${list(errors, 'alert')}</ul>` : '') +
    (warnings.length ? `<h3${errors.length ? '' : ' style="margin-top:0"'}>Vaata üle</h3><ul class="list">${list(warnings, 'alert')}</ul>` : '') +
    (changes.length ? `${errors.length || warnings.length ? '<h3>Võrreldes avaliku lehega</h3>' : '<p>Võrreldes avaliku lehega:</p>'}<ul class="list">${list(changes)}</ul>`
      : '<ul class="how"><li><b>Muuda:</b> klõpsa inimesel või osakonnal ja paranda andmed siin paneelis.</li>' +
        '<li><b>Paiguta ümber:</b> lohista inimene teise juhi peale. Tema alluvad tulevad kaasa. Kahe rea vahele lohistades muudad järjekorda.</li>' +
        '<li><b>Lisa:</b> vii hiir juhi reale ja vajuta plussi või vali juht ja „Lisa alluv“.</li>' +
        '<li><b>Lõpeta:</b> „Laadi fail alla“ ja saada fail Tarmole.</li></ul>') +
    '<div class="more"><button type="button" class="link" data-act="open-file">Ava fail, mille keegi sulle saatis</button>' +
    (changes.length || errors.length ? '<button type="button" class="link" data-act="reset">Loobu kõigist muudatustest</button>' : '') + '</div>';
}

// Väljade juures olevad teated uuenevad tippimise ajal, väljad ise jäävad puutumata.
function panelHints() {
  const el = $('panel'), show = (key, msg, html) => {
    const h = el.querySelector(`[data-hint="${key}"]`);
    if (!h) return;
    h.hidden = !msg; if (html) h.innerHTML = msg; else h.textContent = msg;
    const input = el.querySelector(`[data-f="${key}"]`);
    if (input) input.setAttribute('aria-invalid', String(!!msg));
  };
  if (selected?.type === 'person') {
    const p = personById(state, selected.id);
    if (!p) return;
    el.querySelector('h2').textContent = personLabel(p);
    show('title', p.title.trim() ? '' : 'Kirjuta ametinimetus.');
    show('email', p.email.trim() && !EMAIL_RE.test(p.email.trim()) ? 'Aadress peab olema kujul nimi@saarioinen.ee.' : '');
    show('count', p.count.trim() && !/^[1-9]\d{0,2}$/.test(p.count.trim()) ? 'Kirjuta täisarv, nt 3.' : '');
    const old = oldEmailOwner(p, base);
    show('old', old ? `See paistab olevat eelmise inimese (${esc(old)}) aadress. <button type="button" class="link" data-act="clear-email">Tühjenda</button>` : '', true);
  } else if (selected?.type === 'dept') {
    const d = deptById(state, selected.id);
    if (!d) return;
    el.querySelector('h2').textContent = d.title || 'Uus osakond';
    const e = report.errors.find(x => x.target.type === 'dept' && x.target.id === d.id);
    show('d-title', e ? (d.title.trim() ? e.msg : 'Kirjuta osakonna nimi.') : '');
  }
}

// ── Ümberpaigutamine ──
// Uus ülemus, osakond ja koht õdede-vendade seas. Alluvad tulevad kaasa; need, kes olid samas osakonnas, vahetavad ka osakonna.
function moveTo(s, id, { boss, dept, ref, after }) {
  const p = personById(s, id), old = p.dept;
  if (dept !== old) {
    const walk = x => childrenOf(s, x.id).filter(c => c.dept === old).forEach(c => { walk(c); c.dept = dept; });
    walk(p); p.dept = dept;
  }
  p.boss = boss;
  s.people.splice(s.people.indexOf(p), 1);
  const i = ref ? s.people.findIndex(x => x.id === ref) + (after ? 1 : 0) : s.people.length;
  s.people.splice(i, 0, p);
}
const siblings = p => state.people.filter(x => x.boss === p.boss && x.dept === p.dept);

function newPerson(boss, dept) {
  const id = `uus:${++newCount}`;
  change(s => s.people.push({ id, boss, dept, title: '', name: '', email: '', count: '', titleNote: '', note: '', keywords: '', isNew: true }));
  selected = { type: 'person', id }; asking = null; lastKey = null;
  refresh(); renderPanel();
  document.querySelector(`.e-row[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  $('panel').querySelector('[data-f="title"]').focus({ preventScroll: true });
}

// ── Nupud ──
const ACTIONS = {
  tab: el => { showTab(el.dataset.tab); renderPanel(); },
  undo: () => step(undoStack, redoStack),
  redo: () => step(redoStack, undoStack),
  changes: () => { select(null); $('panel').dataset.changes = 'on'; renderPanel(); $('panel').scrollTop = 0; },
  close: () => { const id = selected?.id; $('panel').dataset.changes = ''; select(null); if (id) document.querySelector(`[data-id="${CSS.escape(id)}"] .e-main`)?.focus({ preventScroll: true }); },
  goto: el => reveal({ type: el.dataset.type, id: el.dataset.to }),
  select: (el, e) => { hideToast(); select({ type: 'person', id: el.closest('[data-id]').dataset.id }, e.detail === 0); },
  'select-dept': (el, e) => select({ type: 'dept', id: el.closest('[data-dept]').dataset.dept }, e.detail === 0),
  'add-child': el => { const p = personById(state, el.closest('[data-id]')?.dataset.id || selected.id); newPerson(p.id, p.dept); },
  'add-child-head': () => { const d = selected.id; newPerson(deptRoots(state, d)[0].id, d); },
  'add-staff': () => newPerson(ceoOf(state).id, STAFF_ID),
  'add-head': el => newPerson(ceoOf(state).id, el.closest('[data-dept]')?.dataset.dept || selected.id),
  'add-dept': () => {
    const id = `uus:${++newCount}`, color = NEW_COLOURS.find(c => !state.depts.some(d => d.color.toUpperCase() === c)) || '#726E7B';
    change(s => s.depts.push({ id, short: '', title: '', color, isNew: true }));
    select({ type: 'dept', id }, true);
  },
  'dept-up': () => moveDept(-1), 'dept-down': () => moveDept(1),
  'remove-dept': () => { const d = deptById(state, selected.id); change(s => { s.depts = s.depts.filter(x => x.id !== d.id); }); select(null); toast(`Osakond eemaldatud: ${d.title || 'nimeta'}`, true); },
  up: () => nudge(-1), down: () => nudge(1),
  vacate: () => {
    const id = selected.id, was = personById(state, id).name;
    change(s => Object.assign(personById(s, id), { name: '', email: '', note: 'vakantne' }));
    asking = null; renderPanel(); toast(`Koht on vakantne, ${was} eemaldatud`, true);
  },
  'clear-email': () => { change(s => { personById(s, selected.id).email = ''; }); renderPanel(); $('panel').querySelector('[data-f="email"]').focus(); },
  remove: () => { if (childrenOf(state, selected.id).length) { asking = 'remove'; renderPanel(); const a = $('panel').querySelector('.ask'); a.scrollIntoView({ block: 'nearest' }); a.querySelector('button').focus({ preventScroll: true }); } else removePerson('all'); },
  'remove-all': () => removePerson('all'), 'remove-lift': () => removePerson('lift'),
  'cancel-ask': () => { asking = null; renderPanel(); },
  reset: () => { change(s => Object.assign(s, JSON.parse(JSON.stringify(base)))); banner = null; renderBanner(); select(null); renderExtra(); toast('Avatud on avaliku lehe seis', true); },
  'open-file': () => $('file').click(),
  'use-draft': () => { undoStack.push(JSON.stringify(state)); state = savedDraft.state; newCount = savedDraft.newCount || 0; savedDraft = null; banner = null; renderBanner(); refresh(); renderPanel(); renderExtra(); },
  'drop-draft': () => { savedDraft = null; banner = null; renderBanner(); saveDraft(); },
  'close-banner': () => { banner = null; renderBanner(); },
  finish: () => openFinish(),
  download: el => download(el),
  'finish-close': () => $('finish').close(),
  'copy-changes': () => navigator.clipboard.writeText(changesText()).then(() => { $('copied').textContent = 'Kopeeritud'; }, () => { $('copied').textContent = 'Kopeerimine ei õnnestunud'; }),
  'add-contact': el => { change(s => s.contacts.push({ role: el.dataset.role, name: '', email: '' })); renderExtra(); $('view-extra').querySelector(`[data-contact="${state.contacts.length - 1}"]`).focus(); },
  'remove-contact': el => { const c = state.contacts[el.dataset.i]; change(s => s.contacts.splice(+el.dataset.i, 1)); renderExtra(); toast(`Eemaldatud: ${c.name || c.role}`, true); },
  'add-abbr': () => { change(s => s.abbrs.push({ abbr: '', text: '' })); renderExtra(); $('view-extra').querySelector(`[data-abbr="${state.abbrs.length - 1}"]`).focus(); },
  'remove-abbr': el => { const a = state.abbrs[el.dataset.i]; change(s => s.abbrs.splice(+el.dataset.i, 1)); renderExtra(); toast(`Eemaldatud: ${a.abbr || 'lühend'}`, true); },
};

function nudge(dir) {
  const p = personById(state, selected.id), sibs = siblings(p), other = sibs[sibs.indexOf(p) + dir];
  if (!other) return;
  change(s => moveTo(s, p.id, { boss: p.boss, dept: p.dept, ref: other.id, after: dir > 0 }));
  renderPanel();
  focusMoveButton('', dir);
}
// Fookus jääb samale nupule; kui rida jõudis äärde ja nupp kustus, siis teisele.
function focusMoveButton(prefix, dir) {
  const btn = d => $('panel').querySelector(`[data-act="${prefix}${d < 0 ? 'up' : 'down'}"]:not(:disabled)`);
  (btn(dir) || btn(-dir))?.focus();
}
function moveDept(dir) {
  const i = state.depts.findIndex(d => d.id === selected.id);
  change(s => s.depts.splice(i + dir, 0, ...s.depts.splice(i, 1)));
  renderPanel();
  focusMoveButton('dept-', dir);
}
function removePerson(how) {
  const p = personById(state, selected.id), gone = how === 'all' ? descendants(state, p.id) : [];
  change(s => {
    if (how === 'lift') childrenOf(s, p.id).forEach(c => { c.boss = p.boss; });
    const ids = new Set([p.id, ...gone.map(x => x.id)]);
    s.people = s.people.filter(x => !ids.has(x.id));
  });
  selected = null; asking = null; refresh(); renderPanel();
  toast(`Eemaldatud: ${personFull(p)}${gone.length ? ` ja ${gone.length} ${gone.length === 1 ? 'alluv' : 'alluvat'}` : ''}`, true);
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled && state && ACTIONS[el.dataset.act]) ACTIONS[el.dataset.act](el, e);
});

// Paneeli ja jaluse väljad: muudatus jõuab puusse kohe.
document.addEventListener('input', e => {
  const el = e.target, f = el.dataset.f;
  if (el.id === 'search') { doSearch(); return; }
  if (el.dataset.contact !== undefined) { change(s => { s.contacts[+el.dataset.contact][el.dataset.k] = el.value; }, `c${el.dataset.contact}${el.dataset.k}`); return; }
  if (el.dataset.abbr !== undefined) { change(s => { s.abbrs[+el.dataset.abbr][el.dataset.k] = el.value; }, `a${el.dataset.abbr}${el.dataset.k}`); return; }
  if (el.dataset.setting) { change(s => { s.settings[el.dataset.setting] = el.value; }, 's' + el.dataset.setting); return; }
  if (!f || !selected) return;
  const id = selected.id;
  if (f === 'boss') {
    const boss = personById(state, el.value), dept = boss === ceoOf(state) ? personById(state, id).dept : boss.dept;
    change(s => moveTo(s, id, { boss: boss.id, dept })); renderPanel(); $('panel').querySelector('[data-f="boss"]').focus();
  } else if (f === 'dept') {
    change(s => moveTo(s, id, { boss: ceoOf(s).id, dept: el.value })); renderPanel(); $('panel').querySelector('[data-f="dept"]').focus();
  } else if (f.startsWith('d-')) change(s => { deptById(s, id)[f.slice(2)] = f === 'd-color' ? el.value.toUpperCase() : el.value; }, id + f);
  else change(s => { personById(s, id)[f] = el.value; }, id + f);
});

document.addEventListener('keydown', e => {
  if (!state) return;
  const typing = e.target.closest?.('input, textarea, select');
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !typing && !$('finish').open) {
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'y') { e.preventDefault(); (k === 'y' || e.shiftKey) ? ACTIONS.redo() : ACTIONS.undo(); return; }
  }
  if (e.key === 'Escape' && !drag && !$('finish').open) {
    if (e.target.id === 'search') { e.target.value = ''; doSearch(); }
    else if (selected || $('panel').dataset.changes) ACTIONS.close();
  }
  if (e.key === 'Enter' && e.target.id === 'search') doSearch(true);
  if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && tab === 'tree') { e.preventDefault(); $('search').focus(); $('search').select(); }
  if (e.target.role === 'tab' && ['ArrowLeft', 'ArrowRight'].includes(e.key)) { const t = tab === 'tree' ? 'extra' : 'tree'; showTab(t); renderPanel(); $('tab-' + t).focus(); }
});

// ── Lohistamine (hiir: terve rida, puutetundlik ekraan: täpiline sang) ──
let drag = null;
document.addEventListener('pointerdown', e => {
  if (!state || e.button !== 0 || drag) return;
  const row = e.target.closest?.('.e-row');
  if (!row || row.classList.contains('fixed') || e.target.closest('.e-add')) return;
  if (e.pointerType !== 'mouse' && !e.target.closest('.e-grip')) return;
  drag = { id: row.dataset.id, x: e.clientX, y: e.clientY, pointer: e.pointerId, on: false, drop: null };
});
document.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.pointer) return;
  if (!drag.on) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    startDrag();
  }
  e.preventDefault();
  drag.cx = e.clientX; drag.cy = e.clientY;
  updateDrop();
});
document.addEventListener('pointerup', e => { if (drag && e.pointerId === drag.pointer) endDrag(true); });
document.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.pointer) endDrag(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && drag) { e.preventDefault(); endDrag(false); } });
document.addEventListener('dragstart', e => { if (e.target.closest?.('.e-row')) e.preventDefault(); });

function startDrag() {
  drag.on = true;
  drag.below = new Set([drag.id, ...descendants(state, drag.id).map(p => p.id)]);
  document.body.classList.add('dragging');
  getSelection().removeAllRanges();
  drag.below.forEach(id => document.querySelector(`.e-row[data-id="${CSS.escape(id)}"]`)?.classList.add('lifted'));
  $('ghost').hidden = false;
  const tick = () => {   // ekraani servas kerib leht ise edasi
    if (!drag?.on) return;
    const edge = 70, y = drag.cy ?? 200;
    const v = y < edge ? y - edge : y > innerHeight - edge ? y - innerHeight + edge : 0;
    if (v) { scrollBy(0, v / 4); updateDrop(); }
    drag.raf = requestAnimationFrame(tick);
  };
  tick();
}

// Kuhu praegu kukuks: rea keskosa = selle inimese alla, ülemine/alumine serv = tema ette/järele.
function findDrop(x, y) {
  const el = document.elementFromPoint(x, y);
  const p = personById(state, drag.id), kids = drag.below.size > 1;
  const staffDrop = () => kids ? { bad: 'Tegevjuhi kõrval olevatel ametikohtadel ei saa lehel alluvaid olla' }
    : { boss: ceoOf(state).id, dept: STAFF_ID, text: 'tegevjuhi kõrvale', mark: '[data-staff]', cls: 'over' };
  const row = el?.closest('.e-row');
  if (row) {
    const t = personById(state, row.dataset.id), sel = `.e-row[data-id="${CSS.escape(t.id)}"]`;
    if (t.id === drag.id) return null;
    if (drag.below.has(t.id)) return { bad: 'Inimest ei saa viia tema enda alluva alla' };
    if (!t.boss) return staffDrop();
    const r = row.getBoundingClientRect(), k = (y - r.top) / r.height;
    const isRoot = personById(state, t.boss).dept !== t.dept || t.dept === STAFF_ID;
    if (t.dept === STAFF_ID) {
      const s = staffDrop();
      return s.bad ? s : { ...s, ref: t.id, after: k > 0.5, mark: sel, cls: k > 0.5 ? 'after' : 'before' };
    }
    const first = childrenOf(state, t.id).filter(c => c.dept === t.dept && c.id !== drag.id)[0];
    if (k > 0.72 && first) return { boss: t.id, dept: t.dept, ref: first.id, text: `ülemus: ${personLabel(t)}`, mark: sel, cls: 'after' };
    if (!isRoot && (k < 0.28 || k > 0.72)) {
      const boss = personById(state, t.boss), after = k > 0.5;
      return { boss: t.boss, dept: t.dept, ref: t.id, after, mark: sel, cls: after ? 'after' : 'before',
        text: t.boss === p.boss ? `${personLabel(t)}: ${after ? 'järele' : 'ette'}` : `ülemus: ${personLabel(boss)}` };
    }
    return { boss: t.id, dept: t.dept, text: `ülemus: ${personLabel(t)}`, mark: sel, cls: 'into' };
  }
  const card = el?.closest('.dept');
  if (card) {
    const id = card.dataset.dept, head = deptRoots(state, id)[0], mark = `[data-dept="${CSS.escape(id)}"]`;
    if (!head) return { boss: ceoOf(state).id, dept: id, text: `${deptTitle(state, id)}: osakonna juhiks`, mark, cls: 'over' };
    if (drag.below.has(head.id)) return null;
    return { boss: head.id, dept: id, text: `ülemus: ${personLabel(head)}`, mark, cls: 'over' };
  }
  if (el?.closest('.staff, .ceo')) return staffDrop();
  return null;
}
function clearMarks() {
  document.querySelectorAll('.into, .over').forEach(x => x.classList.remove('into', 'over'));
  document.querySelectorAll('.drop-line').forEach(x => x.remove());
}
function updateDrop() {
  const p = personById(state, drag.id), n = drag.below.size - 1, g = $('ghost');
  const d = drag.drop = findDrop(drag.cx, drag.cy);
  g.innerHTML = `${esc(personLabel(p))}${n ? ` + ${n} ${n === 1 ? 'alluv' : 'alluvat'}` : ''}<small>${esc(d ? d.bad || d.text : 'Lohista uue ülemuse peale')}</small>`;
  const w = g.offsetWidth, h = g.offsetHeight;
  g.style.transform = `translate(${Math.min(drag.cx + 16, innerWidth - w - 8)}px, ${Math.min(drag.cy + 18, innerHeight - h - 8)}px)`;
  clearMarks();
  if (!d || d.bad) return;
  const el = document.querySelector(d.mark);
  if (d.cls === 'before' || d.cls === 'after') { const l = document.createElement('i'); l.className = 'drop-line ' + d.cls; el.append(l); }
  else el.classList.add(d.cls);
}
function endDrag(commit) {
  const { on, id, drop, raf } = drag;
  drag = null;
  if (!on) return;
  cancelAnimationFrame(raf);
  // Lohistamise lõpus tulev klõps ei tohi rida valida.
  const eat = e => { e.stopPropagation(); e.preventDefault(); };
  addEventListener('click', eat, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', eat, { capture: true }), 50);
  document.body.classList.remove('dragging');
  clearMarks(); $('ghost').hidden = true;
  document.querySelectorAll('.lifted').forEach(x => x.classList.remove('lifted'));
  if (!commit || !drop) return;
  if (drop.bad) { toast(drop.bad); return; }
  const p = personById(state, id), before = canonical(state);
  const was = p.boss;
  change(s => moveTo(s, id, drop));
  if (canonical(state) === before) { undoStack.pop(); $('undo').disabled = !undoStack.length; return; }
  if (selected) renderPanel();
  const boss = personById(state, drop.boss);
  toast(drop.dept === STAFF_ID ? `${personLabel(p)}: nüüd tegevjuhi kõrval` : was === drop.boss ? `${personLabel(p)}: järjekord muudetud` : `${personLabel(p)}: uus ülemus ${personLabel(boss)}`, true);
}

// ── Jalus ja päis ──
function renderExtra() {
  const byName = new Map(); state.people.forEach(p => { if (p.name && p.email && !byName.has(p.name)) byName.set(p.name, p.email); });
  const names = [...new Set(state.people.flatMap(p => p.name.split(',').map(n => n.trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'et'));
  const del = (act, i, what) => `<button type="button" class="tb icon" data-act="${act}" data-i="${i}" aria-label="Eemalda: ${esc(what)}" title="Eemalda">${ICON.close}</button>`;
  $('view-extra').innerHTML =
    '<div class="sheet"><h2>Töökeskkonna kontaktid</h2><p>Näidatakse lehe jaluses. Kui e-post jääb tühjaks, võetakse see struktuurist sama nime järgi.</p>' +
    `<datalist id="names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>` +
    state.roles.map(role => `<h3>${esc(role)}</h3>` + state.contacts.map((c, i) => c.role !== role ? '' :
      `<div class="line"><input class="in" data-contact="${i}" data-k="name" list="names" value="${esc(c.name)}" placeholder="Nimi" aria-label="${esc(role)}, nimi" autocomplete="off">` +
      `<input class="in" type="email" data-contact="${i}" data-k="email" value="${esc(c.email)}" placeholder="${esc(byName.get(c.name) || 'e-post puudub')}" aria-label="${esc(role)}, e-post" autocomplete="off">${del('remove-contact', i, c.name || role)}</div>`).join('') +
      `<button type="button" class="tb add" data-act="add-contact" data-role="${esc(role)}">${ICON.plus}Lisa</button>`).join('') + '</div>' +
    '<div class="sheet"><h2>Lühendid</h2><p>Kui lühend esineb ametinimetuses, näitab leht selle juures selgitust.</p>' +
    state.abbrs.map((a, i) => `<div class="line abbr"><input class="in" data-abbr="${i}" data-k="abbr" value="${esc(a.abbr)}" placeholder="Lühend" aria-label="Lühend" autocomplete="off">` +
      `<input class="in" data-abbr="${i}" data-k="text" value="${esc(a.text)}" placeholder="Selgitus" aria-label="Selgitus" autocomplete="off">${del('remove-abbr', i, a.abbr || 'lühend')}</div>`).join('') +
    `<button type="button" class="tb add" data-act="add-abbr">${ICON.plus}Lisa lühend</button></div>` +
    '<div class="sheet"><h2>Lehe päis</h2><div class="pair">' +
    `<label class="field"><span>Tekst pealkirja all</span><input class="in" data-setting="subtitle" value="${esc(state.settings.subtitle)}" autocomplete="off"></label>` +
    `<label class="field"><span>Andmete seis</span><input class="in" data-setting="asOf" value="${esc(state.settings.asOf)}" placeholder="nt 01/2027" autocomplete="off"></label></div></div>`;
}

// ── Teated ──
let toastTimer;
function toast(msg, undo) {
  $('toast-text').textContent = msg;
  $('toast-undo').hidden = !undo;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 7000 : 4000);
}
function hideToast() { $('toast').classList.remove('on'); }
function renderBanner() { $('banner').innerHTML = banner ? `<div class="banner${banner.warn ? ' warn' : ''}" role="status"><div>${banner.html}</div>${banner.buttons || '<button type="button" class="tb" data-act="close-banner">Selge</button>'}</div>` : ''; }

// ── Faili allalaadimine ──
const changesText = () => report.changes.map(c => '- ' + c.text).join('\n');
const thisMonth = () => { const d = new Date(); return String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); };

function openFinish() {
  select(null);
  if (report.errors.length) { ACTIONS.changes(); toast(report.errors.length === 1 ? 'Paranda enne üks viga' : `Paranda enne ${report.errors.length} viga`); return; }
  if (!report.changes.length) { toast('Midagi pole muudetud: fail oleks sama, mis avalikul lehel'); return; }
  const asOf = state.settings.asOf !== base.settings.asOf ? state.settings.asOf : thisMonth();
  $('finish').innerHTML = `<h2 id="finish-title">Kontrolli muudatused üle</h2><div class="scroll" tabindex="0" role="group" aria-label="Muudatused"><ul>${report.changes.map(c => `<li>${esc(c.text)}</li>`).join('')}</ul></div>` +
    (report.warnings.length ? `<p><b>Vaata üle:</b> ${report.warnings.map(w => esc(w.msg)).join(' ')}</p>` : '') +
    `<label class="field"><span>Andmete seis lehe päises</span><input class="in" id="asof" value="${esc(asOf)}" autocomplete="off"></label><p class="hint bad" id="finish-error" role="alert"></p>` +
    '<div class="row"><button type="button" class="tb primary" data-act="download">Laadi alla</button><button type="button" class="tb" data-act="finish-close">Tagasi toimetama</button></div>';
  $('finish').showModal();
}

async function download(btn) {
  const asOf = $('asof').value.trim(), out = $('finish-error');
  if (asOf !== state.settings.asOf) { change(s => { s.settings.asOf = asOf; }); renderExtra(); }
  btn.disabled = true; btn.textContent = 'Teen faili…'; out.textContent = '';
  try {
    if (!('CompressionStream' in window)) throw new Error('see brauser on liiga vana. Proovi uuema Edge’i või Chrome’iga');
    const res = await fetch(TEMPLATE_URL, { cache: 'no-cache' });
    if (!res.ok) throw new Error('faili malli ei saanud kätte. Kontrolli internetiühendust');
    const blob = await buildWorkbook(state, await res.arrayBuffer(), baseHash);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'struktuur.xlsx';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    finishDone();
  } catch (err) {
    console.error(err);
    btn.disabled = false; btn.textContent = 'Laadi alla';
    out.textContent = `Faili ei õnnestunud teha: ${err instanceof TypeError ? 'ühendus katkes' : err.message}. Sinu muudatused on alles.`;
  }
}

function finishDone() {
  const mail = state.people.find(p => p.name === RECEIVER)?.email || base.people.find(p => p.name === RECEIVER)?.email || '';
  let body = `Tere!\n\nLisan uue struktuuri faili (struktuur.xlsx).\n\nMuudatused:\n${changesText()}`;
  if (encodeURIComponent(body).length > 1700) body = `Tere!\n\nLisan uue struktuuri faili (struktuur.xlsx). Muudatusi on ${report.changes.length}; nende loendit näeb, kui faili toimetamislehel avada.`;
  const href = `mailto:${mail}?subject=${encodeURIComponent('Struktuuri muudatused')}&body=${encodeURIComponent(body)}`;
  $('finish').innerHTML = '<h2 id="finish-title">Fail on alla laaditud</h2>' +
    `<ol><li>Saada fail <b>struktuur.xlsx</b> Tarmole. Leiad selle oma allalaadimiste kaustast.</li><li>Tarmo laadib selle üles ja mõne minuti pärast on muudatused avalikul lehel.</li></ol>` +
    '<p>Kiri avaneb valmis tekstiga, aga fail tuleb kirjale ise lisada.</p>' +
    `<div class="row"><a class="tb primary" href="${esc(href)}">Kirjuta Tarmole</a><button type="button" class="tb" data-act="copy-changes">Kopeeri muudatuste loend</button><button type="button" class="tb" data-act="finish-close">Sulge</button></div>` +
    '<p class="hint" id="copied" role="status"></p>';
}

// ── Avamine ──
$('file').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const buf = await file.arrayBuffer(), got = importState(await readWorkbook(buf)), from = await readBaseHash(buf);
    undoStack.push(JSON.stringify(state)); redoStack = []; lastKey = null;
    state = got.state; selected = null; savedDraft = null;
    const stale = from && from !== baseHash;
    banner = { warn: stale || got.notes.length > 0, html: `<b>Avatud fail: ${esc(file.name)}.</b> ` +
      (stale ? 'See on tehtud vanema versiooni põhjal kui praegu avalikul lehel. Vaata muudatuste loend hoolega üle: fail võib vahepeal tehtud muudatusi tagasi võtta.' : 'Muudatuste loend näitab, mille poolest see avalikust lehest erineb.') +
      (got.notes.length ? `<ul>${got.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '') };
    hideToast(); renderBanner(); refresh(); renderExtra(); ACTIONS.changes(); scrollTo(0, 0);
  } catch (err) {
    console.error(err);
    toast(`Faili ei saanud avada: ${err.message}`);
  }
});

(async function init() {
  const view = $('view-tree');
  try {
    const res = await fetch(DATA_URL, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`andmefaili ei leitud (HTTP ${res.status}).`);
    const got = importState(await readWorkbook(await res.arrayBuffer()));
    base = got.state; baseHash = stateHash(base);
    state = JSON.parse(JSON.stringify(base));
    const draft = loadDraft();
    if (draft && (diffStates(base, draft.state).changes.length || checkState(draft.state).errors.length)) {
      const when = new Date(draft.at).toLocaleString('et-EE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
      if (draft.baseHash === baseHash) {
        state = draft.state; newCount = draft.newCount || 0;
        banner = { html: `<b>Jätkad pooleliolevat tööd</b> (${when}). Muudatused on alles ainult selles brauseris, kuni faili alla laadid.` };
      } else {
        savedDraft = draft;
        banner = { warn: true, html: `<b>Sul on pooleliolev töö (${when}), aga avalik leht on vahepeal uuenenud.</b> Praegu näed uut avalikku seisu. Kui jätkad vana tööd, kontrolli muudatuste loendist, et see vahepealseid muudatusi tagasi ei võtaks.`,
          buttons: '<button type="button" class="tb" data-act="use-draft">Jätka vana tööd</button><button type="button" class="tb" data-act="drop-draft">Alusta uuest seisust</button>' };
      }
    }
    if (got.notes.length && !banner) banner = { warn: true, html: `<b>Avalikus failis oli vigu, need on siin parandatud:</b><ul>${got.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` };
    renderBanner(); refresh(); renderPanel(); renderExtra();
  } catch (err) {
    console.error(err);
    state = null;
    view.innerHTML = `<p class="loading">Struktuuri ei õnnestunud laadida: ${esc(err instanceof TypeError ? 'brauser ei saanud andmefaili kätte.' : err.message)} Kontrolli internetiühendust ja laadi leht uuesti.</p>`;
  }
})();
