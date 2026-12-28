// Toimetamislehe andmeosa: Exceli failist seis, seisust Exceli fail, kahe seisu võrdlus ja vigade kontroll.
//
// Seis (state):
//   people:   [{ id, boss, dept, title, name, email, count, titleNote, note, keywords, isNew? }]  järjekord = järjekord lehel
//   depts:    [{ id, short, title, color, isNew? }]
//   contacts: [{ role, name, email }], abbrs: [{ abbr, text }], roles: [..]
//   settings: { subtitle, asOf }, staffColor
// Tegevjuht on ainus, kellel boss = ''. dept on osakonna id või STAFF_ID (tegevjuht ja staabirollid).

const STAFF_ID = 'juhtkond';
const DEFAULT_ROLES = ['Töökeskkonnaspetsialist', 'Töökeskkonnavolinikud', 'Esmaabiandjad'];
const LIMITS = { people: 400, depts: 59, contacts: 60, abbrs: 60 };   // mallis valmis vormindatud ridu
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const slugify = s => fold(String(s || '')).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function uniqueId(base, used) {
  const b = base || 'koht';
  let id = b;
  for (let i = 2; used.has(id); i++) id = `${b}-${i}`;
  used.add(id);
  return id;
}

// ── Failist seis. Vigaseid ridu ei visata ära: need pannakse mõistlikku kohta ja sellest antakse teada (notes). ──
function importState(sheets) {
  const notes = [];
  const sheet = name => {
    const rows = sheets[name.toLowerCase()];
    if (!rows) throw new Error(`Failis puudub leht „${name}“. Kas see on ikka struktuuri fail?`);
    return table(rows);
  };
  const rows = sheet('Struktuur');

  const deptIds = new Set([STAFF_ID]), deptByKey = new Map([[STAFF_ID, STAFF_ID]]);
  const depts = [];
  let staffColor = '#F97316';
  sheet('Osakonnad').forEach(d => {
    const short = d['lühinimi'] || '', title = d['pealkiri'] || d['nimi'] || '';
    const color = /^#[0-9a-f]{6}$/i.test(d['värv']) ? d['värv'].toUpperCase() : '';
    let id = (d['id'] || '').toLowerCase();
    if (id === STAFF_ID) {
      [short, title].forEach(k => k && deptByKey.set(k.toLowerCase(), STAFF_ID));
      if (color) staffColor = color;
      return;
    }
    if (!title && !d['värv']) return;   // eemaldatud osakond
    if (!title && !short) return;
    id = uniqueId(slugify(id || short || title), deptIds);
    depts.push({ id, short: short || title, title: title || short, color: color || '#726E7B' });
    [short, title].forEach(k => { if (k && !deptByKey.has(k.toLowerCase())) deptByKey.set(k.toLowerCase(), id); });
  });

  const used = new Set(rows.map(r => r['id']).filter(id => id && !/^koht-\d+$/.test(id)));
  const rename = new Map(), seen = new Set();
  const label = r => [r['nimi'], r['amet']].filter(Boolean).join(', ') || `rida ${r._row}`;
  const people = rows.map(r => {
    let id = r['id'] || '';
    if (/^koht-\d+$/.test(id)) {
      // Exceli automaatne kood sõltub rea numbrist; siin read liiguvad, seega saab koht püsiva koodi ameti järgi.
      const fresh = uniqueId(slugify(r['amet']), used);
      rename.set(id, fresh); id = fresh;
    } else if (!id || seen.has(id)) {
      if (id) notes.push(`„${label(r)}“: sama kood oli kahel real, see koht sai uue koodi.`);
      id = uniqueId(slugify(r['amet']), used);
    }
    seen.add(id);
    return {
      id, boss: r['ülemus'] || '', dept: deptByKey.get((r['osakond'] || '').toLowerCase()) || '',
      title: r['amet'] || '', name: r['nimi'] || '', email: r['e-post'] || '', count: r['arv'] || '',
      titleNote: r['ameti märkus'] || '', note: r['märkus'] || '', keywords: r['otsingusõnad'] || '', _label: label(r),
    };
  });
  people.forEach(p => { if (rename.has(p.boss)) p.boss = rename.get(p.boss); });

  const byId = new Map(people.map(p => [p.id, p]));
  const roots = people.filter(p => !p.boss);
  const ceo = roots.find(p => p.dept === STAFF_ID) || roots[0];
  if (!ceo) throw new Error('Failis pole tegevjuhti: ühel real peab Ülemus olema tühi.');
  ceo.dept = STAFF_ID;
  const headOf = dept => people.find(p => p.dept === dept && p.boss === ceo.id);
  people.forEach(p => {
    if (p === ceo) return;
    if (!byId.has(p.boss)) {
      const head = p.dept && p.dept !== STAFF_ID ? headOf(p.dept) : null;
      p.boss = head && head !== p ? head.id : ceo.id;
      notes.push(`„${p._label}“: ülemus puudus, uueks ülemuseks sai ${byId.get(p.boss).name || byId.get(p.boss).title}.`);
    }
    const chain = new Set([p.id]);
    for (let q = byId.get(p.boss); q; q = byId.get(q.boss)) {
      if (chain.has(q.id)) { p.boss = ceo.id; notes.push(`„${p._label}“: ülemuste ahel oli ringis, uueks ülemuseks sai ${ceo.name || ceo.title}.`); break; }
      chain.add(q.id);
    }
  });
  people.forEach(p => {
    if (p === ceo) return;
    const boss = byId.get(p.boss);
    const badStaff = p.dept === STAFF_ID && boss !== ceo;   // staabiroll saab alluda ainult tegevjuhile
    if (!p.dept || badStaff) {
      p.dept = boss.dept && boss.dept !== STAFF_ID ? boss.dept : (depts[0] ? depts[0].id : STAFF_ID);
      const d = depts.find(x => x.id === p.dept);
      notes.push(`„${p._label}“: osakond puudus või ei sobinud, uueks osakonnaks sai ${d ? d.title : 'juhtkond'}.`);
    }
  });
  people.forEach(p => { delete p._label; });

  const contacts = sheet('Töökeskkond').filter(c => c['roll'] || c['nimi'])
    .map(c => ({ role: c['roll'] || DEFAULT_ROLES[0], name: c['nimi'] || '', email: c['e-post'] || '' }));
  const settings = { subtitle: '', asOf: '' };
  sheet('Seaded').forEach(s => {
    const k = (s['seade'] || '').toLowerCase();
    if (k === 'alapealkiri') settings.subtitle = s['väärtus'] || '';
    if (k === 'andmete seis') settings.asOf = monthText(s['väärtus'] || '');
  });
  const state = {
    people, depts, staffColor, contacts, settings,
    abbrs: sheet('Lühendid').map(a => ({ abbr: a['lühend'] || '', text: a['selgitus'] || '' })),
    roles: [...new Set([...DEFAULT_ROLES, ...contacts.map(c => c.role)])],
  };
  return { state, notes };
}

