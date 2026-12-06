import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  zipEntries,
  readEntry,
  splitCsvLine,
  eachRow,
  gtfsSeconds,
  serviceDates,
  readGtfs,
  cleanName,
} from '../src/gtfs.js';
import { GTFS_ZIP, makeZip, gtfsFiles } from './helpers/fixtures.js';

test('a zip, deflated or stored, read through its central directory', async () => {
  for (const store of [false, true]) {
    const zip = makeZip({ 'a.txt': 'héllo', 'dir/b.txt': 'b' }, { store });
    const entries = zipEntries(zip);
    assert.deepEqual([...entries.keys()], ['a.txt', 'b.txt']);
    assert.equal((await readEntry(zip, entries, 'a.txt')).toString('utf8'), 'héllo');
    assert.equal(await readEntry(zip, entries, 'none.txt'), null);
  }
  assert.throws(() => zipEntries(Buffer.from('not a zip at all, not at all')), {
    kind: 'invalid',
  });
});

test('CSV: quotes, CRLF, a byte order mark', () => {
  assert.deepEqual(splitCsvLine('a,"b, c",d'), ['a', 'b, c', 'd']);
  assert.deepEqual(splitCsvLine('"say ""hi""",x'), ['say "hi"', 'x']);
  const rows = [];
  eachRow(Buffer.from('﻿id,name\r\n1,"Gare, Le Mans"\r\n\r\n2,GARES\r\n'), (row, column) =>
    rows.push([row[column('id')], row[column('name')]]),
  );
  assert.deepEqual(rows, [
    ['1', 'Gare, Le Mans'],
    ['2', 'GARES'],
  ]);
  eachRow(null, () => assert.fail('no row'));
});

test('GTFS times beyond midnight; the dates of the services', () => {
  assert.equal(gtfsSeconds('06:43:00'), 6 * 3600 + 43 * 60);
  assert.equal(gtfsSeconds('25:10:30'), 25 * 3600 + 10 * 60 + 30);
  assert.equal(gtfsSeconds('soon'), null);
  const calendar = Buffer.from(
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'WEEK,1,1,1,1,1,0,0,20261001,20261231\n',
  );
  const dates = Buffer.from(
    'service_id,date,exception_type\nWEEK,20261028,2\nSUN,20261101,1\nOLD,20250101,1\n',
  );
  assert.deepEqual(Object.fromEntries(serviceDates(calendar, dates, '20261026', '20261102')), {
    WEEK: ['20261026', '20261027', '20261029', '20261030', '20261102'],
    SUN: ['20261101'],
  });
});

test('names as written, spaces tidied', () => {
  assert.equal(cleanName('  Comtes  du Maine '), 'Comtes du Maine');
  assert.equal(cleanName('Antarès-Stade Marie Marvingt'), 'Antarès-Stade Marie Marvingt');
  assert.equal(cleanName(undefined), '');
});

test('the GTFS of SETRAM: reference data, then the departures of some platforms', async () => {
  const reference = await readGtfs(GTFS_ZIP);
  // The routes with their sort order; the route ids are the names; T1 and
  // T2 are trams (route_type 0), the tempo T3 a bus. The evening line
  // FLEX-SOIR A is left out, and the line 23, served on demand only on
  // Sundays, too.
  assert.deepEqual(
    reference.routes.map((route) => [route.id, route.shortName, route.type, route.sortOrder]),
    [
      ['T1', 'T1', 0, 1],
      ['T2', 'T2', 0, 2],
      ['T3', 'T3', 3, 5],
      ['C4', 'C4', 3, 2009],
      ['5', '5', 3, 2010],
      ['6', '6', 3, 2020],
      ['16', '16', 3, 3010],
      ['25', '25', 3, 3080],
    ],
  );
  // The platforms only: the stations (location_type 1, "PLA_GAREN") are
  // skipped.
  assert.equal(reference.stops.length, 286);
  assert.equal(reference.timetable, null);
  assert.ok(!reference.stops.some((stop) => stop.id.startsWith('PLA_')));
  assert.deepEqual(
    reference.stops.filter((stop) => stop.name === 'Gares').map((stop) => stop.id),
    ['1027', '1028', '1078', '1079', '2352'],
  );
  // The names as SETRAM writes them, accents included.
  assert.ok(reference.stops.some((stop) => stop.name === 'Bollée'));
  assert.ok(reference.stops.some((stop) => stop.name === 'Antarès-Stade Marie Marvingt'));
  // Gares: both trams at 1027 / 1028, the tempo T3 at 1078, buses at 1079.
  const lines = (id) => reference.linesByStop[id];
  assert.deepEqual(lines('1027'), ['T1', 'T2']);
  assert.deepEqual(lines('1078'), ['T3']);
  assert.deepEqual(lines('1079'), ['T3', 'C4', '16']);
  const ids = ['1027', '1028'];
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(ids),
    from: '20261206',
    to: '20261207',
  });
  assert.equal(timetable.rows.length, 34);
  assert.deepEqual(
    ids.map((id) => timetable.rows.filter((row) => row[1] === id).length),
    [20, 14],
  );
  // calendar.txt and calendar_dates.txt: the Sunday, then the Monday morning.
  assert.deepEqual(timetable.services, {
    'T-PS-2627A-HT-SE-PS-Semaine-30': ['20261207'],
    'T-PS-2627A-HT-DIRFN-Dimanche-71': ['20261206'],
  });
  // The destination: the name of the last stop ("UNIVERSITE" in the GTFS).
  assert.deepEqual(timetable.trips['5203211-T-PS-2627A-HT-DIRFN-Dimanche-71'], [
    'T1',
    'T-PS-2627A-HT-DIRFN-Dimanche-71',
    'Université',
    0,
  ]);
  for (const [tripId, stopId, seconds] of timetable.rows) {
    assert.ok(ids.includes(stopId));
    assert.ok(seconds >= 5 * 3600 && seconds <= 15 * 3600, `${tripId} ${seconds}`);
    const trip = timetable.trips[tripId];
    assert.ok(timetable.services[trip[1]].length > 0, tripId);
  }
  // A terminus is an arrival, never a departure: the last stop of a trip
  // (its highest stop_sequence).
  const files = gtfsFiles();
  const rows = files['stop_times.txt']
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => line.split(','));
  const tripId = rows.at(-1)[0];
  const last = rows
    .filter((row) => row[0] === tripId)
    .sort((a, b) => Number(b[4]) - Number(a[4]))[0];
  const { timetable: end } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set([last[3]]),
    from: '20261205',
    to: '20261212',
  });
  assert.ok(!end.rows.some(([id]) => id === last[0]));
});

