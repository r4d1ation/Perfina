// Kode ved åbning. Gælder kun denne enhed: gemmes i localStorage og kommer aldrig med i en backup.
// Koden er et skjold mod nysgerrige blikke. Data er ikke krypteret.
const Laas = (() => {
  const NOEGLE = 'laas';
  const VAEK_MS = 60 * 1000;                   // så længe må man være væk, før koden kræves igen
  const VENT_MIN = { 5: 1, 6: 2, 7: 5 };       // minutters ventetid efter 5, 6 og 7 fejl; derefter 15
  const BOGSTAVER = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const html = document.documentElement;

  const hent = () => { try { return JSON.parse(localStorage.getItem(NOEGLE)); } catch { return null; } };
  const gem = (d) => localStorage.setItem(NOEGLE, JSON.stringify(d));
  const erTil = () => !!hent();
  const understoettet = () => !!(window.crypto && crypto.subtle);
  const el = (id) => document.getElementById(id);

  async function hash(tekst, salt) {
    const kode = new TextEncoder();
    const k = await crypto.subtle.importKey('raw', kode.encode(tekst), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: kode.encode(salt), iterations: 100000 }, k, 256);
    return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const tilfaeldig = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => BOGSTAVER[b % BOGSTAVER.length]).join('');
  const rens = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');

  // ---------- Kodeskærmen ----------
  let svar = null;      // afslutter den kode, der tastes lige nu
  let tastet = '';
  let optaget = false;
  let ur = null;

  const ventTil = () => (hent() || {}).ventTil || 0;

  function visPrikker() {
    [...el('laas-prikker').children].forEach((p, i) => p.classList.toggle('fyldt', i < tastet.length));
    el('laas-prikker').setAttribute('aria-label', `${tastet.length} af 4 cifre`);
  }

  function visBesked(tekst, fejl = false) {
    el('laas-besked').textContent = tekst;
    el('laas-besked').classList.toggle('fejl', fejl);
  }

  // Tæller ned, når der er ventetid efter for mange fejl.
  function visVentetid() {
    clearTimeout(ur);
    const rest = Math.ceil((ventTil() - Date.now()) / 1000);
    const venter = rest > 0;
    el('laas-taster').classList.toggle('venter', venter);
    if (!venter) return false;
    visBesked(`For mange forkerte forsøg. Prøv igen om ${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}.`, true);
    ur = setTimeout(() => { if (!visVentetid()) visBesked(''); }, 500);
    return true;
  }

  function tast(k) {
    if (!svar || optaget || (el('laas-taster').classList.contains('venter'))) return;
    if (k === '⌫') tastet = tastet.slice(0, -1);
    else if (tastet.length < 4) { tastet += k; visBesked(''); }
    visPrikker();
    if (tastet.length === 4) {
      optaget = true;
      const kode = tastet;
      setTimeout(() => { optaget = false; tastet = ''; visPrikker(); const s = svar; svar = null; if (s) s(kode); }, 120);
    }
  }

  // Beder om 4 cifre. Giver koden, eller null ved Annullér.
  function bed(titel, { annuller = false, glemt = false, tekst = '', fejl = false } = {}) {
    el('laas-titel').textContent = titel;
    el('laas-annuller').hidden = !annuller;
    el('laas-glemt').hidden = !glemt;
    tastet = '';
    visPrikker();
    visBesked(tekst, fejl);
    el('laas-taster').classList.remove('venter');
    clearTimeout(ur);
    if (glemt || annuller === 'tjek') visVentetid();
    if (!el('dlg-laas').open) el('dlg-laas').showModal();
    el('dlg-laas').focus();
    return new Promise((resolve) => { svar = resolve; });
  }

  function lukSkaerm() {
    clearTimeout(ur);
    svar = null;
    if (el('dlg-laas').open) el('dlg-laas').close();
  }

  // Tjekker koden og holder styr på forkerte forsøg.
  async function erRigtig(kode) {
    const d = hent();
    if (!d) return true;
    if (await hash(kode, d.salt) === d.hash) { gem({ ...d, fejl: 0, ventTil: 0 }); return true; }
    const antal = (d.fejl || 0) + 1;
    gem({ ...d, fejl: antal, ventTil: antal >= 5 ? Date.now() + (VENT_MIN[antal] || 15) * 60000 : 0 });
    return false;
  }

  async function tjek(titel, valg) {
    let mere = {};
    for (;;) {
      const kode = await bed(titel, { ...valg, ...mere });
      if (kode === null) return false;
      if (await erRigtig(kode)) return true;
      mere = { tekst: 'Forkert kode. Prøv igen.', fejl: true };
    }
  }

  // Lader brugeren vælge en kode to gange. Giver koden eller null.
  async function nyKode() {
    let mere = {};
    for (;;) {
      const a = await bed('Vælg en kode på 4 cifre', { annuller: true, ...mere });
      if (a === null) return null;
      const b = await bed('Skriv koden igen', { annuller: true });
      if (b === null) return null;
      if (a === b) return a;
      mere = { tekst: 'Koderne var ikke ens. Prøv igen.', fejl: true };
    }
  }

  // Gemmer en ny kode. Låsen slås først til, når gendannelseskoden er gemt af brugeren.
  async function opret() {
    const kode = await nyKode();
    if (kode === null) return false;
    const gendan = tilfaeldig(12);
    const vis = gendan.match(/.{4}/g).join('-');
    el('gendan-kode').textContent = vis;
    el('gendan-kopier').textContent = 'Kopiér koden';
    el('gendan-kopier').onclick = async () => {
      try { await navigator.clipboard.writeText(vis); el('gendan-kopier').textContent = 'Kopieret'; } catch { el('gendan-kopier').textContent = 'Kunne ikke kopiere. Skriv den ned'; }
    };
    const dlg = el('dlg-gendan');
    dlg.returnValue = '';
    const ok = await new Promise((resolve) => { dlg.onclose = () => resolve(dlg.returnValue === 'ok'); dlg.showModal(); });
    if (!ok) return false;
    const [salt, gsalt] = [tilfaeldig(16), tilfaeldig(16)];
    gem({ salt, hash: await hash(kode, salt), gsalt, ghash: await hash(gendan, gsalt), fejl: 0, ventTil: 0 });
    return true;
  }

  // ---------- Lås og lås op ----------
  let laasOp = null;            // løfte, der er opfyldt, når appen er låst op
  let skjultSiden = null;

  // Appens egen spørgeboks kan stå åben, når skærmen låses. Den lukkes som "Annullér" først.
  async function spoergSikkert(...a) {
    if (el('dlg-spoerg').open) { el('dlg-spoerg').close('annuller'); await new Promise((r) => { setTimeout(r, 60); }); }
    return spoerg(...a);
  }

  async function glemt() {
    const valg = await spoergSikkert('Har du din gendannelseskode? Ellers kan du slette alt på denne enhed og hente en backup bagefter.', { ok: 'Brug gendannelseskode', tredje: 'Slet alt og start forfra' });
    if (valg === 'ok') {
      const tekst = await spoergSikkert('Skriv din gendannelseskode på 12 tegn:', { vaerdi: '', ok: 'Lås op', tastatur: 'text' });
      if (tekst === null) return;
      const d = hent();
      if (await hash(rens(tekst), d.gsalt) !== d.ghash) { visBesked('Gendannelseskoden er forkert.', true); return; }
      localStorage.removeItem(NOEGLE);
      svar = null;
      const ny = await opret();
      afslutLaas();
      if (!ny) await spoergSikkert('Låsen er slået fra. Du kan slå den til igen under Indstillinger.', { annuller: false });
    } else if (valg === 'tredje') {
      const tekst = await spoergSikkert('Alle posteringer, kategorier og indstillinger på denne enhed bliver slettet, og det kan ikke fortrydes. Alt efter din seneste backup går tabt. Skriv SLET for at fortsætte:', { vaerdi: '', ok: 'Slet alt', fare: true, tastatur: 'text' });
      if (tekst === null) return;
      if (tekst.trim().toUpperCase() !== 'SLET') { visBesked('Intet er slettet.'); return; }
      for (const store of DB.STORES) await DB.toem(store);
      localStorage.clear();
      location.reload();
    }
  }

  let opfyld = null;
  function afslutLaas() {
    lukSkaerm();
    delete html.dataset.laast;
    laasOp = null;
    if (opfyld) { opfyld(); opfyld = null; }
  }

  // Viser kodeskærmen, hvis låsen er slået til. Løftet opfyldes, når appen er låst op.
  function laas() {
    if (!erTil()) { delete html.dataset.laast; return Promise.resolve(); }
    if (laasOp) return laasOp;
    html.dataset.laast = '1';
    laasOp = new Promise((r) => { opfyld = r; });
    const loefte = laasOp;
    if (svar) { svar(null); }                  // et kodeskift, der var i gang, afbrydes
    tjek('Skriv din kode', { glemt: true }).then((ok) => { if (ok) afslutLaas(); });
    return loefte;
  }

  const aaben = () => laasOp || Promise.resolve();

  function skjul() {
    if (!erTil() || laasOp) return;
    skjultSiden = Date.now();
    html.dataset.laast = '1';                  // så tallene ikke ses, når man skifter mellem apps
  }
  function vis() {
    if (laasOp || skjultSiden === null) return;
    const vaek = Date.now() - skjultSiden;
    skjultSiden = null;
    if (erTil() && (vaek > VAEK_MS || vaek < 0)) laas();
    else delete html.dataset.laast;
  }

  function bind() {
    el('laas-taster').innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫']
      .map((k) => (k ? `<button type="button" data-tast="${k}" ${k === '⌫' ? 'aria-label="Slet sidste ciffer"' : ''}>${k}</button>` : '<span></span>')).join('');
    el('laas-taster').onclick = (e) => { const b = e.target.closest('[data-tast]'); if (b) tast(b.dataset.tast); };
    el('laas-annuller').onclick = () => { const s = svar; svar = null; if (s) s(null); };
    el('laas-glemt').onclick = glemt;
    const dlg = el('dlg-laas');
    dlg.addEventListener('keydown', (e) => {
      if (/^\d$/.test(e.key)) { e.preventDefault(); tast(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); tast('⌫'); }
      else if (e.key === 'Escape') e.preventDefault();
    });
    dlg.addEventListener('cancel', (e) => e.preventDefault());
    dlg.addEventListener('close', () => { if (laasOp && erTil()) dlg.showModal(); });
    document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? vis() : skjul()));
    window.addEventListener('pageshow', vis);
    window.addEventListener('focus', vis);
  }

  // ---------- Indstillinger ----------
  async function slaaTil() { const ok = await opret(); lukSkaerm(); return ok; }
  async function skift() {
    if (!(await tjek('Skriv din nuværende kode', { annuller: 'tjek' }))) { if (!laasOp) lukSkaerm(); return false; }
    const kode = await nyKode();
    if (laasOp) return false;
    lukSkaerm();
    if (kode === null) return false;
    const salt = tilfaeldig(16);
    gem({ ...hent(), salt, hash: await hash(kode, salt), fejl: 0, ventTil: 0 });
    return true;
  }
  async function slaaFra() {
    const ok = await tjek('Skriv din nuværende kode', { annuller: 'tjek' });
    if (laasOp) return false;
    lukSkaerm();
    if (ok) localStorage.removeItem(NOEGLE);
    return ok;
  }

  return { bind, laas, aaben, erTil, understoettet, slaaTil, skift, slaaFra };
})();
