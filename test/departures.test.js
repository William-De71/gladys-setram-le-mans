import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  directionTerms,
  serviceStart,
  indexTripUpdates,
  applyRealtime,
  buildPassages,
  minutesLeft,
  upcomingPassages,
  cancelledPassages,
  routeOf,
} from '../src/departures.js';
import { decodeFeed } from '../src/gtfs-rt.js';
import {
  NOW,
  TRIP_UPDATES,
  encodeFeed,
  paris,
  passage,
  fixturePassages,
  GTFS_ZIP,
} from './helpers/fixtures.js';
import { readGtfs } from '../src/gtfs.js';
import { groupStops } from '../src/network.js';

const MINUTE = 60 * 1000;
const index = (tripUpdates) => indexTripUpdates(decodeFeed(encodeFeed({ tripUpdates })));

test('GTFS times count from noon minus 12 hours, even when the clocks change', () => {
  assert.equal(serviceStart('20261206'), Date.parse('2026-12-05T23:00:00Z'));
  // 25 October 2026: back to winter time at 03:00. Noon minus 12 hours is
  // 01:00 summer time, not midnight.
  assert.equal(serviceStart('20261025'), Date.parse('2026-10-24T23:00:00Z'));
  // The time of the fixture is 13:35:43 of the service day of the 6th.
  assert.equal(paris('13:35:43'), NOW);
  assert.deepEqual(directionTerms('Université | Gazonfier'), ['universite', 'gazonfier']);
  assert.deepEqual(directionTerms(''), []);
});

test('real time: the estimate of the platform closest to the timetable', () => {
  const scheduled = paris('13:40');
  const at = (minutes) => (scheduled + minutes * MINUTE) / 1000;
  const GARES = '1027';
  const VIADUCS = '1029';
  const REPUBLIQUE = '1055';
  const updates = index([
    {
      // A loop calls twice at one platform.
      tripId: '1',
      startDate: '20261206',
      stops: [
        { stopId: GARES, time: at(-40), delay: 0 },
        { stopId: VIADUCS, time: at(-5), delay: 0 },
        { stopId: GARES, time: at(3), delay: 180 },
        { stopId: GARES, time: at(2), delay: 120 },
      ],
    },
    { tripId: '2', startDate: '20261206', cancelled: true },
    // A skipped platform (no time: a diversion).
    { tripId: '3', startDate: '20261206', stops: [{ stopId: GARES, skipped: true }] },
    // A platform left out in the middle of a run: the platform before gives
    // its delay.
    {
      tripId: '4',
      startDate: '20261206',
      stops: [{ stopId: VIADUCS, time: at(-5) + 30, delay: 30 }],
    },
  ]);
  assert.equal(updates.get('1').startDate, '20261206');
  assert.deepEqual(applyRealtime(updates.get('1'), GARES, scheduled, NOW), {
    at: scheduled + 2 * MINUTE,
    realtime: true,
    cancelled: false,
    passed: false,
  });
  assert.equal(applyRealtime(updates.get('2'), GARES, scheduled, NOW).cancelled, true);
  // A cancelled trip of today says nothing of tomorrow.
  assert.equal(
    applyRealtime(updates.get('2'), GARES, scheduled + 24 * 60 * MINUTE, NOW).cancelled,
    false,
  );
  assert.equal(applyRealtime(updates.get('3'), GARES, scheduled + MINUTE, NOW).cancelled, true);
  // No update, or one of another day: the timetable only.
  assert.deepEqual(applyRealtime(undefined, GARES, scheduled, NOW), {
    at: scheduled,
    realtime: false,
    cancelled: false,
    passed: false,
  });
  assert.equal(
    applyRealtime(updates.get('1'), GARES, scheduled + 24 * 60 * MINUTE, NOW).realtime,
    false,
  );
  assert.deepEqual(applyRealtime(updates.get('4'), REPUBLIQUE, scheduled, NOW), {
    at: scheduled + 30000,
    realtime: true,
    cancelled: false,
    passed: false,
  });
  // A platform missing from the update of the run with no delay before it
  // (never seen with SETRAM), due within half an hour, is passed.
  const missing = index([{ tripId: '5', stops: [{ stopId: VIADUCS, time: at(-5) }] }]);
  assert.deepEqual(applyRealtime(missing.get('5'), REPUBLIQUE, scheduled, NOW), {
    at: scheduled,
    realtime: false,
    cancelled: false,
    passed: true,
  });
  // Due later, it keeps its timetable.
  assert.deepEqual(applyRealtime(missing.get('5'), REPUBLIQUE, scheduled + 35 * MINUTE, NOW), {
    at: scheduled + 35 * MINUTE,
    realtime: false,
    cancelled: false,
    passed: false,
  });
  // The run of another day (21 hours later) says nothing of it.
  assert.equal(
    applyRealtime(missing.get('5'), REPUBLIQUE, scheduled + 21 * 60 * MINUTE, NOW).passed,
    false,
  );
  // A start_date that is no date is ignored.
  assert.equal(index([{ tripId: '6', startDate: 'soon' }]).get('6').startDate, '');
});

