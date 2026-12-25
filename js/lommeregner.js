// Lommeregneren i posteringens beløbsfelt: appens eget taltastatur med + − × ÷ og =.
const Lommeregner = (() => {
  const TEGN = '÷×−+';
  const TASTER = ['C', '⌫', 'Færdig', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', ',', '0', '=', '+'];
  const NAVNE = { C: 'Slet alt', '⌫': 'Slet sidste tegn', '÷': 'divider', '×': 'gange', '−': 'minus', '+': 'plus', '=': 'er lig med', ',': 'komma' };
  const BRUG = /[÷×−+]/;
  const HALE = /[÷×−+,]+$/;

  // Gange og division før plus og minus. Giver NaN, hvis der deles med 0.
  function regn(stykke) {
    const s = stykke.replace(HALE, '');
    if (!s) return 0;
    const dele = (s[0] === '−' ? `0${s}` : s).match(/[\d,]+|[÷×−+]/g);
    const tal = (x) => Number(x.replace(',', '.'));
    const led = [tal(dele[0])];
    for (let i = 1; i < dele.length; i += 2) {
      const n = tal(dele[i + 1]);
      if (dele[i] === '×') led.push(led.pop() * n);
      else if (dele[i] === '÷') led.push(n === 0 ? NaN : led.pop() / n);
      else led.push(dele[i] === '−' ? -n : n);
    }
    const sum = led.reduce((a, b) => a + b, 0);
    return Number.isFinite(sum) ? Math.round((sum + Number.EPSILON) * 100) / 100 : NaN;
  }

  const kr = new Intl.NumberFormat('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tusinder = (s) => s.replace(/\d+(,\d*)?/g, (t) => {
    const [hel, dec] = t.split(',');
    return hel.replace(/\B(?=(\d{3})+$)/g, '.') + (dec === undefined ? '' : `,${dec}`);
  });
  const paen = (s) => tusinder(s).replace(/[÷×−+]/g, ' $& ').trim();

  let stykke = '';      // det, der tastes, fx "129,95+45×2"
  let resultat = null;  // tal, når der er trykket =
  let foer = '';        // regnestykket bag resultatet
  let el = null;
  let aendret = () => {};

  const somTekst = (n) => String(n).replace('.', ',').replace('-', '−');
  const beloeb = () => (resultat !== null ? resultat : regn(stykke));

  function vis() {
    const b = beloeb();
    const fejl = Number.isNaN(b);
    const regner = resultat === null && BRUG.test(stykke);
    el.stykke.textContent = fejl ? 'Man kan ikke dele med 0' : resultat !== null ? (foer ? `${paen(foer)} =` : '') : regner ? paen(stykke) : '';
    el.stykke.classList.toggle('fejl', fejl);
    el.tal.textContent = fejl ? '–' : resultat !== null || regner ? kr.format(b).replace('-', '−') : (tusinder(stykke) || '0,00');
    el.tal.classList.toggle('tomt', !stykke && resultat === null);
    el.tal.classList.toggle('langt', el.tal.textContent.length > 10);
    aendret(fejl ? NaN : b);
  }

  // Regner ud. Giver false, hvis stykket ikke kan regnes ud.
  function faerdig() {
    if (resultat === null && stykke) {
      const b = regn(stykke);
      if (Number.isNaN(b)) { vis(); return false; }
      foer = BRUG.test(stykke) ? stykke.replace(HALE, '') : '';
      resultat = b;
      vis();
    }
    return true;
  }

  function tryk(k) {
    if (k === 'Færdig') { luk(); return; }
    if (k === '=') { faerdig(); return; }
    if (k === 'C') { stykke = ''; resultat = null; foer = ''; vis(); return; }
    if (k === '⌫') {
      if (resultat !== null) { stykke = foer || somTekst(resultat); resultat = null; foer = ''; }
      stykke = stykke.slice(0, -1);
    } else if (TEGN.includes(k)) {
      if (resultat !== null) { stykke = somTekst(resultat); resultat = null; foer = ''; }
      if (!stykke) return;
      stykke = stykke.replace(HALE, '') + k;
    } else {
      if (resultat !== null) { stykke = ''; resultat = null; foer = ''; }
      if (stykke.length >= 60) return;
      const sidste = stykke.split(BRUG).pop();
      if (k === ',') {
        if (sidste.includes(',')) return;
        stykke += sidste ? ',' : '0,';
      } else {
        if (/,\d\d$/.test(sidste) || sidste.replace(/,.*/, '').length >= 9 && !sidste.includes(',')) return;
        stykke = sidste === '0' ? stykke.slice(0, -1) + k : stykke + k;
      }
    }
    vis();
  }

  const erAaben = () => !el.tastatur.hidden;
  function aabn() { el.tastatur.hidden = false; el.knap.setAttribute('aria-expanded', 'true'); }
  function luk() {
    if (!erAaben()) return;
    faerdig();
    el.tastatur.hidden = true;
    el.knap.setAttribute('aria-expanded', 'false');
  }

  // dlg = dialogen, knap = beløbet, tastatur = tom boks til tasterne. vedAendring får beløbet (NaN ved fejl).
  function bind({ dlg, knap, tastatur, vedAendring }) {
    el = { knap, tastatur, stykke: knap.querySelector('.regnestykke'), tal: knap.querySelector('.beloeb-tal') };
    aendret = vedAendring;
    tastatur.innerHTML = TASTER.map((k) => `<button type="button" data-tast="${k}" class="${TEGN.includes(k) ? 'tegn' : k === '=' ? 'lig' : k === 'Færdig' ? 'faerdig' : ''}" ${NAVNE[k] ? `aria-label="${NAVNE[k]}"` : ''}>${k}</button>`).join('');
    tastatur.onclick = (e) => { const b = e.target.closest('[data-tast]'); if (b) tryk(b.dataset.tast); };
    knap.onclick = aabn;
    // Tryk uden for beløbet og tasterne, eller et felt i fokus, lukker tastaturet.
    dlg.addEventListener('click', (e) => { if (!knap.contains(e.target) && !tastatur.contains(e.target)) luk(); });
    dlg.addEventListener('focusin', (e) => { if (e.target.matches('input')) luk(); });
    // Computerens tastatur.
    dlg.addEventListener('keydown', (e) => {
      if (!erAaben() || e.target.matches('input') || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = { '*': '×', x: '×', '/': '÷', '-': '−', '.': ',', Enter: '=', Backspace: '⌫', Delete: 'C' }[e.key] || e.key;
      if (!TASTER.includes(k) || k === 'Færdig') return;
      e.preventDefault();
      tryk(k);
    });
  }

  function saet(n) {
    stykke = '';
    foer = '';
    resultat = n == null ? null : n;
    vis();
  }

  return { bind, saet, aabn, luk, faerdig, regn, beloeb };
})();
