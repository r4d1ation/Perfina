// Beregninger: månedstal, automatisk månedsoverskud og likvid beholdning.
const Regnskab = (() => {
  const TYPER = {
    indtaegt: 'Indtægter',
    udgift: 'Udgifter',
    opsparing: 'Opsparing og investering',
  };

  // system: kategorier som reglerne bruger. De kan omdøbes, men ikke slettes.
  const STANDARDKATEGORIER = [
    ['u-faste', 'udgift', 'Faste udgifter'],
    ['u-toej', 'udgift', 'Tøj, sko og accessories'],
    ['u-frokost', 'udgift', 'Frokost'],
    ['u-gaver', 'udgift', 'Gaver'],
    ['u-pleje', 'udgift', 'Personlig pleje'],
    ['u-fester', 'udgift', 'Fester og socialt'],
    ['u-par', 'udgift', 'Parforhold'],
    ['u-udd', 'udgift', 'Uddannelse'],
    ['u-mad', 'udgift', 'Mad og drikke'],
    ['u-andre', 'udgift', 'Andre udgifter'],
    ['u-udlaeg', 'udgift', 'Lagt ud for en anden', 'udlaeg'],
    ['i-su', 'indtaegt', 'SU'],
    ['i-loen', 'indtaegt', 'Lønindkomst'],
    ['i-ferie', 'indtaegt', 'Feriepenge'],
    ['i-salgtoej', 'indtaegt', 'Salg af tøj el.lign.'],
    ['i-andre', 'indtaegt', 'Andre indtægter'],
    ['o-konto', 'opsparing', 'Opsparingskonto', 'opsparingskonto'],
    ['o-overskud', 'opsparing', 'Overskud overført til opsparingskonto', 'overskud'],
    ['o-aktier', 'opsparing', 'Aktier'],
    ['o-krypto', 'opsparing', 'Kryptovaluta'],
    ['o-skins', 'opsparing', 'CS-skins'],
    ['o-fonde', 'opsparing', 'Investeringsfonde'],
  ].map(([id, type, navn, system], i) => ({ id, type, navn, system: system || null, orden: i }));

  const MAANEDER = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli',
    'august', 'september', 'oktober', 'november', 'december'];

  const to = (n) => String(n).padStart(2, '0');

  function idag() {
    const d = new Date();
    return `${d.getFullYear()}-${to(d.getMonth() + 1)}-${to(d.getDate())}`;
  }

  const maaned = (dato) => dato.slice(0, 7);

  // "2026-11-03" → "03/11/2026"
  function formatDato(dato) {
    const [aar, md, dag] = dato.split('-');
    return `${dag}/${md}/${aar}`;
  }

  // Tidsstempel → "03/11/2026 14:05"
  function formatTidspunkt(ms) {
    const d = new Date(ms);
    return `${to(d.getDate())}/${to(d.getMonth() + 1)}/${d.getFullYear()} ${to(d.getHours())}:${to(d.getMinutes())}`;
  }

  function flytMaaned(m, delta) {
    const [aar, md] = m.split('-').map(Number);
    const d = new Date(aar, md - 1 + delta, 1);
    return `${d.getFullYear()}-${to(d.getMonth() + 1)}`;
  }

  // Alle måneder fra og med `fra` til og med `til`.
  function maanedsListe(fra, til) {
    const liste = [];
    for (let m = fra; m <= til; m = flytMaaned(m, 1)) liste.push(m);
    return liste;
  }

  function maanedNavn(m, kort = false) {
    const [aar, md] = m.split('-').map(Number);
    const navn = MAANEDER[md - 1];
    return kort ? `${navn.slice(0, 3)} ${String(aar).slice(2)}` : `${navn} ${aar}`;
  }

  const afrund = (n) => Math.round(n * 100) / 100;

  // Hæv/sælg (retning 'ud') på en opsparingskategori tæller med minus.
  const fortegnsBeloeb = (p) => (p.retning === 'ud' ? -p.beloeb : p.beloeb);

  // Udlæg: posteringen har en person. egenDel (din del ved deling) tæller altid på egenKategoriId.
  // Resten tæller på "Lagt ud for en anden", indtil det er betalt; så forsvinder det fra måneden.
  const erUdlaeg = (p) => !!p.person;
  const skylder = (p) => afrund(p.beloeb - (p.egenDel || 0));

  // En postering delt op i [kategoriId, beløb] til regnskabet.
  function dele(p) {
    if (!erUdlaeg(p)) return [[p.kategoriId, fortegnsBeloeb(p)]];
    const d = [];
    if (p.egenDel > 0 && p.egenKategoriId) d.push([p.egenKategoriId, p.egenDel]);
    if (!p.betalt) d.push([p.kategoriId, skylder(p)]);
    return d;
  }

  // Ubetalte udlæg på tværs af alle måneder.
  const tilGode = (poster) => poster.filter((p) => erUdlaeg(p) && !p.betalt && skylder(p) > 0);

  // overskud regnes uden den automatiske overførsel, så det viser månedens rigtige overskud,
  // også efter det er overført. Hæv/sælg gør opsparingen mindre og overskuddet større.
  function maanedstal(poster, katMap, m) {
    const r = { indtaegt: 0, udgift: 0, opsparing: 0, overfoert: 0, perKat: {} };
    for (const p of poster) {
      if (maaned(p.dato) !== m) continue;
      for (const [kid, beloeb] of dele(p)) {
        const k = katMap[kid];
        if (!k) continue;
        r[k.type] += beloeb;
        r.perKat[k.id] = (r.perKat[k.id] || 0) + beloeb;
        if (k.system === 'overskud') r.overfoert += beloeb;
      }
    }
    r.overskud = afrund(r.indtaegt - r.udgift - (r.opsparing - r.overfoert));
    return r;
  }

  // Finder de automatiske overskudsposteringer, der skal oprettes, rettes eller slettes:
  // én pr. afsluttet måned, bogført den sidste dag kl. 23:59 på "Overskud overført til opsparingskonto".
  function beregnOverskud(poster, kategorier, startMaaned, nuMaaned) {
    const katMap = Object.fromEntries(kategorier.map((k) => [k.id, k]));
    const kat = kategorier.find((k) => k.system === 'overskud');
    const manuelle = poster.filter((p) => !p.auto);
    const auto = Object.fromEntries(poster.filter((p) => p.auto).map((p) => [p.id, p]));
    const gem = [];
    const gyldige = new Set();

    for (const m of maanedsListe(startMaaned, flytMaaned(nuMaaned, -1))) {
      const overskud = maanedstal(manuelle, katMap, m).overskud;
      if (overskud === 0 || !kat) continue;
      const id = `auto-${m}`;
      gyldige.add(id);
      const sidsteDag = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
      const ny = {
        id,
        dato: `${m}-${to(sidsteDag)}`,
        tid: '23:59',
        beloeb: overskud,
        kategoriId: kat.id,
        note: `Overskud for ${maanedNavn(m)}`,
        auto: true,
      };
      const eks = auto[id];
      if (!eks || eks.beloeb !== ny.beloeb || eks.kategoriId !== ny.kategoriId || eks.dato !== ny.dato) gem.push(ny);
    }
    const slet = Object.keys(auto).filter((id) => !gyldige.has(id));
    return { gem, slet };
  }

  // Startsaldo + Opsparingskonto (indsat − hævet) + overførte overskud, fra startmåneden til og med i dag.
  // Posteringer med en dato i fremtiden tæller først med på selve dagen.
  function likvidBeholdning(poster, kategorier, startSaldo, startMaaned, idagDato = idag()) {
    const katMap = Object.fromEntries(kategorier.map((k) => [k.id, k]));
    let saldo = startSaldo || 0;
    for (const p of poster) {
      if (maaned(p.dato) < startMaaned || p.dato > idagDato) continue;
      const system = katMap[p.kategoriId] && katMap[p.kategoriId].system;
      if (system === 'opsparingskonto' || system === 'overskud') saldo += fortegnsBeloeb(p);
    }
    return afrund(saldo);
  }

  // ---------- Faste posteringer (gentagelser) ----------
  // pr = antal gange pr. måned i snit, til "pr. måned i snit".
  const INTERVALLER = {
    uge: { navn: 'Hver uge', dage: 7, pr: 52 / 12 },
    '14dage': { navn: 'Hver 14. dag', dage: 14, pr: 26 / 12 },
    maaned: { navn: 'Hver måned', mdr: 1, pr: 1 },
    kvartal: { navn: 'Hvert kvartal', mdr: 3, pr: 1 / 3 },
    halvaar: { navn: 'Hvert halve år', mdr: 6, pr: 1 / 6 },
    aar: { navn: 'Hvert år', mdr: 12, pr: 1 / 12 },
  };

  const datoTekst = (d) => `${d.getFullYear()}-${to(d.getMonth() + 1)}-${to(d.getDate())}`;

  // Dato nr. n i gentagelsen (n = 0 er startdatoen). Ved måneder bruges startdagen,
  // og findes dagen ikke (fx den 31.), bruges månedens sidste dag.
  function gentagDato(start, interval, n) {
    const i = INTERVALLER[interval];
    const [aar, md, dag] = start.split('-').map(Number);
    if (i.dage) return datoTekst(new Date(aar, md - 1, dag + i.dage * n));
    const m = md - 1 + i.mdr * n;
    const sidste = new Date(aar, m + 1, 0).getDate();
    return datoTekst(new Date(aar, m, Math.min(dag, sidste)));
  }

  // De datoer efter f.sidst og til og med idag, hvor der skal oprettes en postering.
  // n = 0 (startdatoen) er kun efter f.sidst, når næste dato er rettet under Faste posteringer.
  function forfaldneDatoer(f, idagDato) {
    const res = [];
    for (let n = 0; n < 5000; n++) {
      const d = gentagDato(f.startDato, f.interval, n);
      if (d > idagDato) break;
      if (d > f.sidst) res.push(d);
    }
    return res;
  }

  // Første dato efter f.sidst.
  function naesteDato(f) {
    for (let n = 0; n < 5000; n++) {
      const d = gentagDato(f.startDato, f.interval, n);
      if (d > f.sidst) return d;
    }
    return null;
  }

  // Datoer i måneden m, hvor den faste postering er på vej, men endnu ikke oprettet.
  function kommendeDatoer(f, m, idagDato) {
    const res = [];
    for (let n = 0; n < 5000; n++) {
      const d = gentagDato(f.startDato, f.interval, n);
      if (maaned(d) > m) break;
      if (maaned(d) === m && d > f.sidst && d > idagDato) res.push(d);
    }
    return res;
  }

  // ---------- Kategoriforslag ----------
  // Emner: kendte butikker og ord. Har brugeren en kategori, hvis navn passer til emnet (navne), foreslås den.
  // Ellers foreslås standardkategorien (kat). Fx "Rejsekort" → "Transport", hvis den findes, ellers "Andre udgifter".
  const EMNER = [
    { kat: 'u-mad', navne: ['dagligvarer', 'supermarked', 'indkøb', 'madvarer'], ord: ['netto', 'rema', 'rema 1000', 'føtex', 'foetex',
      'bilka', 'lidl', 'aldi', 'meny', 'irma', 'coop', 'kvickly', 'superbrugsen', 'brugsen', 'dagli brugsen', '365discount', 'spar',
      'min købmand', 'løvbjerg', 'salling', 'nemlig', '7 eleven', '7eleven', 'circle k', 'bager', 'bageri', 'lagkagehuset', 'emmerys'] },
    { kat: 'u-mad', navne: ['restaurant', 'restauranter', 'takeaway', 'café', 'cafe', 'spise'], ord: ['wolt', 'just eat', 'too good to go',
      'mcdonalds', 'burger king', 'sunset', 'max', 'pizza', 'sushi', 'kebab', 'shawarma', 'café', 'cafe', 'restaurant', 'takeaway'] },
    { kat: 'u-frokost', navne: ['frokost', 'kantine'], ord: ['frokost', 'kantine', 'canteen'] },
    { kat: 'u-toej', navne: ['tøj', 'sko'], ord: ['h m', 'hm', 'zara', 'zalando', 'weekday', 'monki', 'jack jones', 'vero moda', 'only',
      'magasin', 'boozt', 'asos', 'nike', 'adidas', 'foot locker', 'footlocker', 'deichmann', 'scorett', 'uniqlo', 'cos', 'arket',
      'vinted', 'tøj', 'sko', 'bukser', 'jakke', 'trøje', 'skjorte', 'sneakers'] },
    { kat: 'u-toej', navne: ['sport', 'træning', 'motion'], ord: ['intersport', 'sportmaster'] },
    { kat: 'u-pleje', navne: ['pleje', 'frisør', 'skønhed'], ord: ['matas', 'normal', 'frisør', 'frisor', 'sephora', 'nicehair', 'barber', 'shampoo', 'parfume'] },
    { kat: 'u-pleje', navne: ['sundhed', 'medicin', 'apotek', 'helbred', 'læge'], ord: ['apotek', 'apoteket', 'medicin'] },
    { kat: 'u-fester', navne: ['fest', 'fester', 'byen'], ord: ['bar', 'bodega', 'fest', 'øl', 'drinks', 'natklub', 'bowling'] },
    { kat: 'u-fester', navne: ['underholdning', 'oplevelser', 'kultur', 'fritid'], ord: ['biograf', 'kino', 'nordisk film', 'tivoli', 'koncert',
      'ticketmaster', 'billetlugen', 'billet'] },
    { kat: 'u-gaver', navne: ['gave', 'gaver'], ord: ['gave', 'gaver', 'fødselsdag', 'julegave'] },
    { kat: 'u-udd', navne: ['uddannelse', 'studie', 'bøger'], ord: ['saxo', 'academic books', 'lærebog', 'bog', 'bøger', 'kursus', 'studie'] },
    { kat: 'u-faste', navne: ['bolig', 'husleje', 'hjem'], ord: ['husleje', 'el regning', 'varme', 'vand'] },
    { kat: 'u-faste', navne: ['telefon', 'mobil', 'internet', 'abonnement', 'abonnementer'], ord: ['internet', 'telefon', 'mobil', 'telmore', 'yousee',
      'oister', 'cbb', 'lebara', 'telenor', 'telia'] },
    { kat: 'u-faste', navne: ['abonnement', 'abonnementer', 'streaming'], ord: ['netflix', 'spotify', 'hbo', 'disney', 'viaplay', 'tv2 play',
      'youtube premium', 'icloud', 'abonnement'] },
    { kat: 'u-faste', navne: ['forsikring', 'forsikringer'], ord: ['forsikring', 'tryg', 'topdanmark', 'alka', 'codan'] },
    { kat: 'u-faste', navne: ['fitness', 'sport', 'træning', 'motion'], ord: ['fitness', 'fitness world', 'sats', 'puregym'] },
    { kat: 'u-andre', navne: ['transport', 'pendling', 'kørsel', 'bil', 'rejse', 'rejser'], ord: ['dsb', 'rejsekort', 'rejsebillet', 'movia', 'metro',
      'letbane', 'tog', 'togbillet', 'bus', 'busbillet', 'flixbus', 'midttrafik', 'fynbus', 'pendlerkort', 'taxi', 'uber', 'bolt', 'gomore',
      'donkey republic', 'benzin', 'diesel', 'tankstation', 'q8', 'shell', 'ingo', 'uno x', 'f24', 'parkering', 'easypark', 'brobizz', 'storebælt'] },
    { kat: 'u-andre', navne: ['ferie', 'rejse', 'rejser'], ord: ['hotel', 'airbnb', 'fly', 'flybillet', 'norwegian', 'ryanair', 'momondo'] },
    { kat: 'u-andre', navne: ['elektronik', 'teknik'], ord: ['elgiganten', 'power', 'proshop'] },
    { kat: 'u-andre', navne: ['bolig', 'hjem', 'indretning', 'møbler'], ord: ['ikea', 'jysk', 'harald nyborg', 'bauhaus', 'flying tiger', 'søstrene grene'] },
    { kat: 'u-andre', navne: ['kæledyr', 'dyr', 'hund', 'kat'], ord: ['dyrlæge', 'maxi zoo', 'petworld', 'hundefoder', 'kattemad'] },
    { kat: 'i-su', navne: [], ord: ['su'] },
    { kat: 'i-loen', navne: [], ord: ['løn', 'loen', 'lønudbetaling'] },
    { kat: 'i-ferie', navne: [], ord: ['feriepenge'] },
  ];

  // Små bogstaver, kun bogstaver og tal, ét mellemrum mellem ordene, så "H&M" bliver "h m".
  const rensTekst = (s) => ` ${String(s).toLowerCase().replace(/[^a-z0-9æøåäöüé]+/g, ' ').trim()} `;
  const indeholderOrd = (tekst, ord) => ord.trim() !== '' && rensTekst(tekst).includes(rensTekst(ord));

  // Ord, der ikke siger noget om, hvad en postering handler om.
  const SMAAORD = new Set(['og', 'i', 'på', 'af', 'til', 'med', 'for', 'fra', 'hos', 'ved', 'om', 'en', 'et', 'den', 'det', 'de', 'der', 'som',
    'min', 'mit', 'mine', 'din', 'dit', 'dine', 'ny', 'nyt', 'nye', 'el', 'lign', 'mm', 'mv', 'samt', 'til', 'the', 'and',
    'køb', 'købt', 'betaling', 'betalt', 'regning', 'mobilepay', 'overførsel', 'dankort', 'diverse', 'andet', 'andre', 'udgift', 'udgifter',
    'indtægt', 'indtægter', 'faste', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag', ...MAANEDER]);
  const ENDELSER = new Set(['e', 'n', 'r', 's', 't', 'en', 'et', 'er', 'ne', 'ens', 'ets', 'ene', 'erne']);

  // Notens vigtige ord. Det, der står efter "med", "til" og "for", er tit en person og vejer mindre,
  // så "Middag med Emma" ikke ligner "Padel med Emma".
  function vigtigeOrd(note) {
    const res = [];
    let vaegt = 1;
    for (const o of rensTekst(note).trim().split(' ')) {
      if (['med', 'til', 'for'].includes(o) && res.length) vaegt = 0.3;
      if (o.length < 2 || SMAAORD.has(o) || /^\d+$/.test(o)) continue;
      res.push({ o, vaegt });
    }
    return res;
  }

  // Antal tastefejl mellem to ord. To bogstaver byttet om tæller som én.
  function afstand(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }

  // Samme ord med en anden endelse, fx "frisør" og "frisøren".
  function sammeEndelse(a, b) {
    const [k, l] = a.length <= b.length ? [a, b] : [b, a];
    return k.length >= 3 && l.startsWith(k) && ENDELSER.has(l.slice(k.length));
  }

  const KENDTE_ORD = new Set(EMNER.flatMap((e) => e.ord));
  const tastefejl = (ny, gl) => {
    const [kort, lang] = [Math.min(ny.length, gl.length), Math.max(ny.length, gl.length)];
    if (kort < 4 || lang < 5 || KENDTE_ORD.has(ny) || ny[0] !== gl[0]) return false;
    return afstand(ny, gl) <= (kort >= 8 ? 2 : 1);
  };

  // Hvor meget ligner to ord hinanden (0 til 1)?
  function ordLighed(ny, gl) {
    if (ny === gl) return 1;
    if (sammeEndelse(ny, gl)) return 0.9;
    if (Math.min(ny.length, gl.length) >= 4 && (ny.startsWith(gl) || gl.startsWith(ny))) return 0.8;
    return tastefejl(ny, gl) ? 0.7 : 0;
  }

  function noteLighed(nye, gamle) {
    let point = 0;
    let fundet = 0;
    const brugt = new Set();
    for (const n of nye) {
      let bedst = 0;
      let nr = -1;
      gamle.forEach((g, i) => {
        const l = brugt.has(i) ? 0 : ordLighed(n.o, g.o) * Math.min(n.vaegt, g.vaegt);
        if (l > bedst) { bedst = l; nr = i; }
      });
      if (nr >= 0) { brugt.add(nr); point += bedst; fundet += 1; }
    }
    if (point < 0.6) return 0;
    return point + (fundet === gamle.length ? 0.5 : 0) + (fundet === nye.length ? 0.25 : 0);
  }

  // Den kategori, der er brugt mest de seneste 3 gange. Står det lige, vinder den seneste.
  function hyppigste(brug) {
    const seneste = [...brug].sort((a, b) => b.dato.localeCompare(a.dato) || (b.oprettet || 0) - (a.oprettet || 0)).slice(0, 3);
    const antal = {};
    for (const p of seneste) antal[p.kategoriId] = (antal[p.kategoriId] || 0) + 1;
    const p = seneste.reduce((bedst, x) => (antal[x.kategoriId] > antal[bedst.kategoriId] ? x : bedst));
    return { kategoriId: p.kategoriId, retning: p.retning || 'ind', person: p.person || null, kilde: 'tidligere' };
  }

  const noteNoegle = (note) => rensTekst(note).trim() || String(note).trim().toLowerCase();

  // Kategoriens eget navn står i noten, fx "Transport til Aarhus". Flest ord vinder.
  function navneKategori(note, kategorier) {
    const nye = vigtigeOrd(note);
    let bedst = null;
    for (const k of kategorier) {
      const antal = vigtigeOrd(k.navn).filter((g) => g.o.length >= 3 && nye.some((n) => n.o === g.o || sammeEndelse(n.o, g.o))).length;
      if (antal && (!bedst || antal > bedst.antal)) bedst = { id: k.id, antal };
    }
    return bedst && bedst.id;
  }

  function emneKategori(note, kategorier, medTastefejl = true) {
    const ord = vigtigeOrd(note);
    let bedst = null;
    for (const emne of EMNER) {
      const type = (STANDARDKATEGORIER.find((k) => k.id === emne.kat) || {}).type;
      const egen = kategorier.find((k) => k.id !== emne.kat && k.type === type && !k.system
        && !STANDARDKATEGORIER.some((s) => s.id === k.id && s.navn === k.navn)
        && vigtigeOrd(k.navn).some((n) => emne.navne.some((e) => e === n.o || sammeEndelse(e, n.o))));
      const kat = egen || kategorier.find((k) => k.id === emne.kat);
      if (!kat) continue;
      for (const o of emne.ord) {
        let point = 0;
        if (indeholderOrd(note, o)) point = 1000 + o.length;
        else if (o.length >= 4 && ord.some((n) => sammeEndelse(n.o, o))) point = 500 + o.length;
        else if (medTastefejl && o.length >= 5 && ord.some((n) => tastefejl(n.o, o))) point = o.length;
        if (point && (!bedst || point > bedst.point)) bedst = { id: kat.id, point };
      }
    }
    return bedst && bedst.id;
  }

  // Finder en kategori ud fra noten. Det, brugeren selv har valgt før, vinder altid:
  // 1) samme note, 2) en note, der ligner, 3) kategoriens eget navn, 4) emnerne ovenfor.
  function foreslaa(note, poster, kategorier) {
    const noegle = noteNoegle(note);
    if (!noegle) return null;
    const mulige = kategorier.filter((k) => k.system !== 'overskud');
    const ids = new Set(mulige.map((k) => k.id));
    const grupper = new Map();
    for (const p of poster) {
      if (p.auto || !p.note || !ids.has(p.kategoriId)) continue;
      const n = noteNoegle(p.note);
      if (!grupper.has(n)) grupper.set(n, []);
      grupper.get(n).push(p);
    }
    if (grupper.has(noegle)) return hyppigste(grupper.get(noegle));

    const nye = vigtigeOrd(note);
    let top = 0;
    let ens = [];
    for (const [n, brug] of nye.length ? grupper : []) {
      const l = noteLighed(nye, vigtigeOrd(n));
      if (!l || l < top - 0.001) continue;
      if (l > top + 0.001) { top = l; ens = []; }
      ens.push(...brug);
    }
    if (ens.length) return hyppigste(ens);

    const uden = mulige.filter((k) => k.system !== 'udlaeg');
    const kid = navneKategori(note, uden) || emneKategori(note, uden);
    return kid ? { kategoriId: kid, retning: 'ind', person: null, kilde: 'noten' } : null;
  }

  // Gamle posteringer, der passer bedre til kategorien k, samlet pr. note. Kun samme type,
  // og aldrig fra kategorier, som appens regler bruger (fx opsparingskontoen).
  function passerTil(k, poster, kategorier) {
    const km = Object.fromEntries(kategorier.map((x) => [x.id, x]));
    const uden = kategorier.filter((x) => !['overskud', 'udlaeg'].includes(x.system));
    const grupper = new Map();
    for (const p of poster) {
      const nu = km[p.kategoriId];
      if (p.auto || !p.note || !nu || nu.id === k.id || nu.type !== k.type || nu.system) continue;
      const n = noteNoegle(p.note);
      if (!grupper.has(n)) {
        const passer = navneKategori(p.note, [k]) === k.id || emneKategori(p.note, uden, false) === k.id;
        grupper.set(n, passer ? { noegle: n, note: p.note, poster: [] } : null);
      }
      if (grupper.get(n)) grupper.get(n).poster.push(p);
    }
    return [...grupper.values()].filter(Boolean).sort((a, b) => b.poster.length - a.poster.length);
  }

  // ---------- Søgning ----------
  // Skrives der et tal, giver det en funktion, der tjekker et beløb: "248" finder 248,00-248,99,
  // og "248,5" finder 248,50-248,59. Ellers null.
  function beloebsSoegning(tekst) {
    let s = String(tekst).toLowerCase().replace(/\s|kr\.?$/g, '');
    if (/^\d{1,3}(\.\d{3})+(,\d{0,2})?$/.test(s)) s = s.replace(/\./g, '');
    const m = /^(\d+)(?:[.,](\d{0,2}))?$/.exec(s);
    if (!m) return null;
    return (beloeb) => {
      const [hel, dec] = Math.abs(beloeb).toFixed(2).split('.');
      return hel === String(Number(m[1])) && dec.startsWith(m[2] || '');
    };
  }

  // Finder posteringer ud fra note, kategori, person eller beløb. Alle ord skal passe.
  // Kun hvis intet passer præcist, prøves tastefejl og andre endelser ("Nettto" finder "Netto").
  // Hvert fund er { p, dele }, hvor dele er det, der tæller i summen. Passer kun kategorien,
  // tæller kun den del af et delt udlæg, der ligger på kategorien.
  function soeg(tekst, poster, kategorier) {
    const km = Object.fromEntries(kategorier.map((k) => [k.id, k]));
    const ord = rensTekst(tekst).trim().split(' ').filter(Boolean);
    const beloeb = beloebsSoegning(tekst);
    if (!ord.length) return [];
    // Korte ord skal passe med starten af et ord, så "is" ikke finder "Frisør".
    const praecis = (o, t) => (o.length < 4 ? t.includes(` ${o}`) : t.includes(o));
    const ligner = (o, t) => praecis(o, t) || t.trim().split(' ').some((x) => ordLighed(o, x) >= 0.7);
    const find = (passer) => {
      const fund = [];
      for (const p of poster) {
        const navn = (kid) => (km[kid] ? km[kid].navn : '');
        const egne = rensTekst(`${p.note || ''} ${p.person || ''}`);
        const kats = rensTekst(`${navn(p.kategoriId)} ${p.egenDel > 0 ? navn(p.egenKategoriId) : ''}`);
        const alle = dele(p);
        if ((beloeb && beloeb(p.beloeb)) || ord.every((o) => passer(o, egne))) fund.push({ p, dele: alle });
        else if (ord.every((o) => passer(o, `${egne}${kats}`))) {
          const kunKat = ord.filter((o) => !passer(o, egne));
          fund.push({ p, dele: alle.filter(([kid]) => kunKat.every((o) => passer(o, rensTekst(navn(kid))))) });
        }
      }
      return fund;
    };
    const fund = find(praecis);
    return fund.length || beloeb ? fund : find(ligner);
  }

  // De noter, der er brugt flest gange, skrevet som sidste gang.
  function hyppigeNoter(poster, antal) {
    const grupper = new Map();
    for (const p of poster) {
      if (p.auto || !p.note) continue;
      const n = noteNoegle(p.note);
      const g = grupper.get(n) || { note: p.note, dato: p.dato, antal: 0 };
      g.antal += 1;
      if (p.dato >= g.dato) { g.note = p.note; g.dato = p.dato; }
      grupper.set(n, g);
    }
    return [...grupper.values()].sort((a, b) => b.antal - a.antal || b.dato.localeCompare(a.dato)).slice(0, antal).map((g) => g.note);
  }

  // Accepterer både "1.234,50", "1234,5" og "12.5". Alle decimaler bevares (bruges til antal).
  function parseTal(tekst) {
    let s = String(tekst).trim().replace(/\s|kr\.?/gi, '');
    if (s === '') return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  // Beløb i kroner: højst to decimaler.
  const parseBeloeb = (tekst) => afrund(parseTal(tekst));

  // Tal som tekst med komma og uden "1e-8", så små antal kan rettes igen.
  function talTekst(n) {
    const m = /^(-?)(\d)(?:\.(\d+))?e-(\d+)$/.exec(String(n));
    return (m ? `${m[1]}0.${'0'.repeat(m[4] - 1)}${m[2]}${m[3] || ''}` : String(n)).replace('.', ',');
  }

  // Antal på listen: højst 4 decimaler.
  const formatAntal = (n) => (n > 0 && n < 0.0001 ? 'under 0,0001' : new Intl.NumberFormat('da-DK', { maximumFractionDigits: 4 }).format(n));

  // Kurser under 1 kr. vises med flere decimaler, fx "0,00012 kr."
  function formatKurs(n) {
    if (!(n > 0 && n < 1)) return formatKr(n);
    const decimaler = Math.min(20, 2 - Math.floor(Math.log10(n)));
    return new Intl.NumberFormat('da-DK', { style: 'currency', currency: 'DKK', minimumFractionDigits: 2, maximumFractionDigits: decimaler }).format(n);
  }

  const kr = new Intl.NumberFormat('da-DK', { style: 'currency', currency: 'DKK' });
  const krHele = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 });
  // hele = true giver fx "13.000" uden decimaler og "kr." til smalle tabeller.
  const formatKr = (n, hele = false) => (hele ? krHele.format(n || 0) : kr.format(n || 0));

  return {
    TYPER, STANDARDKATEGORIER, idag, maaned, formatDato, formatTidspunkt, flytMaaned, maanedsListe, maanedNavn,
    fortegnsBeloeb, maanedstal, beregnOverskud, likvidBeholdning, parseBeloeb, parseTal, talTekst, formatAntal, formatKurs, formatKr, afrund,
    erUdlaeg, skylder, dele, tilGode, foreslaa, passerTil, noteNoegle, soeg, hyppigeNoter,
    INTERVALLER, gentagDato, forfaldneDatoer, naesteDato, kommendeDatoer,
  };
})();
