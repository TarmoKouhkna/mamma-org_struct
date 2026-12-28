// Otse avaldamine: valmis fail pannakse GitHubi liidese kaudu põhiharusse, avalik leht uueneb sellest ise.
// Selleks on vaja võtit (GitHubi fine-grained token, ainult selle repo sisu muutmise õigusega). Võti hoitakse
// ainult selle brauseri mälus ja saadetakse ainult aadressile api.github.com.

const GH_OWNER = 'TarmoKouhkna', GH_REPO = 'mamma-org_struct', GH_BRANCH = 'main', GH_PATH = 'andmed/struktuur.xlsx';
const GH_API = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}`;
const KEY_STORE = 'mamma-avaldamise-voti';
// Võtme loomise leht, kus nimi, aegumine (aasta) ja õigus on juba täidetud; repo tuleb seal ise valida.
const NEW_KEY_URL = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
  name: 'Mamma struktuuri avaldamine', description: 'Toimetamislehe nupp Avalda', target_name: GH_OWNER, expires_in: '365', contents: 'write',
});

const publishKey = {
  get() { try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; } },
  set(v) { localStorage.setItem(KEY_STORE, v); },
  clear() { try { localStorage.removeItem(KEY_STORE); } catch (e) { /* mälu pole kasutada, siis pole ka võtit */ } },
};

// kind: 'key' (võti ei kehti), 'rights' (õigus puudub), 'changed' (fail on vahepeal muutunud), 'net', 'other'
class GitHubError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

async function github(path, { key = publishKey.get(), method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(GH_API + path, {
      method, cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
    });
  } catch (e) { throw new GitHubError('net', 'GitHubiga ei saanud ühendust. Kontrolli internetiühendust ja proovi uuesti.'); }
  if (res.ok) return res.json().catch(() => { throw new GitHubError('other', 'GitHub vastas ootamatult. Proovi mõne minuti pärast uuesti.'); });
  const info = await res.json().catch(() => ({}));
  console.warn('GitHub', res.status, info.message || '');
  if (res.status === 401) throw new GitHubError('key', 'Võti ei kehti: see on aegunud, tühistatud või valesti kopeeritud.');
  if (res.status === 409 || res.status === 422) throw new GitHubError('changed', 'Avalik fail on vahepeal muutunud.');
  if (res.status === 403 && /rate limit/i.test(info.message || '')) throw new GitHubError('other', 'GitHub palub veidi oodata. Proovi mõne minuti pärast uuesti.');
  if (res.status === 403 || res.status === 404) throw new GitHubError('rights', `Võtmel pole õigust seda faili muuta. Võtme loomisel peab olema valitud repo ${GH_REPO} ja õigus Contents: Read and write.`);
  throw new GitHubError('other', `GitHub vastas veaga ${res.status}. Proovi mõne minuti pärast uuesti.`);
}

// Kas võtmega saab kirjutada? Prooviks luuakse repos sidumata andmetükk: see ei muuda ühtegi faili ega jää kuhugi näha.
const checkKey = key => github('/git/blobs', { key, method: 'POST', body: { content: 'voti', encoding: 'utf-8' } });

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Põhiharus olev fail: avalikul lehel võib sama fail ilmuda alles mõne minuti pärast.
async function publishedFile() {
  const f = await github(`/contents/${GH_PATH}?ref=${GH_BRANCH}`);
  if (!f.sha || !f.content) throw new GitHubError('other', 'GitHubist ei saanud praegust faili kätte. Proovi mõne minuti pärast uuesti.');
  const bytes = Uint8Array.from(atob(f.content.replace(/\s/g, '')), c => c.charCodeAt(0));
  return { sha: f.sha, buf: bytes.buffer };
}

// sha on selle faili versioon, mille peale kirjutatakse. Kui see pole enam viimane, keeldub GitHub ja midagi ei kirjutata üle.
const publishFile = async (blob, sha, message) => github(`/contents/${GH_PATH}`, {
  method: 'PUT', body: { message, sha, branch: GH_BRANCH, content: toBase64(new Uint8Array(await blob.arrayBuffer())) },
});
