// The traps of the Gladys core that the fake Gladys does not catch
// (community feedback, thread 11005): a device is only polled with
// should_poll AND poll_frequency, every feature needs min / max / read_only /
// has_feedback, a wrong category / type pair shows no icon nor label, and a
// single invalid field rejects the whole discovery batch.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

import {
  stopKey,
  followedName,
  idsOf,
  parseExternalId,
  buildStopDevice,
  buildStopStates,
  DEVICE_TYPES,
} from '../src/device.js';
import { LANGUAGES } from '../src/i18n.js';
import { fakeGladys, NOW, TZ, passage } from './helpers/fixtures.js';

const GARES_T1 = {
  stop: { code: 'gares', name: 'Gares' },
  line: { id: 'T1', name: 'T1', mode: 'tram' },
  direction: 'Université',
};
GARES_T1.key = stopKey(GARES_T1.stop, GARES_T1.line, GARES_T1.direction);
GARES_T1.name = followedName(GARES_T1);
const GARE = {
  stop: { code: 'republique', name: 'République' },
  line: null,
  direction: '',
};
GARE.key = stopKey(GARE.stop, null, '');
GARE.name = followedName(GARE);
// The line 10A is the route "10A": the device uses its name.
const COMTES_10A = {
  stop: { code: 'comtes-du-maine', name: 'Comtes du Maine' },
  line: { id: '10A', name: '10A', mode: 'bus' },
  direction: '',
};
COMTES_10A.key = stopKey(COMTES_10A.stop, COMTES_10A.line, '');
COMTES_10A.name = followedName(COMTES_10A);
const PASSAGES = [
  passage({ time: '13:48', delay: 1 }),
  passage({ time: '14:03', delay: 0 }),
  passage({ time: '13:44', line: '10A', destination: 'Gazonfier' }),
];
const forStop = (list) => list.filter((entry) => entry.lineId === 'T1').sort((a, b) => a.at - b.at);

const devices = (language) => [
  buildStopDevice(fakeGladys, GARES_T1, language),
  buildStopDevice(fakeGladys, GARE, language),
  buildStopDevice(fakeGladys, COMTES_10A, language),
];

// Pairs with an icon and a label in the Gladys front (front/src/utils/consts.js).
const PAIRS = [
  [DEVICE_FEATURE_CATEGORIES.TEXT, DEVICE_FEATURE_TYPES.TEXT.TEXT, undefined],
  [
    DEVICE_FEATURE_CATEGORIES.DURATION,
    DEVICE_FEATURE_TYPES.DURATION.INTEGER,
    DEVICE_FEATURE_UNITS.MINUTES,
  ],
];
test('devices are never polled by Gladys: the integration has its own timer', () => {
  for (const device of devices('en')) {
    assert.equal(device.should_poll, false, device.external_id);
    assert.equal(device.poll_frequency, undefined);
  }
});

test('every feature carries min, max, read_only and has_feedback, in every language', () => {
  for (const language of LANGUAGES) {
    for (const device of devices(language)) {
      for (const feature of device.features) {
        for (const key of ['min', 'max']) {
          assert.equal(typeof feature[key], 'number', `${feature.external_id}.${key}`);
        }
        assert.ok(feature.min <= feature.max, feature.external_id);
        assert.equal(feature.read_only, true, feature.external_id);
        assert.equal(feature.has_feedback, false, feature.external_id);
        assert.ok(feature.name.length > 0 && feature.name.length <= 255);
      }
      const names = new Set(device.features.map((feature) => feature.name));
      assert.equal(names.size, device.features.length, 'every feature has its own name');
    }
  }
});

test('category / type / unit pairs known to the Gladys front, from the SDK constants', () => {
  for (const feature of devices('en').flatMap((device) => device.features)) {
    assert.ok(
      PAIRS.some(
        ([category, type, unit]) =>
          feature.category === category && feature.type === type && feature.unit === unit,
      ),
      `${feature.external_id}: ${feature.category}/${feature.type}/${feature.unit}`,
    );
  }
});

