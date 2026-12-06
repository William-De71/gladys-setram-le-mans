import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  fold,
  slug,
  lineOf,
  byLine,
  groupStops,
  findLine,
  findStop,
  shortId,
  searchStops,
  gtfsDate,
  createNetwork,
  MODES,
} from '../src/network.js';
import { readGtfs } from '../src/gtfs.js';
import { createSetramClient } from '../src/setram-api.js';
import { createStore } from '../src/store.js';
import { newDaySince } from '../src/time.js';
import {
  GTFS_ZIP,
  NOW,
  TZ,
  fakeSetram,
  makeZip,
  gtfsFiles,
  GTFS_URL,
  TRIP_UPDATES_URL,
  storePath,
  silent,
  GTFS_ETAG,
} from './helpers/fixtures.js';
import { fingerprint } from '../src/setram-api.js';

const reference = await readGtfs(GTFS_ZIP);
const lines = reference.routes.map(lineOf).sort(byLine);
const stops = groupStops(reference.stops, reference.linesByStop);

test('names folded for comparisons, slugs for the ids', () => {
  assert.equal(fold('Antarès-Stade Marie Marvingt'), 'antares stade marie marvingt');
  assert.equal(fold('Comtes du Maine-Off. de Tourisme'), 'comtes du maine off de tourisme');
  assert.equal(slug("Logis de l'Huisne"), 'logis-de-l-huisne');
  assert.equal(slug('Bollée'), 'bollee');
  assert.equal(gtfsDate(NOW, TZ), '20261206');
  // The short form of a GTFS id: SETRAM sends plain ids.
  assert.equal(shortId('1027'), '1027');
  assert.equal(shortId('LEMANS:StopPoint:1027'), '1027');
  assert.equal(shortId(''), '');
});

test('lines: route id, public name, mode and colour, in the order of SETRAM', () => {
  assert.deepEqual(
    lines.find((line) => line.name === 'C4'),
    {
      id: 'C4',
      name: 'C4',
      longName: 'St-Joseph/St-Georges - Bellevue-Hauts de Coulaines',
      mode: MODES.BUS,
      color: '#009CBC',
      order: 2009,
    },
  );
  // The route_sort_order of SETRAM: the trams, the tempo T3 (a bus), the
  // chronoligne C4, the urban lines.
  assert.deepEqual(
    lines.map((line) => [line.name, line.mode]),
    [
      ['T1', 'tram'],
      ['T2', 'tram'],
      ['T3', 'bus'],
      ['C4', 'bus'],
      ['5', 'bus'],
      ['6', 'bus'],
      ['16', 'bus'],
      ['25', 'bus'],
    ],
  );
  // Without a sort order: the trams first, then the numbered lines, then
  // the others; any other route type is a bus.
  const plan = [
    { id: 'M', shortName: 'M', type: 3 },
    { id: '10B', shortName: '10B', type: 3 },
    { id: '10A', shortName: '10A', type: 3 },
    { id: '5', shortName: '5', type: 3 },
    { id: 'T2', shortName: 'T2', type: 0 },
    { id: 'T1', shortName: 'T1', type: 0 },
    { id: 'X', shortName: 'X', type: 6 },
  ]
    .map(lineOf)
    .sort(byLine);
  assert.deepEqual(
    plan.map((line) => line.name),
    ['T1', 'T2', '5', '10A', '10B', 'M', 'X'],
  );
  assert.equal(plan.find((line) => line.id === 'X').mode, MODES.BUS);
});

test('a line is typed the way users read it: its name first, its route id last', () => {
  const id = (typed) => findLine(lines, typed)?.id ?? null;
  assert.equal(id('T1'), 'T1');
  assert.equal(id('t1'), 'T1');
  assert.equal(id('tram 2'), 'T2');
  assert.equal(id('ligne T3'), 'T3');
  assert.equal(id('C4'), 'C4');
  assert.equal(id('ligne 5'), '5');
  assert.equal(id('bus 16'), '16');
  // A number alone names the tram of that number: no bus is numbered 1 to 3.
  assert.equal(id('1'), 'T1');
  assert.equal(id('2'), 'T2');
  // "Tramway" alone: two trams, none.
  assert.equal(id('Tramway'), null);
  // One tram only (another network): that one.
  const single = [lineOf({ id: 'T', shortName: 'T', type: 0 })];
  assert.equal(findLine(single, 'tram')?.id, 'T');
  // A route id that differs from its name is still found, last.
  const network = [...lines, lineOf({ id: 'FLEX_X', shortName: 'X', type: 3 })];
  assert.equal(findLine(network, 'X')?.id, 'FLEX_X');
  assert.equal(findLine(network, 'FLEX_X')?.id, 'FLEX_X');
  // Not in the fixture, or not a line: unknown.
  assert.equal(id('10A'), null);
  assert.equal(id('M'), null);
  assert.equal(id(''), null);
});

