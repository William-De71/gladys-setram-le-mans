// Builds the widget contents of the illustrations with the integration's own
// code: node gen.mjs <repo> <out.json> (run by render.sh)
//
// The departures widget at Gares, on a real Sunday afternoon in Le Mans: the
// open data of SETRAM read on 2026-12-06 at 13:35 (Paris) and kept in
// test/fixtures (the GTFS of the trips of that hour and a half, the trip
// updates of that minute) go through the real code (src/gtfs.js,
// src/departures.js) and the real widget builder (src/widgets.js): both
// trams, the tempo T3 and the buses of every platform in real time. Nothing
// is added, nothing removed: no trip of Gares was cancelled at that minute.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [repo, out] = process.argv.slice(2);
const load = (path) => import(pathToFileURL(`${repo}/${path}`).href);
const { buildDeparturesWidget } = await load('src/widgets.js');
const { LANGUAGES } = await load('src/i18n.js');
const { NOW, TZ, fixturePassages } = await load('test/helpers/fixtures.js');
const manifest = JSON.parse(readFileSync(`${repo}/gladys-assistant-integration.json`, 'utf8'));

// The vehicles at the platform at that very minute are left out, so the
// picture shows waits rather than "approaching".
const passages = (await fixturePassages('Gares')).filter((p) => p.at >= NOW + 90 * 1000);

const contents = {};
for (const language of LANGUAGES) {
  contents[language] = {
    departures: buildDeparturesWidget({
      title: 'Gares',
      passages,
      readAt: NOW,
      count: 8,
      language,
      now: NOW,
      timeZone: TZ,
    }),
  };
}
const widgets = Object.fromEntries(
  manifest.widgets.map((w) => [w.key, { icon: w.icon, label: w.label }]),
);
writeFileSync(out, JSON.stringify({ now: NOW, widgets, contents }));