// ── Puu abilised ──
const childrenOf = (s, id) => s.people.filter(p => p.boss === id);
const personById = (s, id) => s.people.find(p => p.id === id);
const ceoOf = s => s.people.find(p => !p.boss);
const deptById = (s, id) => s.depts.find(d => d.id === id);
const deptTitle = (s, id) => id === STAFF_ID ? 'Juhtkond' : (deptById(s, id)?.title || 'Nimeta osakond');
// Osakonna ülemine tase: read, mille ülemus on väljaspool osakonda (tavaliselt osakonna juht).
const deptRoots = (s, id) => s.people.filter(p => p.dept === id && p.boss && personById(s, p.boss)?.dept !== id);
const staffOf = s => s.people.filter(p => p.dept === STAFF_ID && p.boss);

function descendants(s, id) {
  const out = [];
  const walk = x => childrenOf(s, x).forEach(c => { out.push(c); walk(c.id); });
  walk(id);
  return out;
}

const personLabel = p => p.name || p.title || 'nimeta ametikoht';
const personFull = p => [p.name, p.title].filter(Boolean).join(', ') || 'nimeta ametikoht';

// ── Lõplik kuju: püsivad koodid uutele ridadele, read puu järjekorras. ──
function finalise(s) {
  const f = JSON.parse(JSON.stringify(s));
  const deptIds = new Set([STAFF_ID, ...f.depts.filter(d => !d.isNew).map(d => d.id)]);
  const shorts = new Set(['juhtkond', ...f.depts.filter(d => !d.isNew).map(d => d.short.toLowerCase())]);
  const deptMap = new Map([[STAFF_ID, STAFF_ID]]);
  f.depts.forEach(d => {
    const old = d.id;
    if (d.isNew) {
      const base = d.title.replace(/osakond$/i, '').trim() || d.title.trim();
      d.short = base;
      for (let i = 2; shorts.has(d.short.toLowerCase()); i++) d.short = `${base} ${i}`;
      shorts.add(d.short.toLowerCase());
      d.id = uniqueId(slugify(d.short) || 'osakond', deptIds);
      delete d.isNew;
    }
    deptMap.set(old, d.id);
  });
  const ids = new Set(f.people.filter(p => !p.isNew).map(p => p.id)), idMap = new Map();
  f.people.forEach(p => {
    const old = p.id;
    if (p.isNew) { p.id = uniqueId(slugify(p.title), ids); delete p.isNew; }
    idMap.set(old, p.id);
  });
  f.people.forEach(p => { p.boss = p.boss && idMap.get(p.boss); p.dept = deptMap.get(p.dept); });

  const ordered = [];
  const walk = (p, dept) => { ordered.push(p); childrenOf(f, p.id).filter(c => c.dept === dept).forEach(c => walk(c, dept)); };
  ordered.push(ceoOf(f), ...staffOf(f));
  f.depts.forEach(d => deptRoots(f, d.id).forEach(p => walk(p, d.id)));
  f.people = ordered;
  return f;
}