test('on demand (pickup_type 2): never a departure', async () => {
  // The line 23 runs on demand on Sundays: its trip from République
  // (platform 2712) is in the GTFS with pickup_type 2 everywhere.
  const trip = '5208971-B-PS-2627B-HB-DI-PS-Dimanche-26';
  const files = gtfsFiles();
  assert.ok(files['stop_times.txt'].includes(`${trip},13:35:00,13:35:00,2712,1,,2,2,`));
  const range = { stopIds: new Set(['2712']), from: '20261206', to: '20261206' };
  const { timetable } = await readGtfs(GTFS_ZIP, range);
  assert.ok(!timetable.rows.some(([tripId]) => tripId === trip));
  // The same call turned regular by hand: a departure.
  const regular = files['stop_times.txt'].replace(
    `${trip},13:35:00,13:35:00,2712,1,,2,2,`,
    `${trip},13:35:00,13:35:00,2712,1,,0,0,`,
  );
  const { timetable: fixed } = await readGtfs(
    makeZip({ ...files, 'stop_times.txt': regular }),
    range,
  );
  assert.ok(fixed.rows.some(([tripId]) => tripId === trip));
});

test('the evening lines FLEX-SOIR, one trip per drop-off stop, are left out', async () => {
  const files = gtfsFiles();
  assert.ok(files['trips.txt'].includes('FLEXSOIR_A,FSDIMJF,FLEXSOIR_A_FSDIMJF_2019_22h40'));
  const reference = await readGtfs(GTFS_ZIP);
  assert.ok(!reference.routes.some((route) => /^FLEX/.test(route.id)));
  assert.ok(!Object.values(reference.linesByStop).flat().includes('FLEXSOIR_A'));
  const all = new Set(reference.stops.map((stop) => stop.id));
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: all,
    from: '20261206',
    to: '20261206',
  });
  assert.ok(!Object.keys(timetable.trips).some((tripId) => tripId.startsWith('FLEXSOIR')));
});

test('destinations: the last stop of the trip, whatever the headsign', async () => {
  const files = {
    'routes.txt': 'route_id,route_short_name,route_type\nR,9,3\n',
    'stops.txt':
      'stop_id,stop_name,stop_lat,stop_lon\nS1,Un,48.00,0.19\nS2,Deux Sèvres,48.01,0.19\n',
    'trips.txt':
      'route_id,service_id,trip_id,trip_headsign\nR,W,t1,DEUX SEVRES\nR,W,t2,Aller\nR,W,t3,\n',
    'calendar.txt':
      'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'W,1,1,1,1,1,1,1,20261201,20261231\n',
    'stop_times.txt':
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type\n' +
      't1,08:00:00,08:00:00,S1,1,0\nt1,08:05:00,08:05:00,S2,2,0\n' +
      't2,09:00:00,09:00:00,S1,1,\nt2,09:05:00,09:05:00,S2,2,\n' +
      't3,10:00:00,10:00:00,S1,1,2\nt3,10:05:00,10:05:00,S2,2,2\n',
  };
  const zip = makeZip(files);
  const reference = await readGtfs(zip);
  assert.deepEqual(reference.linesByStop, { S1: ['R'], S2: ['R'] });
  const { timetable } = await readGtfs(zip, {
    stopIds: new Set(['S1']),
    from: '20261203',
    to: '20261203',
  });
  assert.deepEqual(
    timetable.rows.map(([tripId]) => [tripId, timetable.trips[tripId][2]]),
    [
      ['t1', 'Deux Sèvres'],
      ['t2', 'Deux Sèvres'],
    ],
  );
  // A line on demand everywhere is no line.
  const onDemand = await readGtfs(
    makeZip({
      ...files,
      'stop_times.txt': files['stop_times.txt'].replace(/,0\n/g, ',2\n').replace(/,\n/g, ',2\n'),
    }),
  );
  assert.deepEqual(onDemand.routes, []);
});

test('a GTFS without its files is refused', async () => {
  await assert.rejects(readGtfs(makeZip({ 'agency.txt': 'agency_id\n1\n' })), {
    kind: 'invalid',
  });
});