test('stops: the platforms of one name in one place, their codes and lines', () => {
  assert.equal(stops.length, 160);
  // Gares: both trams (1027, 1028), the tempo T3 and the buses.
  assert.deepEqual(
    stops.find((stop) => stop.name === 'Gares'),
    {
      code: 'gares',
      name: 'Gares',
      ids: ['1027', '1028', '1078', '1079', '2352'],
      platforms: ['1027', '1028', '1078', '1079', '2352'],
      lines: ['T1', 'T2', 'T3', 'C4', '16'],
      lat: 47.99569,
      lon: 0.19338,
    },
  );
  // République: the tram T1 and two buses (the line 23 calls there on
  // demand only on Sundays: no line).
  assert.deepEqual(stops.find((stop) => stop.name === 'République').lines, ['T1', '6', '25']);
  assert.deepEqual(stops.find((stop) => stop.name === 'Bollée').lines, ['5', '6', '25']);
  // Every code is unique; no homonym today.
  assert.equal(new Set(stops.map((stop) => stop.code)).size, stops.length);
  // A name in two places makes two stops, "-2" for the place of the
  // greater smallest platform id; the bays of the bus station join it.
  const homonyms = groupStops(
    [
      { id: '20', code: '', name: 'Mairie', lat: 48.0, lon: 0.19 },
      { id: '21', code: '', name: 'Mairie', lat: 48.0005, lon: 0.1905 },
      { id: '10', code: '', name: 'Mairie', lat: 48.05, lon: 0.24 },
      { id: '31', code: '', name: 'Guetteloup - Pôle Santé Sud', lat: 0, lon: 0 },
      { id: '32', code: '', name: 'Guetteloup-Pôle Santé Sud', lat: 0, lon: 0 },
      { id: '2348', code: '', name: 'Gare routière', lat: 47.99693, lon: 0.19032 },
      { id: '3226', code: '', name: 'Gare routière Quai L', lat: 47.99629, lon: 0.19066 },
      { id: '3227', code: '', name: 'Gare routière Quai K', lat: 47.99626, lon: 0.19073 },
    ],
    {},
  );
  assert.deepEqual(
    homonyms.map((stop) => [stop.code, stop.name, stop.ids]),
    [
      ['gare-routiere', 'Gare routière', ['2348', '3226', '3227']],
      ['guetteloup-pole-sante-sud', 'Guetteloup - Pôle Santé Sud', ['31', '32']],
      ['mairie', 'Mairie', ['10']],
      ['mairie-2', 'Mairie', ['20', '21']],
    ],
  );
});

test('a stop is typed by its name, a few of its words or a platform id', () => {
  const name = (typed) => findStop(stops, typed)?.name ?? null;
  assert.equal(name('Gares'), 'Gares');
  assert.equal(name('GARES'), 'Gares');
  assert.equal(name('republique'), 'République');
  assert.equal(name('Bollée'), 'Bollée');
  assert.equal(name('marie marvingt'), 'Antarès-Stade Marie Marvingt');
  assert.equal(name('tourisme'), 'Comtes du Maine-Off. de Tourisme');
  // The exact name wins over a longer one holding it.
  assert.equal(name('comtes du maine'), 'Comtes du Maine');
  // A platform id.
  assert.equal(name('1027'), 'Gares');
  assert.equal(name('2714'), 'République');
  // "Gares", "Gare routière", "Gare Champagné": the user says which.
  assert.equal(name('gare'), null);
  assert.equal(name('st'), null);
  assert.equal(name('Nulle part'), null);
  assert.equal(name(''), null);
  assert.deepEqual(
    searchStops(stops, 'gare').map((stop) => stop.name),
    ['Gare Champagné', 'Gare routière', 'Gares'],
  );
  assert.deepEqual(searchStops(stops, '  '), []);
});