// Seisu tekst võrdlemiseks: sama sisu annab alati sama teksti, sõltumata sellest, kust see pärineb.
const PERSON_KEYS = ['id', 'boss', 'dept', 'title', 'name', 'email', 'count', 'titleNote', 'note', 'keywords'];
function canonical(s) {
  const f = finalise(s);
  const t = v => String(v ?? '').trim();
  return JSON.stringify([
    f.people.map(p => PERSON_KEYS.map(k => t(p[k]))),
    f.depts.map(d => [d.id, d.short, d.title, d.color.toUpperCase()].map(t)), f.staffColor.toUpperCase(),
    f.roles.flatMap(r => f.contacts.filter(c => c.role === r)).map(c => [c.role, c.name, c.email].map(t)),
    f.abbrs.map(a => [a.abbr, a.text].map(t)), t(f.settings.subtitle), t(f.settings.asOf),
  ]);
}
function stateHash(s) {
  let a = 0x811c9dc5, b = 0x1000193;
  for (const ch of canonical(s)) {
    const c = ch.codePointAt(0);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b + c, 0x85ebca6b) >>> 0; b ^= b >>> 13;
  }
  return a.toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

// ── Vead (fail ei lähe välja) ja hoiatused (tasub üle vaadata). target: { type, id } viib õige rea juurde. ──
function checkState(s, base) {
  const errors = [], warnings = [];
  const err = (msg, type, id) => errors.push({ msg, target: { type, id } });
  const warn = (msg, type, id) => warnings.push({ msg, target: { type, id } });
  s.people.forEach(p => {
    const at = p.name ? `„${p.name}“` : `koht osakonnas ${deptTitle(s, p.dept)}`;
    if (!p.title.trim()) err(`Amet puudub: ${at}.`, 'person', p.id);
    if (p.email.trim() && !EMAIL_RE.test(p.email.trim())) err(`E-post pole õige: ${personLabel(p)} („${p.email}“).`, 'person', p.id);
    if (p.count.trim() && !/^[1-9]\d{0,2}$/.test(p.count.trim())) err(`Inimeste arv peab olema täisarv 1–999: ${personLabel(p)}.`, 'person', p.id);
    if (oldEmailOwner(p, base)) warn(`E-post paistab olevat eelmise inimese oma: ${p.name || p.title} (${p.email}).`, 'person', p.id);
  });
  const titles = new Map();
  s.depts.forEach(d => {
    const t = d.title.trim().toLowerCase();
    if (!t) err('Osakonna nimi puudub.', 'dept', d.id);
    else if (titles.has(t) || t === STAFF_ID) err(`Sama nimega osakond on juba olemas: ${d.title}.`, 'dept', d.id);
    titles.set(t, d);
    if (t && !s.people.some(p => p.dept === d.id)) warn(`Osakonnas ${d.title} pole ühtegi ametikohta. Avalikul lehel seda ei näidata.`, 'dept', d.id);
  });
  s.contacts.forEach((c, i) => {
    if (!c.name.trim()) err(`Kontakti nimi puudub: ${c.role}.`, 'contact', i);
    if (c.email.trim() && !EMAIL_RE.test(c.email.trim())) err(`E-post pole õige: ${c.name || c.role} („${c.email}“).`, 'contact', i);
  });
  const abbrs = new Set();
  s.abbrs.forEach((a, i) => {
    const k = a.abbr.trim().toLowerCase();
    if (!k || !a.text.trim()) err(`Lühendil on vaja nii lühendit kui ka selgitust${a.abbr || a.text ? `: ${a.abbr || a.text}` : ''}.`, 'abbr', i);
    else if (abbrs.has(k)) err(`Lühend ${a.abbr} on loendis kaks korda.`, 'abbr', i);
    abbrs.add(k);
  });
  const over = [['people', s.people, 'ametikohta'], ['depts', s.depts, 'osakonda'], ['contacts', s.contacts, 'kontakti'], ['abbrs', s.abbrs, 'lühendit']];
  over.forEach(([k, list, what]) => { if (list.length > LIMITS[k]) err(`Faili mahub kuni ${LIMITS[k]} ${what}, praegu on ${list.length}.`, 'none'); });

  if (base) {
    const names = st => { const m = new Map(); st.people.forEach(p => p.name.split(',').map(n => n.trim()).filter(Boolean).forEach(n => m.set(n, (m.get(n) || 0) + 1))); return m; };
    const now = names(s), was = names(base);
    now.forEach((n, name) => {
      if (n > 1 && (was.get(name) || 0) < n) warn(`${name} on ${n} ametikohal. Kui ta vahetas kohta, tühjenda vana koht.`, 'person', s.people.filter(p => p.name.includes(name)).pop().id);
    });
    s.contacts.forEach((c, i) => {
      if (c.name && was.has(c.name) && !now.has(c.name)) warn(`${c.name} pole enam struktuuris, aga on jaluses (${c.role}).`, 'contact', i);
    });
  }
  return { errors, warnings };
}

