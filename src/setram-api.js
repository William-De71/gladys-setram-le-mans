// -----------------------------------------------------------------------------
// HTTP client of the open data of SETRAM, the trams and buses of Le Mans
// Métropole, published on the Mecatran platform:
// https://transport.data.gouv.fr/datasets/gtfs-du-reseau-des-transports-bus-et-tramway-setram-circulant-sur-le-territoire-le-mans-metropole
// Licence Ouverte 2.0 (Etalab). The Mecatran URLs carry an `apiKey`, the
// public key that SETRAM publishes with the dataset (no account, no key of
// the user's own). Two sources:
//   GTFS_URL          the timetable of the urban and school lines (2.6 MB
//                     zip, stop_times.txt 19 MB once inflated): asked at most
//                     daily with If-None-Match (the server sends an ETag, no
//                     Last-Modified), 304 when unchanged, nothing downloaded;
//   TRIP_UPDATES_URL  GTFS-RT trip updates of the whole network (about
//                     80 KB: the trips of the next hour and a half): ONE
//                     request for every followed stop.
// SETRAM publishes no service alerts in its open data (its alert feed has
// never held one).
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { decodeFeed } from './gtfs-rt.js';

// The public key of the dataset (transport.data.gouv.fr publishes it in the
// URLs of the resources); another one may be given if SETRAM changes it.
const API_KEY = process.env.SETRAM_API_KEY || '73334a124f3a1654141d6979113106450f291d15';
const GTFS_URL =
  process.env.SETRAM_GTFS_URL ||
  `https://eur.mecatran.com/utw/ws/gtfsfeed/static/lemans?apiKey=${API_KEY}&type=gtfs_setram_urbsco`;
const TRIP_UPDATES_URL =
  process.env.SETRAM_TRIP_UPDATES_URL ||
  `https://eur.mecatran.com/utw/ws/gtfsfeed/realtime/lemans?apiKey=${API_KEY}`;
const TIMEOUT_MS = 20000;
const GTFS_TIMEOUT_MS = 120000;
// The zip is about 2.6 MB: anything far bigger is not the timetable.
const GTFS_MAX_BYTES = 64 * 1024 * 1024;
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const USER_AGENT = `gladys-setram-le-mans/${version} (+https://github.com/William-De71/gladys-setram-le-mans)`;

const ENDPOINTS = {
  GTFS: 'gtfs',
  TRIP_UPDATES: 'trip_updates',
};

class SetramError extends Error {
  /**
   * @param {string} kind - `busy`, `unreachable` or `invalid`.
   * @param {string} message - The detail.
   * @param {object} [extra] - `{ status }`.
   */
  constructor(kind, message, { status = null } = {}) {
    super(message);
    this.name = 'SetramError';
    this.kind = kind;
    this.status = status;
  }
}

/**
 * @description The fingerprint of a zip.
 * @param {Buffer} bytes - The archive.
 * @returns {string} Its SHA-1, in hex.
 */
const fingerprint = (bytes) => createHash('sha1').update(bytes).digest('hex');

/**
 * @description A client of the open data of SETRAM.
 * @param {object} [options] - Options.
 * @param {Function} [options.fetch] - The fetch function (tests).
 * @param {Function} [options.now] - `() => number` in ms.
 * @param {string} [options.gtfsUrl] - The timetable (tests, end-to-end runs).
 * @param {string} [options.tripUpdatesUrl] - The trip updates (same).
 * @returns {object} The methods, and `requests` for the diagnostic.
 */