test('the start_date of an update: another service day is not corrected', () => {
  const GARES = '1027';
  const timetable = {
    services: { W: ['20261206'] },
    trips: { t1: ['T1', 'W', 'Université', 0] },
    rows: [['t1', GARES, (13 * 60 + 40) * 60]],
  };
  const update = (startDate) =>
    index([
      {
        tripId: 't1',
        startDate,
        stops: [{ stopId: GARES, time: (paris('13:40') + 3 * MINUTE) / 1000, delay: 180 }],
      },
    ]);
  const today = buildPassages({
    timetable,
    stop: { ids: [GARES] },
    realtime: update('20261206'),
    now: NOW,
  });
  assert.deepEqual(
    today.map((p) => [p.trip, p.realtime, p.delay]),
    [['t1@20261206', true, 3]],
  );
  // The update of the run of the 5th: today keeps its timetable.
  const other = buildPassages({
    timetable,
    stop: { ids: [GARES] },
    realtime: update('20261205'),
    now: NOW,
  });
  assert.deepEqual(
    other.map((p) => [p.trip, p.realtime]),
    [['t1@20261206', false]],
  );
});

test('the real feed: a time and a delay per platform, from the first', async () => {
  const updates = indexTripUpdates(decodeFeed(TRIP_UPDATES));
  assert.equal(updates.size, 45);
  // The T1 towards Université due at 13:38:11 at Gares: 72 s late.
  const tram = updates.get('5203213-T-PS-2627A-HT-DIRFN-Dimanche-71');
  assert.equal(tram.startDate, '20261206');
  assert.deepEqual(
    tram.stops.find((stop) => stop.stopId === '1027'),
    { stopId: '1027', at: 1796560763000, delay: 72, skipped: false },
  );
  // Every platform from the first (those already left included); the first
  // with the departure (the arrival is the layover).
  assert.equal(tram.stops.length, 24);
  assert.deepEqual(tram.stops[0], {
    stopId: '1001',
    at: 1796559304000,
    delay: -296,
    skipped: false,
  });
  // The line 5 diverted: Bollée (2107) and two more platforms skipped.
  const diverted = updates.get('5208578-B-PS-2627B-HB-DI-PS-Dimanche-26');
  assert.deepEqual(
    diverted.stops.filter((stop) => stop.skipped).map((stop) => stop.stopId),
    ['2107', '2756', '2577'],
  );
  const gares = await fixturePassages('Gares');
  const timetable = await fixturePassages('Gares', { realtime: false });
  assert.equal(gares.length, timetable.length);
  assert.ok(timetable.every((p) => !p.realtime && p.delay === 0));
  assert.ok(gares.slice(0, 10).every((p) => p.realtime));
});

