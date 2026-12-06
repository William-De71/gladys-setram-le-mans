// The widget contents pass the validator of the SDK (what the core would
// drop or truncate), in every language.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import {
  buildDeparturesWidget,
  messageContent,
  readCount,
  routeValue,
  BOARD_COUNT,
  WIDGETS,
} from '../src/widgets.js';
import { LANGUAGES } from '../src/i18n.js';
import { NOW, TZ, passage, fixturePassages } from './helpers/fixtures.js';

const GARES = await fixturePassages('Gares');
const REPUBLIQUE = await fixturePassages('République');
const BOLLEE = await fixturePassages('Bollée');

/**
 * @description Assert that the core would keep the content whole.
 * @param {object} content - The content.
 * @param {string} label - For the message.
 */
function assertValid(content, label) {
  assert.deepEqual(validateWidgetContent(content), [], label);
}

test('one widget only: the departures (SETRAM publishes no traffic)', () => {
  assert.deepEqual(WIDGETS, { DEPARTURES: 'departures' });
});

test('departures widget: one compact row per route, soonest first, in every language', () => {
  for (const language of LANGUAGES) {
    const content = buildDeparturesWidget({
      title: 'République',
      passages: REPUBLIQUE,
      readAt: NOW,
      count: 6,
      language,
      now: NOW,
      timeZone: TZ,
    });
    assertValid(content, language);
    const [heading, caption, status] = content.components;
    assert.equal(heading.text, 'République');
    assert.match(caption.text, /^SETRAM · .*13:35/);
    assert.equal(status.items.length, 4);
  }
  // République: the bus 25 at the platform now, the T1 both ways (a long
  // destination keeps its next trip only), the 6 beyond the hour.
  const republique = buildDeparturesWidget({
    title: 'République',
    passages: REPUBLIQUE,
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assert.deepEqual(
    republique.components[2].items.map((item) => [item.label, item.value, item.color]),
    [
      ['25 → Gare Champagné', 'À l’approche', 'success'],
      ['T1 → Université', '8 min · 20 min', 'success'],
      ['T1 → Antarès-Stade Marie Marvingt', '10 min', 'success'],
      ['6 → St-Martin', '14:45', 'success'],
    ],
  );
  // Gares: both trams, the C4 and the tempo T3; a delay under 5 minutes
  // keeps its row green.
  const gares = buildDeparturesWidget({
    title: 'Gares',
    passages: GARES,
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assert.deepEqual(
    gares.components[2].items.map((item) => [item.label, item.value, item.color]),
    [
      ['T1 → Antarès-Stade Marie Marvingt', '1 min', 'success'],
      ['T1 → Université', '3 min · 15 min', 'success'],
      ['T2 → Espal-Arche de la Nature', '7 min · 21 min', 'success'],
      ['C4 → Bellevue-Hauts de Coulaines', '7 min', 'success'],
      ['T2 → Bellevue-Hauts de Coulaines', '11 min', 'success'],
      ['T3 → Allonnes-Bois Joli', '24 min · 54 min', 'success'],
    ],
  );
});

test('departures widget: a cancelled trip and a late one colour their row', () => {
  const passages = [
    passage({ time: '13:40', cancelled: true, trip: 'C1' }),
    passage({ time: '13:48', trip: 'C2' }),
    passage({ time: '13:38', line: '5', destination: 'Gazonfier', delay: 6 }),
    passage({ time: '13:42', line: 'T3', destination: 'République' }),
  ].sort((a, b) => a.at - b.at);
  const content = buildDeparturesWidget({
    title: 'Gares',
    passages,
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'troubled');
  assert.deepEqual(
    content.components[2].items.map((item) => [item.label, item.value, item.color]),
    [
      ['T3 → République', '6 min', 'success'],
      ['5 → Gazonfier', '8 min', 'warning'],
      ['T1 → Université', 'supprimé 13:40 · 12 min', 'warning'],
    ],
  );
});

test('departures widget: the two next trips, the cancellations of the hour, the colour of what is shown', () => {
  const rows = (passages) =>
    buildDeparturesWidget({
      title: 'Gares',
      passages: passages.sort((a, b) => a.at - b.at),
      readAt: NOW,
      count: 6,
      language: 'fr',
      now: NOW,
      timeZone: TZ,
    }).components[2].items.map((item) => [item.label, item.value, item.color]);
  // A short destination: room for two trips and a cancellation.
  const short = (fields) => passage({ destination: 'St-Martin', ...fields });
  // A cancellation after the two next trips is shown: it explains the orange.
  assert.deepEqual(
    rows([
      short({ time: '13:42' }),
      short({ time: '13:52' }),
      short({ time: '14:02', cancelled: true }),
    ]),
    [['T1 → St-Martin', '6 min · 16 min · supprimé 14:02', 'warning']],
  );
  // A cancellation between two trips does not hide the second one.
  assert.deepEqual(
    rows([
      short({ time: '13:42' }),
      short({ time: '13:52', cancelled: true }),
      short({ time: '14:02' }),
    ]),
    [['T1 → St-Martin', '6 min · supprimé 13:52 · 26 min', 'warning']],
  );
  // Beyond the hour, the same service day: still two trips.
  assert.deepEqual(rows([short({ time: '14:55' }), short({ time: '15:04' })]), [
    ['T1 → St-Martin', '14:55 · 15:04', 'success'],
  ]);
  // Too long for one line: the trip after the next goes first, then the
  // latest cancellations; the next trip that runs always stays.
  const far = (fields) => passage({ destination: 'Gare Champagné', ...fields });
  assert.deepEqual(
    rows([
      far({ time: '13:39', cancelled: true }),
      far({ time: '13:40', cancelled: true }),
      far({ time: '13:43' }),
      far({ time: '13:57' }),
    ]),
    [['T1 → Gare Champagné', 'supprimé 13:39 · 7 min', 'warning']],
  );
  // A row cut down to its next trip is no longer orange for what it hides.
  const longest = (fields) =>
    passage({
      destination: 'Antarès-Stade Marie Marvingt / Université / Bellevue-Hauts de Coulaines',
      ...fields,
    });
  assert.deepEqual(
    rows([longest({ time: '13:40', cancelled: true }), longest({ time: '13:43' })]).map(
      ([, value, color]) => [value, color],
    ),
    [['7 min', 'success']],
  );
});

test('departures widget: times beyond an hour, the next days, nothing announced', () => {
  const options = { language: 'en', now: NOW, timeZone: TZ };
  const late = [passage({ time: '13:42' }), passage({ time: '14:08', realtime: false })];
  assert.equal(routeValue(late, options), '6 min · 32 min');
  // Later today on the clock stays a plain time.
  assert.equal(routeValue([passage({ time: '15:04' })], options), '15:04');
  const timetable = (time) => passage({ time, realtime: false });
  assert.equal(routeValue([timetable('23:50')], options), '23:50');
  const sunday = buildDeparturesWidget({
    title: 'Université',
    passages: [timetable('29:55'), timetable('30:16')],
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(sunday, 'tomorrow');
  assert.equal(sunday.components[2].items[0].value, 'demain 05:55');
  assert.equal(routeValue([timetable('53:10')], options), 'Tue 05:10');
  const empty = buildDeparturesWidget({
    title: 'Université',
    passages: [],
    readAt: NOW,
    count: 6,
    language: 'de',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(empty, 'empty');
  assert.equal(
    empty.components[1].text,
    'Keine Abfahrt angekündigt. SETRAM · aktualisiert um 13:35.',
  );
  assert.equal(empty.ttl_seconds, 300);
});

test('departures widget: several stops in one list, a row per stop then its routes', () => {
  const content = buildDeparturesWidget({
    boards: [
      {
        title: 'Gares',
        label: 'Gares',
        passages: GARES.filter((p) => p.lineId === 'T1'),
        readAt: NOW,
      },
      { title: 'Bollée', label: 'Bollée', passages: BOLLEE, readAt: NOW - 60000 },
      {
        title: 'Bellevue-Hauts de Coulaines',
        label: 'Bellevue-Hauts de Coulaines',
        passages: [],
        readAt: NOW,
      },
    ],
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'several');
  const [heading, caption, status] = content.components;
  // Cut to the length the core keeps.
  assert.equal(heading.text, 'Gares · Bollée · Bellevue-Hauts de Coul…');
  assert.equal(caption.text, 'SETRAM');
  assert.equal(status.items[0].icon, 'map-pin');
  assert.equal(status.items[0].value, 'lu à 13:35');
  // Ten rows at most: each stop keeps its row, its routes share the rest.
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value]),
    [
      ['Gares', 'lu à 13:35'],
      ['T1 → Antarès-Stade Marie Marvingt', '1 min'],
      ['T1 → Université', '3 min · 15 min'],
      ['Bollée', 'lu à 13:34'],
      ['6 → St-Martin', '3 min · 14:53'],
      ['5 → Gazonfier', '20 min · 14:42'],
      ['Bellevue-Hauts de Coulaines', 'Aucun passage annoncé'],
    ],
  );
  assert.ok(status.items.length <= 10);
});

test('messages and settings', () => {
  assertValid(messageContent('Hello'), 'message');
  assert.equal(readCount(undefined, BOARD_COUNT), BOARD_COUNT.default);
  assert.equal(readCount('99', BOARD_COUNT), BOARD_COUNT.max);
  assert.equal(readCount(0, BOARD_COUNT), BOARD_COUNT.min);
});