// Nimi vahetus, aga e-post jäi eelmise inimese nimega aadressiks.
function oldEmailOwner(p, base) {
  const b = base && personById(base, p.id);
  if (!b || !b.name || !p.email || b.email !== p.email || fold(b.name) === fold(p.name)) return '';
  const last = fold(b.name.split(',')[0].trim().split(/\s+/).pop());
  const nowLast = p.name ? fold(p.name.trim().split(/\s+/).pop()) : '';
  const local = fold(p.email.split('@')[0]);
  return last.length > 2 && local.includes(last) && last !== nowLast ? b.name : '';
}

// ── Muudatuste loend: praegune seis võrreldes avaliku lehega. ──
const FIELD_LABELS = { title: 'amet', name: 'nimi', email: 'e-post', note: 'märkus', count: 'arv', titleNote: 'ameti märkus', keywords: 'otsingusõnad' };
function diffStates(base, cur) {
  const changes = [], tags = new Map();
  const add = (kind, text, type, id) => changes.push({ kind, text, target: { type, id } });
  const t = v => String(v ?? '').trim();
  const q = v => t(v) ? `„${t(v)}“` : 'tühi';

  const deptPair = new Map(), basePair = new Map();   // praegune id → vana id ja vastupidi
  cur.depts.forEach(d => {
    const b = deptById(base, d.id) || (d.isNew && base.depts.find(x => t(x.title) === t(d.title) && !deptById(cur, x.id)));
    if (b) { deptPair.set(d.id, b.id); basePair.set(b.id, d.id); }
  });
  deptPair.set(STAFF_ID, STAFF_ID);
  const pair = new Map(), taken = new Set();
  cur.people.forEach(p => { if (personById(base, p.id)) { pair.set(p.id, p.id); taken.add(p.id); } });
  cur.people.forEach(p => {
    if (pair.has(p.id)) return;
    const b = base.people.find(x => !taken.has(x.id) && t(x.title) === t(p.title) && t(x.name) === t(p.name) && !personById(cur, x.id));
    if (b) { pair.set(p.id, b.id); taken.add(b.id); }
  });

  cur.depts.forEach(d => {
    const b = deptPair.has(d.id) && deptById(base, deptPair.get(d.id));
    if (!b) { add('uus', `Uus osakond: ${d.title || 'nimeta'}`, 'dept', d.id); return; }
    if (t(b.title) !== t(d.title)) add('muudetud', `Osakonna nimi: ${q(b.title)} → ${q(d.title)}`, 'dept', d.id);
    if (b.color.toUpperCase() !== d.color.toUpperCase()) add('muudetud', `${d.title}: värv muudetud`, 'dept', d.id);
  });
  base.depts.forEach(b => { if (!basePair.has(b.id)) add('eemaldatud', `Osakond eemaldatud: ${b.title}`, 'none'); });
  const order = cur.depts.filter(d => deptPair.has(d.id)).map(d => deptPair.get(d.id)).join();
  if (order !== base.depts.filter(b => basePair.has(b.id)).map(b => b.id).join()) add('liikunud', 'Osakondade järjekord muutus', 'none');

  cur.people.forEach(p => {
    const boss = p.boss && personById(cur, p.boss);
    const b = pair.has(p.id) && personById(base, pair.get(p.id));
    if (!b) {
      tags.set(p.id, 'uus');
      add('uus', `Uus ametikoht: ${personFull(p)}${boss ? ` (ülemus ${personLabel(boss)})` : ''}`, 'person', p.id);
      return;
    }
    const edits = Object.keys(FIELD_LABELS).filter(k => t(b[k]) !== t(p[k]));
    if (edits.length) {
      tags.set(p.id, 'muudetud');
      const who = edits.includes('name') ? (p.title || b.title) : (p.name || p.title || b.title);
      add('muudetud', `${who}: ${edits.map(k => `${FIELD_LABELS[k]} ${q(b[k])} → ${q(p[k])}`).join('; ')}`, 'person', p.id);
    }
    const bossMoved = (p.boss ? pair.get(p.boss) || '?' : '') !== b.boss;
    const deptMoved = deptPair.get(p.dept) !== b.dept;
    if (bossMoved || (deptMoved && (!boss || boss === ceoOf(cur)))) {   // koos ülemusega kaasa liikunuid eraldi ei loetleta
      tags.set(p.id, tags.get(p.id) || 'liikunud');
      const was = b.boss && personById(base, b.boss);
      const parts = [];
      if (bossMoved) parts.push(`ülemus ${was ? personLabel(was) : 'puudus'} → ${boss ? personLabel(boss) : 'puudub'}`);
      if (deptMoved) parts.push(`osakond ${deptTitle(base, b.dept)} → ${deptTitle(cur, p.dept)}`);
      add('liikunud', `${personFull(p)}: ${parts.join(', ')}`, 'person', p.id);
    }
  });
  base.people.forEach(b => { if (!taken.has(b.id)) add('eemaldatud', `Ametikoht eemaldatud: ${personFull(b)}`, 'none'); });

  // Õdede-vendade järjekord: võrreldakse ainult neid, kes on mõlemas samas rühmas.
  const groups = (st, key) => { const m = new Map(); st.people.forEach(p => { const k = key(p); if (!m.has(k)) m.set(k, []); m.get(k).push(p); }); return m; };
  const was = groups(base, p => p.boss + '|' + p.dept);
  groups(cur, p => (pair.get(p.boss) || '') + '|' + deptPair.get(p.dept)).forEach((list, k) => {
    const a = list.map(p => pair.get(p.id)).filter(Boolean), old = (was.get(k) || []).map(p => p.id);
    if (a.filter(x => old.includes(x)).join() === old.filter(x => a.includes(x)).join()) return;
    const boss = personById(cur, list[0].boss);
    add('liikunud', `Järjekord muutus: ${boss ? personLabel(boss) : 'ülemine tase'}, alluvad`, boss ? 'person' : 'none', boss && boss.id);
  });

  const cKey = c => t(c.role) + '|' + t(c.name).toLowerCase();
  cur.contacts.forEach((c, i) => {
    const b = base.contacts.find(x => cKey(x) === cKey(c));
    if (!b) add('uus', `${c.role}: lisatud ${c.name || 'nimeta'}`, 'contact', i);
    else if (t(b.email) !== t(c.email)) add('muudetud', `${c.name} (${c.role}): e-post ${q(b.email)} → ${q(c.email)}`, 'contact', i);
  });
  base.contacts.forEach(b => { if (!cur.contacts.some(x => cKey(x) === cKey(b))) add('eemaldatud', `${b.role}: eemaldatud ${b.name}`, 'none'); });
  cur.abbrs.forEach((a, i) => {
    const b = base.abbrs.find(x => t(x.abbr) === t(a.abbr));
    if (!b) add('uus', `Uus lühend: ${a.abbr || 'nimeta'}`, 'abbr', i);
    else if (t(b.text) !== t(a.text)) add('muudetud', `Lühend ${a.abbr}: ${q(b.text)} → ${q(a.text)}`, 'abbr', i);
  });
  base.abbrs.forEach(b => { if (!cur.abbrs.some(x => t(x.abbr) === t(b.abbr))) add('eemaldatud', `Lühend eemaldatud: ${b.abbr}`, 'none'); });
  if (t(base.settings.subtitle) !== t(cur.settings.subtitle)) add('muudetud', `Päise tekst: ${q(base.settings.subtitle)} → ${q(cur.settings.subtitle)}`, 'setting', 'subtitle');
  if (t(base.settings.asOf) !== t(cur.settings.asOf)) add('muudetud', `Andmete seis: ${q(base.settings.asOf)} → ${q(cur.settings.asOf)}`, 'setting', 'asOf');
  return { changes, tags };
}