test('the passages of a real stop: timetable, real time, filters', async () => {
  const station = await fixturePassages('Gares');
  assert.equal(station.length, 29);
  assert.ok(station.every((p, i) => i === 0 || station[i - 1].at <= p.at));
  // The delay is the estimate minus the timetable.
  assert.deepEqual(
    station
      .slice(0, 5)
      .map((p) => [p.line, p.destination, p.realtime, p.delay, minutesLeft(p, NOW)]),
    [
      ['T1', 'Antarès-Stade Marie Marvingt', true, 0, 1],
      ['T1', 'Université', true, 1, 3],
      ['T2', 'Espal-Arche de la Nature', true, -1, 7],
      ['C4', 'Bellevue-Hauts de Coulaines', true, 0, 7],
      ['T2', 'Bellevue-Hauts de Coulaines', true, 3, 11],
    ],
  );
  // Every platform of the stop: both trams, the tempo T3, the C4, the 16.
  assert.deepEqual(new Set(station.map((p) => p.line)), new Set(['T1', 'T2', 'T3', 'C4', '16']));
  assert.ok(station.every((p) => p.at > NOW - 30000 && p.at <= NOW + 24 * 60 * MINUTE));
  const routes = Map.groupBy(station, routeOf);
  assert.ok([...routes.values()].every((list) => list.length <= 8));
  // Filters: the T1 towards Université at République; the line 5 at Bollée,
  // its diverted run towards Oasis cancelled.
  const tram = await fixturePassages('République', { lineId: 'T1', direction: 'universite' });
  assert.deepEqual(
    tram.slice(0, 3).map((p) => [p.trip.split('@')[0], p.realtime, p.delay]),
    [
      ['5203213-T-PS-2627A-HT-DIRFN-Dimanche-71', true, 1],
      ['5203214-T-PS-2627A-HT-DIRFN-Dimanche-71', true, 0],
      ['5203215-T-PS-2627A-HT-DIRFN-Dimanche-71', true, 0],
    ],
  );
  const line5 = await fixturePassages('Bollée', { lineId: '5' });
  assert.deepEqual(
    line5.map((p) => [p.destination, p.realtime, p.delay, p.cancelled]),
    [
      ['Gazonfier', true, 6, false],
      ['Oasis-Centre des Expositions', false, 0, true],
      ['Gazonfier', true, 10, false],
    ],
  );
  assert.deepEqual(buildPassages({ timetable: null, stop: { ids: [] }, now: NOW }), []);
});

test('a line silent for three hours: its first departure of the next 24 hours', async () => {
  const reference = await readGtfs(GTFS_ZIP);
  const stop = groupStops(reference.stops, reference.linesByStop).find((s) => s.name === 'Gares');
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(stop.ids),
    from: '20261205',
    to: '20261212',
  });
  // Sunday 20:00 (the fixture holds no evening): the first tempo and trams
  // of Monday.
  const list = buildPassages({ timetable, stop, now: paris('20:00') });
  assert.deepEqual(
    list.map((p) => [p.line, p.destination, p.trip, p.realtime, p.at]),
    [
      [
        'T3',
        'Allonnes-Bois Joli',
        '5206359-B-PS-2627B-HB-SE-PS-L-Ma-J-V-00@20261207',
        false,
        paris('29:05'),
      ],
      [
        'T2',
        'Bellevue-Hauts de Coulaines',
        '5186509-T-PS-2627A-HT-SE-PS-Semaine-30@20261207',
        false,
        paris('29:11:41'),
      ],
      [
        'T1',
        'Université',
        '5186513-T-PS-2627A-HT-SE-PS-Semaine-30@20261207',
        false,
        paris('29:16:11'),
      ],
    ],
  );
});

