// Opdateringsnoter. Den nyeste version står øverst, og nummeret følger VERSION i sw.js.
// Teksten skal altid godkendes af brugeren, før den bygges ind (se CLAUDE.md).
const NOTER = [
  {
    version: 11,
    punkter: [
      'Appen hedder nu Perfina og viser, hvad der er nyt, efter hver opdatering.',
      'Du kan låse appen med en 4-cifret kode under Indstillinger. Den gælder kun denne telefon.',
      'Du kan regne direkte i beløbsfeltet, når du laver en postering, fx 129,95 + 45 × 2.',
      'Du kan skrive alle de decimaler, du vil, i antallet under Formue, fx 0,008 BTC.',
      'Du kan gå frem til kommende måneder og se de faste posteringer, der er på vej.',
      'Din saldo tæller først en postering med, når datoen er nået.',
      'Faste posteringer har fået nye knapper, og du kan nu rette alt, ikke kun beløbet.',
      'Appen er bedre til at foreslå kategorier, også når noten kun ligner en, du har brugt før.',
      'Du skal nu selv vælge en kategori, hvis appen ikke har et forslag.',
      'Når du laver en ny kategori, kan appen flytte gamle posteringer, der passer til den.',
      'Siderne har fået nye overskrifter, og menuen i bunden har fået ikoner.',
    ],
  },
];
const APP_VERSION = NOTER[0].version;
