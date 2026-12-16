import {
  NewspaperArticle,
  NewspaperEdition,
  SEASON_LABELS_DE,
  WEATHER_LABELS_DE,
  WEEKDAYS_DE,
  WorldState,
} from './types';

function pickSeeded<T>(arr: readonly T[], salt: number): T {
  const idx = Math.abs(salt) % arr.length;
  return arr[idx];
}

const PAPER_INTROS = [
  'Die Redaktion blickt heute auf eine außergewöhnlich lebendige Stadtlage.',
  'Zwischen Altstadtgassen, Umlandhöfen und neuem Flughafen pulsiert das Leben.',
  'Unsere Korrespondenten berichten direkt aus den Vierteln der Metropole.',
  'Im Rathaus wie auf dem Marienplatz dreht sich heute alles um die Zukunft der Stadt.',
];

const WEATHER_COMMENTS: Record<string, string[]> = {
  sun: [
    'Strahlender Sonnenschein füllt Biergärten, Parks und Radwege.',
    'Klarer Himmel sorgt für beste Sicht bis weit ins Umland.',
  ],
  cloudy: [
    'Milde Wolkendecke lädt zu gemütlichen Einkaufsbummeln ein.',
    'Ruhiges Übergangswetter hält Verkehr und Baustellen im Plan.',
  ],
  rain: [
    'Regenschirme prägen die Gehwege – Cafés melden volle Tische.',
    'Nasser Asphalt mahnt Autofahrer zu Vorsicht an Zebrastreifen.',
  ],
  storm: [
    'Heftige Gewitterböen lassen Feuerwehr und Netz-Teams in Bereitschaft stehen.',
    'Blitze über dem Fluss – Behörden warnen vor überfluteten Uferstraßen.',
  ],
  heatwave: [
    'Klimaanlagen laufen auf Hochtouren, das Stromnetz ächzt unter der Hitze.',
    'Sengende Sonne treibt die Bürger in schattige Parks und U-Bahn-Schächte.',
  ],
  snow: [
    'Leiser Schneefall verwandelt Dächer und Parks in eine Winterlandschaft.',
    'Glatte Straßen bremsen den Berufsverkehr – die U-Bahn bleibt pünktlich.',
  ],
  fog: [
    'Dichter Morgennebel zieht vom Fluss bis zum Flughafen-Areal.',
    'Sichtweiten sinken – Streifenwagen bitten um angepasstes Tempo.',
  ],
};

/**
 * 100% procedural (zero-AI) German city newspaper generator ("Der Stadtkurier").
 * Produces varied headlines, journalistic phrasing, political coverage, economy/monopoly news,
 * health/crime reports, and citizen stories from live WorldState data.
 */
