import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  API_KEY,
  createSetramClient,
  fingerprint,
  USER_AGENT,
  GTFS_URL,
  TRIP_UPDATES_URL,
} from '../src/setram-api.js';
import {
  fakeSetram,
  GTFS_ZIP,
  GTFS_ETAG,
  makeZip,
  GTFS_URL as TEST_GTFS_URL,
  TRIP_UPDATES_URL as TEST_TRIP_UPDATES_URL,
} from './helpers/fixtures.js';

const urls = {
  gtfsUrl: TEST_GTFS_URL,
  tripUpdatesUrl: TEST_TRIP_UPDATES_URL,
};

test('the official feeds of SETRAM by default', () => {
  // The Mecatran platform, with the public key of the dataset.
  assert.equal(API_KEY, '73334a124f3a1654141d6979113106450f291d15');
  assert.equal(
    GTFS_URL,
    `https://eur.mecatran.com/utw/ws/gtfsfeed/static/lemans?apiKey=${API_KEY}&type=gtfs_setram_urbsco`,
  );
  assert.equal(
    TRIP_UPDATES_URL,
    `https://eur.mecatran.com/utw/ws/gtfsfeed/realtime/lemans?apiKey=${API_KEY}`,
  );
  assert.match(USER_AGENT, /^gladys-setram-le-mans\//);
});

test('the timetable, then null on a 304 to If-None-Match; the feed decoded', async () => {
  const fetch = fakeSetram();
  const api = createSetramClient({ fetch, ...urls });
  const answer = await api.gtfs();
  // The version is the ETag of the platform.
  assert.equal(answer.version, `etag:${GTFS_ETAG}`);
  assert.equal(answer.zip.length, GTFS_ZIP.length);
  assert.equal(fetch.calls[0].headers['if-none-match'], undefined);
  // Unchanged: a 304, nothing downloaded; the ETag sent back as received.
  assert.equal(await api.gtfs(`etag:${GTFS_ETAG}`), null);
  assert.equal(fetch.calls[1].headers['if-none-match'], GTFS_ETAG);
  assert.equal(fetch.calls[1].headers['if-modified-since'], undefined);
  // A new zip, a new ETag: read again.
  fetch.state.zip = makeZip({ 'agency.txt': 'agency_id\n1\n' });
  fetch.state.etag = 'mecatran-lemans-databundle-gtfs_setram_urbsco-16064';
  const changed = await api.gtfs(`etag:${GTFS_ETAG}`);
  assert.equal(changed.version, 'etag:mecatran-lemans-databundle-gtfs_setram_urbsco-16064');
  assert.equal((await api.tripUpdates()).tripUpdates.length, 45);
  assert.deepEqual(api.requests.byEndpoint, { gtfs: 3, trip_updates: 1 });
  assert.equal(api.requests.notModified, 1);
  assert.deepEqual(
    fetch.calls.map((call) => call.path),
    [TEST_GTFS_URL, TEST_GTFS_URL, TEST_GTFS_URL, TEST_TRIP_UPDATES_URL],
  );
  assert.ok(fetch.calls.every((call) => call.headers['user-agent'] === USER_AGENT));
});

test('a version kept as a Last-Modified is asked with If-Modified-Since', async () => {
  const fetch = fakeSetram();
  const api = createSetramClient({ fetch, ...urls });
  await api.gtfs('Sat, 05 Dec 2026 18:30:00 GMT');
  assert.equal(fetch.calls[0].headers['if-modified-since'], 'Sat, 05 Dec 2026 18:30:00 GMT');
  assert.equal(fetch.calls[0].headers['if-none-match'], undefined);
});

test('a server without ETag: the SHA-1, compared after download', async () => {
  const fetch = fakeSetram();
  fetch.state.etag = '';
  const api = createSetramClient({ fetch, ...urls });
  const answer = await api.gtfs();
  const sha1 = createHash('sha1').update(GTFS_ZIP).digest('hex');
  assert.equal(answer.version, sha1);
  assert.equal(fingerprint(GTFS_ZIP), sha1);
  // A SHA-1 is no ETag: nothing conditional, the zip compared once received.
  assert.equal(await api.gtfs(sha1), null);
  assert.equal(fetch.calls[1].headers['if-none-match'], undefined);
  assert.equal(fetch.calls[1].headers['if-modified-since'], undefined);
  assert.equal(api.requests.notModified, 1);
  fetch.state.zip = makeZip({ 'agency.txt': 'agency_id\n1\n' });
  assert.notEqual((await api.gtfs(sha1)).version, sha1);
});

test('errors: unreachable, busy, invalid', async () => {
  const fetch = fakeSetram();
  const api = createSetramClient({ fetch, ...urls });
  fetch.state.fail = 'network';
  await assert.rejects(api.tripUpdates(), { kind: 'unreachable', message: 'ECONNREFUSED' });
  fetch.state.fail = 503;
  await assert.rejects(api.tripUpdates(), { kind: 'busy', status: 503 });
  fetch.state.fail = 404;
  await assert.rejects(api.gtfs(), { kind: 'invalid' });
  fetch.state.fail = null;
  fetch.state.tripUpdates = Buffer.from('<html>oops</html>');
  await assert.rejects(api.tripUpdates(), { kind: 'invalid' });
  assert.equal(api.requests.failed, 4);
});