test('a cancelled trip or a skipped platform: a cancelled passage', async () => {
  // The real diversion of the line 5 at Bollée, and a T1 at Gares turned
  // into a cancelled trip by hand.
  const bollee = await fixturePassages('Bollée');
  assert.deepEqual(
    cancelledPassages(bollee, NOW).map((p) => [p.line, p.destination, p.realtime]),
    [['5', 'Oasis-Centre des Expositions', false]],
  );
  const reference = await readGtfs(GTFS_ZIP);
  const stop = groupStops(reference.stops, reference.linesByStop).find((s) => s.name === 'Gares');
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(stop.ids),
    from: '20261205',
    to: '20261212',
  });
  const realtime = index([
    { tripId: '5203213-T-PS-2627A-HT-DIRFN-Dimanche-71', startDate: '20261206', cancelled: true },
    {
      tripId: '5203214-T-PS-2627A-HT-DIRFN-Dimanche-71',
      startDate: '20261206',
      stops: [{ stopId: '1027', skipped: true }],
    },
  ]);
  const passages = buildPassages({ timetable, stop, realtime, now: NOW, lineId: 'T1' });
  assert.deepEqual(
    cancelledPassages(passages, NOW).map((p) => [p.trip.split('@')[0], p.destination, p.realtime]),
    [
      ['5203213-T-PS-2627A-HT-DIRFN-Dimanche-71', 'Université', false],
      ['5203214-T-PS-2627A-HT-DIRFN-Dimanche-71', 'Université', false],
    ],
  );
  assert.equal(upcomingPassages(passages, NOW).length, passages.length - 2);
});

test('an early vehicle gone from the platform is not announced', () => {
  const GARES = '1027';
  const timetable = {
    services: { W: ['20261206'] },
    trips: {
      t1: ['T1', 'W', 'Université', 0],
      t2: ['T1', 'W', 'Université', 0],
    },
    rows: [
      ['t1', GARES, (13 * 60 + 37) * 60],
      ['t2', GARES, (13 * 60 + 52) * 60],
    ],
  };
  const realtime = index([
    // t1 is ahead of its time: Gares is already left (its estimate in the
    // past).
    { tripId: 't1', stops: [{ stopId: GARES, time: NOW / 1000 - 60, delay: -137 }] },
    { tripId: 't2', stops: [{ stopId: GARES, time: (NOW + 16 * MINUTE) / 1000 + 17, delay: 0 }] },
  ]);
  const list = buildPassages({ timetable, stop: { ids: [GARES] }, realtime, now: NOW });
  assert.deepEqual(
    list.map((p) => [p.trip, p.realtime, p.delay]),
    [['t2@20261206', true, 0]],
  );
  // Without real time, the timetable.
  assert.equal(buildPassages({ timetable, stop: { ids: [GARES] }, now: NOW }).length, 2);
});

test('a trip leaving from two platforms of one stop is listed once', () => {
  const timetable = {
    services: { W: ['20261206'] },
    trips: { t1: ['C4', 'W', 'Bellevue-Hauts de Coulaines', 0] },
    rows: [
      ['t1', '1078', (13 * 60 + 40) * 60],
      ['t1', '1079', (13 * 60 + 42) * 60],
    ],
  };
  const list = buildPassages({
    timetable,
    stop: { ids: ['1078', '1079'] },
    now: NOW,
    lineName: (id) => id,
  });
  assert.deepEqual(
    list.map((p) => [p.line, p.platform]),
    [['C4', '1079']],
  );
});

test('waits, the passages to come, the cancelled ones', () => {
  const list = [
    passage({ time: '13:35' }),
    passage({ time: '13:44', cancelled: true }),
    passage({ time: '13:47' }),
  ];
  assert.equal(minutesLeft(list[2], NOW), 11);
  assert.equal(minutesLeft(list[0], NOW), 0);
  assert.deepEqual(
    upcomingPassages(list, NOW).map((p) => p.trip),
    ['T1-13:47'],
  );
  assert.deepEqual(
    cancelledPassages(list, NOW).map((p) => p.trip),
    ['T1-13:44'],
  );
  assert.equal(routeOf(list[0]), 'T1|universite');
  assert.equal(passage({ line: '25' }).lineId, '25');
});