export function generateNewspaperEdition(world: WorldState): NewspaperEdition {
  const day = world.day;
  const salt = world.seed + day * 37 + world.birthsCount * 11 + world.arrestsCount * 17;
  const weekdayLabel = WEEKDAYS_DE[(day - 1) % 7];
  const seasonLabel = SEASON_LABELS_DE[world.season];
  const mayor = world.politics.mayor;
  const daysToElection = Math.max(0, world.politics.nextElectionDay - day);

  const sickCount = world.citizens.filter((c) => c.illness !== 'none').length;
  const homelessCount = world.citizens.filter((c) => c.homeless).length;
  const addictedCount = world.citizens.filter((c) => c.addiction >= 35).length;
  const prisonersCount = world.citizens.filter((c) => c.prisonTimer > 0).length;
  const touristsCount = world.citizens.filter((c) => c.role === 'tourist').length;
  const avgHappy =
    world.citizens.length > 0
      ? Math.round(world.citizens.reduce((s, c) => s + c.happiness, 0) / world.citizens.length)
      : 70;

  const articles: NewspaperArticle[] = [];

  // 1. TITELSTORY (Dynamically picks the biggest active story!)
  if (world.evacuationTimer > 0) {
    articles.push({
      section: 'TITELSTORY',
      headline: pickSeeded(
        [
          'AUSNAHMEZUSTAND: Stadt nach Reaktor-Zwischenfall in Evakuierung',
          'KRISENSTAB ALARMIERT: Sperrzone rund um das Atomkraftwerk eingerichtet',
        ],
        salt
      ),
      body: `Nach der dramatischen Kernschmelze laufen die Notfallpläne auf Hochtouren. Einsatzkräfte sichern die Zufahrtsstraßen, während das Rathaus zur sofortigen Räumung der betroffenen Viertel aufruft.`,
    });
  } else if (world.activeCityEvent) {
    const ev = world.activeCityEvent;
    const prefix = pickSeeded(['GROSSEREIGNIS:', 'LIVE AUS DER STADT:', 'SONDERBERICHT:'], salt);
    articles.push({
      section: 'TITELSTORY',
      headline: `${prefix} ${ev.title} bewegt die Metropole`,
      body: `${ev.description} ${pickSeeded(PAPER_INTROS, salt + 3)} Besonders rund um die zentralen Plätze sind tausende Schritte, Gespräche und Reaktionen spürbar.`,
    });
  } else if (sickCount >= 14) {
    articles.push({
      section: 'TITELSTORY',
      headline: pickSeeded(
        [
          `Infektionswelle: ${sickCount} Bürger melden sich krank`,
          `Kliniken und Arztpraxen unter Druck – ${sickCount} Erkrankte gezählt`,
        ],
        salt
      ),
      body: `In den Arztpraxen und Apotheken bilden sich spürbare Schlangen. Mediziner empfehlen Betroffenen, rechtzeitig Rezepte einzulösen und den Kontakt zu großen Menschenmengen zu meiden.`,
    });
  } else if (world.blackoutTiles > 18) {
    articles.push({
      section: 'TITELSTORY',
      headline: `Dunkle Straßenzüge: ${world.blackoutTiles} Blöcke ohne Stromversorgung`,
      body: `Bei einer Netzauslastung von ${world.powerUsagePct}% kam es zu spürbaren Abschaltungen. Die Entstörfahrzeuge arbeiten mit Hochdruck an der Wiederherstellung des Netzes.`,
    });
  } else {
    const happyTone =
      avgHappy >= 68
        ? pickSeeded(
            [
              `Goldene Tage im ${seasonLabel}: Zufriedenheit klettert auf ${avgHappy}%`,
              `Aufbruchstimmung zwischen Altstadt und Umland (${avgHappy}% Zufriedenheit)`,
            ],
            salt
          )
        : avgHappy >= 48
          ? pickSeeded(
              [
                `Zwischen Alltag und Wandel: So tickt die Stadt am ${weekdayLabel}`,
                `Solide Stimmung im ${seasonLabel} – Bürger diskutieren Mieten & Verkehr`,
              ],
              salt
            )
          : pickSeeded(
              [
                `Unmut auf den Straßen: Bürgerstimmung fällt auf kritische ${avgHappy}%`,
                `Protestlaune im Rathaus-Viertel – Kritik an Kurs und Lebenshaltungskosten`,
              ],
              salt
            );
    articles.push({
      section: 'TITELSTORY',
      headline: happyTone,
      body: `${pickSeeded(PAPER_INTROS, salt)} Aktuell zählen die Meldeämter ${world.citizens.length} Bewohner sowie ${touristsCount} Urlaubsgäste, die über den Flughafen anreisen.`,
    });
  }

  // 2. POLITIK & WAHLEN
  const electionPhrase =
    daysToElection === 0
      ? 'Heute öffnen die Wahllokale in allen Bezirken!'
      : daysToElection === 1
        ? 'Morgen entscheidet sich an der Wahlurne der weitere Kurs der Stadt.'
        : `In ${daysToElection} Tagen ruft das Wahlamt zur nächsten Bürgermeisterwahl.`;
  const proj = world.politics.voteProjection;
  articles.push({
    section: 'POLITIK',
    headline: pickSeeded(
      [
        `Bürgermeister ${mayor.name} (${mayor.party}) bei ${mayor.approval}% Zustimmung`,
        `Rathaus-Check: ${mayor.party} verteidigt Kurs vor Wahl an Tag ${world.politics.nextElectionDay}`,
        `Stimmungstest im Rathaus: ${mayor.name} setzt auf ${mayor.agenda}`,
      ],
      salt + 5
    ),
    body: `${electionPhrase} Aktuelle Umfragen sehen Links-Grün bei ${proj.left}%, die Mitte bei ${proj.center}% und Konservativ-Wirtschaft bei ${proj.right}%. ${world.politics.lastPolicyNote}`,
  });

  // 3. WIRTSCHAFT, MONOPOLE & ARBEITSMARKT
  const richest = [...world.citizens].sort((a, b) => b.money - a.money)[0];
  if (world.monopolyOwnerName) {
    articles.push({
      section: 'WIRTSCHAFT',
      headline: `Kartellamt blickt auf ${world.monopolyOwnerName}: Geschäftsimperium wächst weiter`,
      body: `Mit mehreren übernommenen Betrieben prägt ${world.monopolyOwnerName} zunehmend Preise und Innenstadtbild. Zugleich bleibt die Stadtkasse bei ${Math.round(world.treasury).toLocaleString('de-DE')} € und einem Steuersatz von ${world.settings.taxRate}%.`,
    });
  } else {
    articles.push({
      section: 'WIRTSCHAFT',
      headline: pickSeeded(
        [
          `Handel & Logistik: LKW-Lieferketten halten Markthallen und Läden gefüllt`,
          `Finanzbericht: Stadtkasse bei ${Math.round(world.treasury).toLocaleString('de-DE')} €`,
        ],
        salt + 9
      ),
      body: `${richest ? `Als wohlhabendster Bürger gilt derzeit ${richest.name} (${richest.job}) mit rund ${Math.round(richest.money).toLocaleString('de-DE')} €.` : ''} ${homelessCount > 0 ? `Sozialverbände warnen jedoch vor ${homelessCount} obdachlosen Bürgern in den Parks.` : 'Die Wohnungslage bleibt dank stabiler Mieten unter Kontrolle.'}`,
    });
  }

  // 4. STADTGESPRÄCH (Polizei, Sucht, Casino, Fitness, Familie)
  const latestNote = world.recentHeadlines[0];
  articles.push({
    section: 'STADTGESPRÄCH',
    headline: latestNote
      ? latestNote
      : pickSeeded(
          [
            `Polizeibericht: ${world.arrestsCount} Festnahmen und ${prisonersCount} Insassen in Haft`,
            `Gesellschaftsspiegel: ${world.birthsCount} Geburten, ${addictedCount} Suchtfälle in Betreuung`,
          ],
          salt + 13
        ),
    body: `Die Polizei meldet bislang ${world.arrestsCount} Festnahmen und ${Math.round(world.finesCollected).toLocaleString('de-DE')} € an eingenommenen Bußgeldern. Im Standesamt wurden ${world.birthsCount} Neugeborene und ${world.deathsCount} Trauerfälle registriert${addictedCount > 0 ? `, während die Entzugsklinik ${addictedCount} gefährdete Bürger im Blick behält.` : '.'}`,
  });

  // 5. CHRONIK (Recent highlights)
  const recentSnippet = world.events
    .slice(0, 3)
    .map((e) => `${e.timeLabel} Uhr: ${e.text}`)
    .join(' · ');
  articles.push({
    section: 'CHRONIK',
    headline: 'Kurz gemeldet aus den Vierteln',
    body: recentSnippet || 'Ruhiger Verlauf in allen Bezirken – keine besonderen Vorkommnisse.',
  });

  const weatherBrief = `${WEATHER_LABELS_DE[world.weather]} · ${pickSeeded(
    WEATHER_COMMENTS[world.weather] ?? WEATHER_COMMENTS.sun,
    salt + 7
  )}`;

  return {
    issueNumber: day,
    day,
    weekdayLabel,
    seasonLabel,
    mayorSummary: `${mayor.name} (${mayor.party}) · Wahl an Tag ${world.politics.nextElectionDay}`,
    weatherBrief,
    articles,
  };
}