// ── Seisust Exceli fail: andmed kirjutatakse malli (mall.xlsx), kus on kaitse, rippmenüüd ja kontrollvalemid. ──
const XLSX_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function sheetWriter(doc) {
  const cells = new Map([...doc.getElementsByTagName('c')].map(c => [c.getAttribute('r'), c]));
  const el = (name, text) => { const e = doc.createElementNS(XLSX_NS, name); if (text !== undefined) e.textContent = text; return e; };
  return {
    style: ref => cells.get(ref).getAttribute('s'),
    set(ref, value, style) {
      const c = cells.get(ref);
      if (!c) throw new Error(`Mallis puudub lahter ${ref}.`);
      c.replaceChildren();
      c.removeAttribute('t');
      if (style !== undefined) c.setAttribute('s', style);
      if (value === '' || value == null) return;
      if (typeof value === 'number') { c.append(el('v', String(value))); return; }
      c.setAttribute('t', 'inlineStr');
      const is = el('is'), t = el('t', value);
      t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
      is.append(t); c.append(is);
    },
  };
}

// Värvilahtri stiil: malli värvilahtri koopia uue taustavärviga.
function colourStyles(doc, baseStyle) {
  const fills = doc.getElementsByTagName('fills')[0], xfs = doc.getElementsByTagName('cellXfs')[0], made = new Map();
  return hex => {
    if (made.has(hex)) return made.get(hex);
    const el = (name, attrs) => { const e = doc.createElementNS(XLSX_NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
    const fill = el('fill'), pat = el('patternFill', { patternType: 'solid' });
    pat.append(el('fgColor', { rgb: 'FF' + hex.slice(1).toUpperCase() }));
    fill.append(pat); fills.append(fill);
    fills.setAttribute('count', fills.children.length);
    const xf = xfs.children[+baseStyle].cloneNode(true);
    xf.setAttribute('fillId', fills.children.length - 1); xf.setAttribute('applyFill', '1');
    xfs.append(xf);
    xfs.setAttribute('count', xfs.children.length);
    made.set(hex, String(xfs.children.length - 1));
    return made.get(hex);
  };
}

async function buildWorkbook(state, templateBuf, baseHash) {
  const f = finalise(state);
  const tidy = v => String(v ?? '').trim();
  const read = await unzip(templateBuf), paths = await sheetPaths(read);
  const docs = {};
  const open = async path => docs[path] || (docs[path] = xml(await read(path)));
  const writer = async name => sheetWriter(await open(paths[name.toLowerCase()]));

  const wo = await writer('Osakonnad');
  const locked = wo.style('C2'), colourCell = colourStyles(await open('xl/styles.xml'), wo.style('E2'));
  wo.set('E2', f.staffColor, colourCell(f.staffColor));
  f.depts.forEach((d, i) => {
    const r = i + 3;
    wo.set('B' + r, d.id); wo.set('C' + r, tidy(d.short), locked);
    wo.set('D' + r, tidy(d.title)); wo.set('E' + r, d.color.toUpperCase(), colourCell(d.color));
  });
  const shortOf = new Map([[STAFF_ID, 'Juhtkond'], ...f.depts.map(d => [d.id, tidy(d.short)])]);

  const ws = await writer('Struktuur');
  f.people.forEach((p, i) => {
    const r = i + 5;
    const row = { B: p.id, C: p.boss, E: shortOf.get(p.dept), F: p.title, G: p.name, H: p.email, J: p.titleNote, K: p.note, L: p.keywords };
    for (const c in row) ws.set(c + r, tidy(row[c]));
    ws.set('I' + r, tidy(p.count) ? Number(p.count) : '');
  });
  const wl = await writer('Lühendid');
  f.abbrs.forEach((a, i) => { wl.set('B' + (i + 2), tidy(a.abbr)); wl.set('C' + (i + 2), tidy(a.text)); });
  const wt = await writer('Töökeskkond');
  f.roles.flatMap(r => f.contacts.filter(c => c.role === r)).forEach((c, i) => {
    wt.set('B' + (i + 2), tidy(c.role)); wt.set('C' + (i + 2), tidy(c.name)); wt.set('D' + (i + 2), tidy(c.email));
  });
  const wse = await writer('Seaded');
  wse.set('B2', tidy(f.settings.subtitle)); wse.set('B3', tidy(f.settings.asOf));

  // Millise avaliku versiooni põhjal fail tehti: avamisel saab hoiatada, kui avalik leht on vahepeal muutunud.
  const core = await open('docProps/core.xml'), DC = 'http://purl.org/dc/elements/1.1/';
  const desc = core.createElementNS(DC, 'dc:description');
  desc.textContent = 'alus:' + baseHash;
  core.documentElement.append(desc);

  const enc = new TextEncoder(), out = [];
  for (const name of read.names) {
    const data = docs[name]
      ? enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + new XMLSerializer().serializeToString(docs[name].documentElement))
      : await read.bytes(name);
    out.push([name, data]);
  }
  const blob = await zip(out);

  // Kontroll: loe valmis fail tagasi. Välja läheb ainult fail, mille avalik leht vigadeta ja muutusteta avab.
  const sheets = await readWorkbook(await blob.arrayBuffer());
  const problems = buildModel(sheets).errors;
  if (problems.length) throw new Error('Valmis fail ei läbinud kontrolli: ' + problems[0]);
  if (canonical(importState(sheets).state) !== canonical(state)) throw new Error('Valmis fail ei vasta toimetatud seisule.');
  return blob;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(data) {
  let c = 0xFFFFFFFF;
  for (const b of data) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function zip(files) {
  const enc = new TextEncoder(), body = [], central = [];
  let offset = 0, centralSize = 0;
  for (const [name, data] of files) {
    const n = enc.encode(name);
    const packed = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    // Ühine osa kohalikus ja keskkataloogi päises: versioon, lipud, pakkimisviis, kellaaeg, kuupäev (1980-01-01), CRC, suurused, nime pikkus.
    const common = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x0800], [4, 8], [6, 0], [8, 0x21]].forEach(([p, v]) => common.setUint16(p, v, true));
    common.setUint32(10, crc32(data), true); common.setUint32(14, packed.length, true); common.setUint32(18, data.length, true);
    common.setUint16(22, n.length, true); common.setUint16(24, 0, true);
    body.push(new Uint8Array([0x50, 0x4b, 3, 4]), common, n, packed);
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, offset, true);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), common, tail, n);
    offset += 30 + n.length + packed.length;
    centralSize += 46 + n.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  return new Blob([...body, ...central, end], { type: XLSX_TYPE });
}

// Faili sisse kirjutatud alusversioon (kui fail on tehtud toimetamislehel).
async function readBaseHash(buf) {
  const core = await (await unzip(buf))('docProps/core.xml');
  return (core && core.match(/alus:([0-9a-f]{16})/) || [])[1] || '';
}
