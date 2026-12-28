// Avaliku lehe ja toimetamislehe (toimeta/) ühine osa: otsingu võrdlus ning Exceli faili lugemine ja kontroll.

// Väiketähed ja ilma täppideta: "Kõiv" ja "koiv" on sama.
function fold(str) {
  return str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Iga otsingusõna peab sobima mõne sõna algusega või, kui otsingusõnas on vähemalt 4 tähte,
// liitsõna järelosaga: "juht" leiab "Müügijuht", aga "aivo" ei leia "Raivo".
function matches(haystack, tokens) {
  const words = haystack.split(/[^\p{L}\p{N}]+/u);
  return tokens.every(t => words.some(w => w.startsWith(t) || (t.length >= 4 && w.indexOf(t, 3) !== -1)));
}

// Andmefaili asukoht GitHubis.
const GH_OWNER = 'TarmoKouhkna', GH_REPO = 'mamma-org_struct', GH_BRANCH = 'main', GH_PATH = 'andmed/struktuur.xlsx';
const GH_API = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}`;

// Avalik andmefail. Veebilehe koopia (copyUrl) võib GitHubi vahemälu tõttu olla kuni 10 minutit vana, seega küsitakse
// fail kõigepealt otse hoidlast, kus see on värske umbes minutiga. Ilma sisselogimiseta lubab GitHub nii küsida 60 korda
// tunnis ühe internetiühenduse kohta; kui piir on täis või vastust kiiresti ei tule, sobib koopia. Muudel aadressidel
// (kohalik proovimine) kasutatakse ainult koopiat.
async function fetchData(copyUrl) {
  const copy = fetch(copyUrl, { cache: 'no-cache' });   // kohe teele, et hoidla ootamine lehte ei aeglustaks
  copy.catch(() => {});
  if (location.hostname === `${GH_OWNER.toLowerCase()}.github.io`) {
    try {
      const res = await fetch(`${GH_API}/contents/${GH_PATH}?ref=${GH_BRANCH}`, {
        headers: { Accept: 'application/vnd.github.raw+json' }, referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(2500),
      });
      const buf = res.ok ? await res.arrayBuffer() : null;
      if (buf && buf.byteLength > 4 && new DataView(buf).getUint32(0) === 0x504b0304) return buf;   // xlsx on zip-fail
    } catch (e) { /* koopia on olemas */ }
  }
  const res = await copy;
  if (!res.ok) throw new Error(`Faili ${GH_PATH} ei leitud (HTTP ${res.status}).`);
  return res.arrayBuffer();
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Minimaalne zip-lugeja: keskkataloogist failid, pakitud failid lahti DecompressionStream'iga.
async function unzip(buf) {
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Fail ei ole Exceli (xlsx) fail.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = {};
  for (let i = 0; i < count; i++) {
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true);
    files[dec.decode(new Uint8Array(buf, p + 46, nameLen))] = {
      method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), offset: dv.getUint32(p + 42, true),
    };
    p += 46 + nameLen + extraLen + commentLen;
  }
  const bytes = async name => {
    const f = files[name];
    if (!f) return null;
    const start = f.offset + 30 + dv.getUint16(f.offset + 26, true) + dv.getUint16(f.offset + 28, true);
    const data = new Uint8Array(buf, start, f.size);
    if (f.method === 0) return data;
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };
  const read = async name => { const b = await bytes(name); return b && dec.decode(b); };
  read.names = Object.keys(files);
  read.bytes = bytes;
  return read;
}

function xml(text) { return new DOMParser().parseFromString(text, 'application/xml'); }

function colIndex(ref) {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// Lehe nimi (väiketähtedega) → XML-faili asukoht zip-failis.
async function sheetPaths(read) {
  const wbText = await read('xl/workbook.xml');
  if (!wbText) throw new Error('Fail ei ole Exceli (xlsx) fail.');
  const target = {};
  for (const r of xml(await read('xl/_rels/workbook.xml.rels')).getElementsByTagName('Relationship')) target[r.getAttribute('Id')] = r.getAttribute('Target');
  const paths = {};
  for (const s of xml(wbText).getElementsByTagName('sheet')) {
    const t = target[s.getAttribute('r:id')] || '';
    paths[s.getAttribute('name').trim().toLowerCase()] = t.startsWith('/') ? t.slice(1) : 'xl/' + t;
  }
  return paths;
}

async function readWorkbook(buf) {
  const read = await unzip(buf);
  const paths = await sheetPaths(read);
  const ssText = await read('xl/sharedStrings.xml');
  const shared = ssText ? [...xml(ssText).getElementsByTagName('si')].map(si =>
    [...si.getElementsByTagName('t')].filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')) : [];
  const sheets = {};
  for (const name in paths) {
    const text = await read(paths[name]);
    if (!text) continue;
    const rows = [];
    for (const row of xml(text).getElementsByTagName('row')) {
      const cells = [];
      for (const c of row.getElementsByTagName('c')) {
        const type = c.getAttribute('t');
        let v;
        if (type === 'inlineStr') v = [...c.getElementsByTagName('t')].map(x => x.textContent).join('');
        else {
          const ve = c.getElementsByTagName('v')[0];
          v = ve ? ve.textContent : '';
          if (type === 's') v = shared[+v] ?? '';
        }
        cells[colIndex(c.getAttribute('r'))] = v;
      }
      rows[+row.getAttribute('r') - 1] = cells;
    }
    sheets[name] = rows;
  }
  return sheets;
}

// Leht objektideks: esimene rida on päis; tühjad read jäetakse vahele.
// Päiseks on esimene rida, kus on vähemalt kaks täidetud lahtrit (selle kohal võib olla pealkiri ja olekurida).
// Veerud „Kontroll“ ja „Ülemus on“ on Exceli abivalemid, neid lehel ei kasutata. Rida, kus on alles ainult ID
// (sisu on tühjendatud, ID on Excelis lukus), loetakse tühjaks.
const HELPER_COLS = new Set(['kontroll', 'ülemus on', 'id']);
function table(rows) {
  let h = 0;
  while (h < rows.length && (rows[h] || []).filter(c => String(c ?? '').trim()).length < 2) h++;
  const head = (rows[h] || []).map(x => String(x ?? '').trim().toLowerCase());
  const out = [];
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const o = { _row: i + 1 };
    let any = false;
    head.forEach((k, j) => { const v = String(r[j] ?? '').trim(); o[k] = v; if (v && !HELPER_COLS.has(k)) any = true; });
    if (any) out.push(o);
  }
  return out;
}

// Exceli kuupäev (seerianumber) kujule KK/AAAA, kui keegi kirjutas "12/2026" ja Excel tegi sellest kuupäeva.
function monthText(v) {
  if (/^\d{5}(\.\d+)?$/.test(v)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+v) * 86400000);
    return String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear();
  }
  return v;
}

function buildModel(sheets) {
  const errors = [];
  const sheet = name => {
    const rows = sheets[name.toLowerCase()];
    if (!rows) { errors.push(`Leht „${name}“ puudub.`); return []; }
    return table(rows);
  };
  const rows = sheet('Struktuur'), deptRows = sheet('Osakonnad');
  const abbrs = sheet('Lühendid').filter(a => a['lühend'] && a['selgitus']);
  const contactRows = sheet('Töökeskkond'), settingRows = sheet('Seaded');

  const settings = {};
  settingRows.forEach(s => { settings[(s['seade'] || '').toLowerCase()] = s['väärtus'] || ''; });

  const depts = [];
  // Osakonnal on lühinimi (Struktuuri lehe rippmenüüs, püsiv) ja pealkiri (lehel nähtav, muudetav).
  // Struktuuri lehe osakond võib olla kumb tahes. Vanemas failis on ainult veerg „Nimi“.
  const STAFF = 'juhtkond';
  let staffColor = '#F97316';
  const staffKeys = new Set([STAFF]);
  const deptByKey = new Map();
  deptRows.forEach(d => {
    const short = d['lühinimi'] || '', title = d['pealkiri'] || d['nimi'] || '';
    const color = /^#[0-9a-f]{6}$/i.test(d['värv']) ? d['värv'] : null;
    if (d['värv'] && !color) errors.push(`Osakonnad, rida ${d._row}: värv „${d['värv']}“ ei ole kujul #RRGGBB.`);
    if ((d['id'] || '').toLowerCase() === STAFF) {
      [short, title].forEach(k => k && staffKeys.add(k.toLowerCase()));
      if (color) staffColor = color;
      return;
    }
    // Pealkiri ja värv tühjendatud = osakond eemaldatud (lühinimi on Excelis lukus ja jääb alles).
    if (d['lühinimi'] !== undefined && !d['pealkiri'] && !d['värv']) return;
    if (!short && !title) { if (d['värv']) errors.push(`Osakonnad, rida ${d._row}: nimi puudub.`); return; }
    const id = (d['id'] || short || title).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const dept = { id, name: title || short, key: (short || title).toLowerCase(), color: color || '#726E7B', rows: [] };
    depts.push(dept);
    [short, title].forEach(k => { if (k && !deptByKey.has(k.toLowerCase())) deptByKey.set(k.toLowerCase(), dept); });
  });
  const staffDeptName = STAFF;

  const byId = new Map();
  const people = [];
  rows.forEach(r => {
    const p = {
      id: r['id'], boss: r['ülemus'], dept: (r['osakond'] || '').toLowerCase(), title: r['amet'], name: r['nimi'],
      email: r['e-post'], count: r['arv'], titleNote: r['ameti märkus'], note: r['märkus'], keywords: r['otsingusõnad'],
      row: r._row, children: [],
    };
    if (!p.id) { errors.push(`Struktuur, rida ${p.row}: ID puudub (rida jäeti välja).`); return; }
    if (byId.has(p.id)) { errors.push(`Struktuur, rida ${p.row}: ID „${p.id}“ on juba kasutusel (rida jäeti välja).`); return; }
    if (!p.title) errors.push(`Struktuur, rida ${p.row}: amet puudub.`);
    if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) {
      errors.push(`Struktuur, rida ${p.row}: e-post „${p.email}“ ei ole korrektne.`); p.email = '';
    }
    if (staffKeys.has(p.dept)) p.dept = STAFF;
    else if (deptByKey.has(p.dept)) p.dept = deptByKey.get(p.dept).key;
    if (p.dept !== staffDeptName && !deptByKey.has(p.dept)) {
      errors.push(`Struktuur, rida ${p.row}: osakonda „${r['osakond']}“ pole lehel „Osakonnad“ (rida jäeti välja).`);
    }
    byId.set(p.id, p); people.push(p);
  });

  const roots = people.filter(p => !p.boss);
  if (roots.length !== 1) errors.push(`Struktuur: ilma ülemuseta peab olema täpselt üks rida (tegevjuht), praegu ${roots.length}.`);
  const ceo = roots[0] || null;

  people.forEach(p => {
    if (!p.boss) return;
    if (!byId.has(p.boss)) { errors.push(`Struktuur, rida ${p.row}: ülemuse rida „${p.boss}“ puudub või on tühi (rida jäeti välja).`); p.orphan = true; return; }
    // Tsükli kontroll: ülemuste ahel peab jõudma tegevjuhini.
    const seen = new Set([p.id]);
    for (let q = byId.get(p.boss); q; q = q.boss ? byId.get(q.boss) : null) {
      if (seen.has(q.id)) { errors.push(`Struktuur, rida ${p.row}: ülemuste ahel on ringis (${p.id} → … → ${q.id}).`); p.orphan = true; break; }
      seen.add(q.id);
    }
  });
  people.forEach(p => { if (p.boss && !p.orphan) byId.get(p.boss).children.push(p); });

  const staff = ceo ? ceo.children.filter(p => p.dept === staffDeptName) : [];
  people.forEach(p => {
    if (p === ceo || p.orphan) return;
    const d = deptByKey.get(p.dept);
    if (d) {
      d.rows.push(p);
    } else if (p.dept === staffDeptName && !staff.includes(p)) {
      errors.push(`Struktuur, rida ${p.row}: juhtkonna rida peab alluma otse tegevjuhile (rida jäeti välja).`);
    }
  });
  // Osakonna juhid: osakonna read, mille ülemus on väljaspool osakonda.
  depts.forEach(d => { d.roots = d.rows.filter(p => !p.boss || byId.get(p.boss).dept !== d.key); });

  // Jaluse kontaktid; e-post sama nimega ametikohalt, kui lehel pole eraldi.
  const emailByName = new Map();
  people.forEach(p => { if (p.email && p.name && !emailByName.has(p.name)) emailByName.set(p.name, p.email); });
  const contacts = [];
  contactRows.forEach(c => {
    if (!c['roll'] || !c['nimi']) return;
    let g = contacts.find(x => x.role === c['roll']);
    if (!g) { g = { role: c['roll'], people: [] }; contacts.push(g); }
    g.people.push({ name: c['nimi'], email: c['e-post'] || emailByName.get(c['nimi']) || '' });
  });

  return {
    errors, ceo, staff, staffColor, depts: depts.filter(d => d.rows.length), contacts, abbrs,
    subtitle: [settings['alapealkiri'], monthText(settings['andmete seis'] || '')].filter(Boolean).join(' · '),
  };
}