function createSetramClient({
  fetch: fetchFn = globalThis.fetch,
  now = () => Date.now(),
  gtfsUrl = GTFS_URL,
  tripUpdatesUrl = TRIP_UPDATES_URL,
} = {}) {
  // Requests made, per endpoint, for the diagnostic.
  const requests = { total: 0, byEndpoint: {}, failed: 0, notModified: 0, last: null };

  /**
   * @description Get a file of the open data.
   * @param {string} endpoint - ENDPOINTS, for the counters.
   * @param {string} url - The URL.
   * @param {object} [options] - `{ timeout, headers }`.
   * @returns {Promise<Response>} The answer (200, or 304 to a conditional
   * request).
   */
  async function call(endpoint, url, { timeout = TIMEOUT_MS, headers = {} } = {}) {
    requests.total += 1;
    requests.byEndpoint[endpoint] = (requests.byEndpoint[endpoint] ?? 0) + 1;
    requests.last = now();
    let response;
    try {
      response = await fetchFn(url, {
        headers: { 'user-agent': USER_AGENT, ...headers },
        signal: AbortSignal.timeout(timeout),
      });
    } catch (err) {
      requests.failed += 1;
      throw new SetramError('unreachable', err.cause?.code ?? err.message);
    }
    if (response.status === 304) {
      requests.notModified += 1;
      return response;
    }
    if (!response.ok) {
      requests.failed += 1;
      let kind = 'unreachable';
      if (response.status === 429 || response.status === 503) {
        kind = 'busy';
      } else if (response.status >= 400 && response.status < 500) {
        kind = 'invalid';
      }
      throw new SetramError(kind, `${endpoint}: HTTP ${response.status}`, {
        status: response.status,
      });
    }
    return response;
  }

  /**
   * @description The bytes of an answer.
   * @param {string} endpoint - ENDPOINTS.
   * @param {Response} response - The answer.
   * @param {number} [max] - The largest accepted size.
   * @returns {Promise<Buffer>} The bytes.
   */
  async function bytesOf(endpoint, response, max = GTFS_MAX_BYTES) {
    let body;
    try {
      body = Buffer.from(await response.arrayBuffer());
    } catch (err) {
      requests.failed += 1;
      throw new SetramError('unreachable', `${endpoint}: ${err.message}`);
    }
    if (body.length > max) {
      requests.failed += 1;
      throw new SetramError('invalid', `${endpoint}: ${body.length} bytes`);
    }
    return body;
  }

  return {
    requests,
    /**
     * @description The timetable, when it changed.
     * @param {string} [known] - The version of the copy kept: `etag:` and
     * its ETag, its Last-Modified, or (from a server with neither) its
     * SHA-1.
     * @returns {Promise<{ zip: Buffer, version: string }|null>} The archive
     * and its version, null when it is the copy kept.
     */
    gtfs: async (known = '') => {
      const headers = {};
      if (known.startsWith('etag:')) {
        // Mecatran sends its ETag without quotes and answers 304 only when
        // it comes back exactly as sent.
        headers['if-none-match'] = known.slice(5);
      } else if (known && !/^[0-9a-f]{40}$/.test(known)) {
        headers['if-modified-since'] = known;
      }
      const response = await call(ENDPOINTS.GTFS, gtfsUrl, { timeout: GTFS_TIMEOUT_MS, headers });
      if (response.status === 304) {
        return null;
      }
      const zip = await bytesOf(ENDPOINTS.GTFS, response);
      const etag = response.headers.get('etag');
      const version = etag
        ? `etag:${etag}`
        : response.headers.get('last-modified') || fingerprint(zip);
      if (known && version === known) {
        requests.notModified += 1;
        return null;
      }
      return { zip, version };
    },
    /**
     * @description The trip updates of the whole network.
     * @returns {Promise<object>} `{ timestamp, tripUpdates }`.
     */
    tripUpdates: async () => {
      const response = await call(ENDPOINTS.TRIP_UPDATES, tripUpdatesUrl);
      const body = await bytesOf(ENDPOINTS.TRIP_UPDATES, response, 8 * 1024 * 1024);
      try {
        return decodeFeed(body);
      } catch (err) {
        requests.failed += 1;
        throw new SetramError('invalid', `${ENDPOINTS.TRIP_UPDATES}: ${err.message}`);
      }
    },
  };
}

export {
  API_KEY,
  GTFS_URL,
  TRIP_UPDATES_URL,
  USER_AGENT,
  ENDPOINTS,
  SetramError,
  fingerprint,
  createSetramClient,
};