/**
 * @description A network on the fake SETRAM, with its store.
 * @param {object} [options] - `{ path, clock }`.
 * @returns {Promise<object>} `{ network, api, fetch, store, clock, path }`.
 */
async function network({ path = storePath(), clock = { now: NOW } } = {}) {
  const fetch = fakeSetram();
  const api = createSetramClient({
    fetch,
    now: () => clock.now,
    gtfsUrl: GTFS_URL,
    tripUpdatesUrl: TRIP_UPDATES_URL,
  });
  const store = createStore({ path });
  await store.load();
  return {
    network: createNetwork({
      api,
      store,
      zipPath: join(dirname(path), 'setram-le-mans-gtfs.zip'),
      now: () => clock.now,
      isNewDay: (since) => newDaySince(since, clock.now, TZ),
      timeZone: TZ,
      logger: silent,
    }),
    api,
    fetch,
    store,
    clock,
    path,
  };
}

test('the timetable is read once, kept with the zip, asked again with If-None-Match', async () => {
  const first = await network();
  assert.equal((await first.network.lines()).length, 8);
  assert.equal((await first.network.stops()).length, 160);
  await first.network.resolveStop('bollee');
  assert.equal(first.fetch.calls.length, 1);
  assert.equal(first.store.data.network.version, `etag:${GTFS_ETAG}`);
  assert.ok(existsSync(join(dirname(first.path), 'setram-le-mans-gtfs.zip')));
  // A restart: the store and the zip, nothing downloaded.
  const restart = await network({ path: first.path });
  assert.equal((await restart.network.resolveLine('ligne 5')).id, '5');
  assert.equal(restart.fetch.calls.length, 0);
  // The next day (after 04:00): asked again, a 304, nothing read.
  restart.clock.now = NOW + 24 * 3600 * 1000;
  await restart.network.lines();
  assert.deepEqual(
    restart.fetch.calls.map((call) => [call.path, call.headers['if-none-match']]),
    [[GTFS_URL, GTFS_ETAG]],
  );
  assert.equal(restart.api.requests.notModified, 1);
  // A new timetable is read: a line less.
  const files = gtfsFiles();
  restart.fetch.state.zip = makeZip({
    ...files,
    'routes.txt': files['routes.txt']
      .split('\n')
      .filter((line) => !line.startsWith('25,'))
      .join('\n'),
  });
  restart.fetch.state.etag = 'mecatran-lemans-databundle-gtfs_setram_urbsco-16064';
  assert.equal((await restart.network.lines(true)).length, 7);
  assert.equal(
    restart.store.data.network.version,
    'etag:mecatran-lemans-databundle-gtfs_setram_urbsco-16064',
  );
  // A failure keeps what is known.
  restart.fetch.state.fail = 503;
  assert.equal((await restart.network.lines(true)).length, 7);
});

test('a server without ETag: the zip compared by its SHA-1', async () => {
  const { network: net, fetch, store } = await network();
  fetch.state.etag = '';
  await net.lines();
  assert.equal(store.data.network.version, fingerprint(GTFS_ZIP));
});

test('without anything kept, a failure is an error', async () => {
  const { network: net, fetch } = await network();
  fetch.state.fail = 'network';
  await assert.rejects(net.lines(), { kind: 'unreachable' });
});

test('the timetable of the stops: built from the zip, kept while it holds them', async () => {
  const { network: net } = await network();
  const republique = await net.resolveStop('republique');
  const station = await net.resolveStop('gares');
  const first = await net.timetable([republique]);
  assert.deepEqual(first.codes, ['republique']);
  // From yesterday (by the calendar) to six days ahead.
  assert.equal(first.from, '20261205');
  assert.equal(first.to, '20261212');
  assert.ok(first.rows.length > 10);
  assert.ok(first.rows.every(([, stopId]) => republique.ids.includes(stopId)));
  // Kept as is for the same stop.
  assert.equal(await net.timetable([republique]), first);
  // Another stop: both.
  const both = await net.timetable([station]);
  assert.deepEqual(both.codes, ['republique', 'gares']);
  assert.equal(net.describeTimetable().stops.length, 2);
  // The lines of its stop.
  assert.deepEqual(net.linesOfPlatform('1079'), ['T1', 'T2', 'T3', 'C4', '16']);
  assert.equal(net.peekLine('C4').name, 'C4');
  assert.equal(net.peekLine('T1').mode, 'tram');
  assert.equal(net.peekLine('T3').mode, 'bus');
});