test('ids from the code of the stop, the line name and the direction; read back', () => {
  const [gares, republique, comtes] = devices('fr');
  assert.equal(gares.external_id, 'ext:setram-le-mans:stop:gares_t1_universite');
  assert.equal(gares.name, 'SETRAM Gares (T1 → Université)');
  assert.equal(gares.model, 'SETRAM');
  assert.equal(republique.external_id, 'ext:setram-le-mans:stop:republique');
  assert.equal(republique.name, 'SETRAM République');
  // The line name ("10A"), never the route id.
  assert.deepEqual(
    [comtes.external_id, comtes.name],
    ['ext:setram-le-mans:stop:comtes-du-maine_10a', 'SETRAM Comtes du Maine (10A)'],
  );
  assert.deepEqual(parseExternalId('ext:setram-le-mans:stop:republique:wait'), {
    type: 'stop',
    key: 'republique',
  });
  assert.deepEqual(parseExternalId('ext:setram-le-mans:stop:comtes-du-maine_10a'), {
    type: 'stop',
    key: 'comtes-du-maine_10a',
  });
  // No line device: a line id is not ours.
  assert.equal(parseExternalId('ext:setram-le-mans:line:t1'), null);
  assert.equal(parseExternalId('something'), null);
  // Other accents or case in the direction: the same device.
  assert.equal(stopKey(GARES_T1.stop, GARES_T1.line, 'UNIVERSITE'), GARES_T1.key);
  assert.deepEqual(
    gares.params.map((param) => [param.name, param.value]),
    [
      ['SETRAM_STOP', 'Gares'],
      ['SETRAM_LINE', 'T1'],
      ['SETRAM_DIRECTION', 'Université'],
    ],
  );
  assert.deepEqual(
    republique.params.map((param) => param.name),
    ['SETRAM_STOP'],
  );
});

test('stop states: the next passage, the two waits and the delay', () => {
  const states = buildStopStates(fakeGladys, GARES_T1, forStop(PASSAGES), {
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  const byKey = Object.fromEntries(
    states.map((s) => [s.device_feature_external_id.split(':').pop(), s.state ?? s.text]),
  );
  // 13:35:43: the tram of 13:48, 1 min late (13:49), then the one of 14:03.
  assert.equal(byKey.wait, 13);
  assert.equal(byKey.following, 27);
  assert.equal(byKey.delay, 1);
  assert.equal(byKey.next, 'T1 → Université · 13 min (+1 min de retard)');
  // An early one counts 0.
  const early = buildStopStates(fakeGladys, GARES_T1, [passage({ time: '13:58', delay: -10 })], {
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assert.equal(early.find((s) => s.device_feature_external_id.endsWith(':delay')).state, 0);
  // The timetable only: no delay published, the text says it.
  const scheduled = buildStopStates(
    fakeGladys,
    GARES_T1,
    [passage({ time: '13:41', realtime: false })],
    { language: 'en', now: NOW, timeZone: TZ },
  );
  assert.deepEqual(
    scheduled.map((s) => s.device_feature_external_id.split(':').pop()),
    ['next', 'wait'],
  );
  assert.equal(scheduled[0].text, 'T1 → Université · 5 min (timetable)');
  // At 13:35, the first trip of the next service day (05:55 on the 7th) is
  // tomorrow on the clock.
  const morning = buildStopStates(
    fakeGladys,
    GARES_T1,
    [passage({ time: '29:55', realtime: false })],
    { language: 'fr', now: NOW, timeZone: TZ },
  );
  assert.equal(morning[0].text, 'T1 → Université · demain 05:55 (théorique)');
  // Nothing announced: the waits are left untouched.
  const empty = buildStopStates(fakeGladys, GARE, [], { language: 'es', now: NOW });
  assert.deepEqual(
    empty.map((s) => s.text),
    ['Ningún paso anunciado'],
  );
});

test('the discovery batch and the states pass the checks of the fake host API', async (t) => {
  const gladys = createFakeGladys({});
  t.after(() => gladys.fake.shutdown());
  await gladys.connect();
  for (const language of LANGUAGES) {
    await gladys.publishDiscoveredDevices([
      buildStopDevice(gladys, GARES_T1, language),
      buildStopDevice(gladys, COMTES_10A, language),
    ]);
  }
  const [stop, other] = gladys.fake.discoveredDevices;
  await gladys.fake.deviceCreated(stop);
  await gladys.fake.deviceCreated(other);
  await gladys.publishStates(
    buildStopStates(gladys, GARES_T1, forStop(PASSAGES), { language: 'en', now: NOW }),
  );
  assert.equal(idsOf(gladys, DEVICE_TYPES.STOP, GARES_T1.key).device, stop.external_id);
  assert.equal(idsOf(gladys, DEVICE_TYPES.STOP, COMTES_10A.key).device, other.external_id);
  assert.equal(gladys.fake.lastState(`${stop.external_id}:wait`), 13);
});
