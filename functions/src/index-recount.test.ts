import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import * as adminFirestore from 'firebase-admin/firestore';
import * as adminRemoteConfig from 'firebase-admin/remote-config';
import * as adminStorage from 'firebase-admin/storage';
import functionsLogger = require('firebase-functions/logger');

import { onReceiptImageDeleted, onReceiptImageFinalized } from './index';
import {
  FALLBACK_FREE_LIMIT,
  FALLBACK_PREMIUM_LIMIT,
  RC_FREE_TIER_RECEIPT_IMAGE_LIMIT,
} from './receipt-quota';

const UID = 'sam-uid';
const BUCKET = 'home-accounter.firebasestorage.app';
const PREFIX = `users/${UID}/receipts/`;
const PROFILE = `users/${UID}`;
const QUOTA = `users/${UID}/quota/receiptImages`;
const SOMEONE_ELSES = 'users/kim-uid/receipts/k2Jd9QpLx0aB7cD1eF3g';
const SERVER_TIME = 'the server timestamp';
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const AN_HOUR_MS = 60 * 60 * 1000;

type Call = [op: string, ...details: unknown[]];
type RecountEvent = Parameters<typeof onReceiptImageFinalized.run>[0];

/** What stands behind the recount when an object event reaches it. */
interface World {
  /** The name of every object in the receipt bucket, whoever owns it. */
  objects: string[];
  /** The account's profile fields, or nothing where it has no profile. */
  profile?: Record<string, unknown>;
  /** The Remote Config template's parameters. */
  template?: Record<string, unknown>;
  /** A refusal the template read answers with instead. */
  templateRefusal?: Error;
  /** A refusal the listing answers with instead. */
  listingRefusal?: Error;
}

/**
 * The instance's clock. The limits are cached for five minutes an instance,
 * so each world starts an hour after the last one, and the first recount of
 * every case reads the template whatever ran before it.
 */
let now = Date.UTC(2026, 11, 27);

/**
 * The recount is the one function here that reaches the Admin SDK from its
 * own body, with no deps to hand it fakes through, and its two triggers fire
 * on the production bucket alone, so no emulator run starts it. These put
 * stand-ins in place of the three Admin clients it asks for and of the
 * functions logger, for one case, and return every call made of them, in
 * order. The bucket lists what sits under the prefix it is asked for, as the
 * storage client does; the database answers the profile's own path and no
 * other; a write is recorded whole, with the option it was given, and a log
 * line with the error and the context handed to it.
 */
function standIns(world: World): Call[] {
  const calls: Call[] = [];
  now += AN_HOUR_MS;

  mock.method(Date, 'now', () => now);
  mock.method(adminRemoteConfig, 'getRemoteConfig', (() => ({
    getTemplate: async () => {
      calls.push(['template']);
      if (world.templateRefusal) throw world.templateRefusal;
      return { parameters: world.template ?? {} };
    },
  })) as unknown as typeof adminRemoteConfig.getRemoteConfig);
  mock.method(adminStorage, 'getStorage', (() => ({
    bucket: (name?: string) => ({
      getFiles: async (options: { prefix?: string } = {}) => {
        calls.push(['list', name, options]);
        if (world.listingRefusal) throw world.listingRefusal;
        return [
          world.objects
            .filter(object => object.startsWith(options.prefix ?? ''))
            .map(object => ({ name: object })),
        ];
      },
    }),
  })) as unknown as typeof adminStorage.getStorage);
  mock.method(adminFirestore, 'getFirestore', (() => ({
    doc: (path: string) => ({
      get: async () => {
        calls.push(['get', path]);
        const fields = path === PROFILE ? world.profile : undefined;
        return {
          exists: fields !== undefined,
          get: (fieldPath: string) =>
            fieldPath
              .split('.')
              .reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], fields),
        };
      },
      set: async (data: Record<string, unknown>, options?: unknown) => {
        const stamped = adminFirestore.FieldValue.serverTimestamp().isEqual(
          data['updatedAt'] as adminFirestore.FieldValue
        );
        calls.push(['set', path, stamped ? { ...data, updatedAt: SERVER_TIME } : data, options]);
      },
      delete: async () => {
        calls.push(['delete', path]);
      },
    }),
  })) as unknown as typeof adminFirestore.getFirestore);
  mock.method(functionsLogger, 'warn', (message: unknown, error: unknown) => {
    calls.push(['warn', message, error]);
  });
  mock.method(functionsLogger, 'error', (message: unknown, error: unknown, context: unknown) => {
    calls.push(['error', message, error, context]);
  });

  return calls;
}

/** The storage event a trigger is handed, down to the one field the recount reads. */
const objectEvent = (name?: string) => ({ data: { name } }) as unknown as RecountEvent;

afterEach(() => mock.restoreAll());

for (const [name, trigger] of [
  ['onReceiptImageFinalized', onReceiptImageFinalized],
  ['onReceiptImageDeleted', onReceiptImageDeleted],
] as const) {
  test(`${name} resolves the limits, lists the owner's prefix, reads the profile and writes the whole document`, async () => {
    const calls = standIns({ objects: [`${PREFIX}a`, `${PREFIX}b`, SOMEONE_ELSES], profile: {} });

    await trigger.run(objectEvent(`${PREFIX}a`));

    assert.deepEqual(calls, [
      ['template'],
      ['list', BUCKET, { prefix: PREFIX }],
      ['get', PROFILE],
      ['set', QUOTA, { count: 2, limit: FALLBACK_FREE_LIMIT, updatedAt: SERVER_TIME }, undefined],
    ]);
  });

  test(`${name} counts an account with no profile while its objects remain, at the template's free limit`, async () => {
    const calls = standIns({
      objects: [`${PREFIX}a`, `${PREFIX}b`, `${PREFIX}c`, SOMEONE_ELSES],
      template: { [RC_FREE_TIER_RECEIPT_IMAGE_LIMIT]: { defaultValue: { value: '5' } } },
    });

    await trigger.run(objectEvent(`${PREFIX}c`));

    assert.deepEqual(calls.slice(2), [
      ['get', PROFILE],
      ['set', QUOTA, { count: 3, limit: 5, updatedAt: SERVER_TIME }, undefined],
    ]);
  });

  test(`${name} removes the document of an account with no profile and nothing left, and writes none`, async () => {
    const calls = standIns({ objects: [SOMEONE_ELSES] });

    await trigger.run(objectEvent(`${PREFIX}a`));

    assert.deepEqual(calls.slice(2), [
      ['get', PROFILE],
      ['delete', QUOTA],
    ]);
  });

  test(`${name} writes a premium profile the unlimited sentinel`, async () => {
    const calls = standIns({ objects: [`${PREFIX}a`], profile: { subscription: { tier: 'premium' } } });

    await trigger.run(objectEvent(`${PREFIX}a`));

    assert.deepEqual(calls.at(-1), [
      'set',
      QUOTA,
      { count: 1, limit: FALLBACK_PREMIUM_LIMIT, updatedAt: SERVER_TIME },
      undefined,
    ]);
  });

  test(`${name} keeps a document reading zero for a profile with nothing left`, async () => {
    const calls = standIns({ objects: [SOMEONE_ELSES], profile: {} });

    await trigger.run(objectEvent(`${PREFIX}a`));

    assert.deepEqual(calls.at(-1), [
      'set',
      QUOTA,
      { count: 0, limit: FALLBACK_FREE_LIMIT, updatedAt: SERVER_TIME },
      undefined,
    ]);
  });

  test(`${name} asks nothing for an object that is no account's receipt, or for an event that names none`, async () => {
    const calls = standIns({ objects: [`${PREFIX}a`], profile: {} });

    await trigger.run(objectEvent(`exports/${UID}/backup.json`));
    await trigger.run(objectEvent(`users/${UID}/avatars/a`));
    await trigger.run(objectEvent());

    assert.deepEqual(calls, []);
  });
}

test('one read of the template serves an instance five minutes of recounts, and the next reads it again', async () => {
  const calls = standIns({ objects: [`${PREFIX}a`], profile: {} });
  const templateReads = () => calls.filter(([op]) => op === 'template').length;

  await onReceiptImageFinalized.run(objectEvent(`${PREFIX}a`));
  now += FIVE_MINUTES_MS - 1;
  await onReceiptImageFinalized.run(objectEvent(`${PREFIX}a`));
  assert.equal(templateReads(), 1);

  now += 1;
  await onReceiptImageFinalized.run(objectEvent(`${PREFIX}a`));
  assert.equal(templateReads(), 2);
});

test('a template that cannot be read is warned of once, with its error, and the recount writes against the built-in limits', async () => {
  const refusal = new Error('no template published');
  const calls = standIns({ objects: [`${PREFIX}a`], profile: {}, templateRefusal: refusal });

  await onReceiptImageFinalized.run(objectEvent(`${PREFIX}a`));
  await onReceiptImageFinalized.run(objectEvent(`${PREFIX}a`));

  const said = calls.filter(([op]) => op === 'template' || op === 'warn');
  assert.deepEqual(said, [
    ['template'],
    ['warn', 'remote config template unavailable, using fallback limits', refusal],
  ]);
  assert.equal(said[1][2], refusal);
  assert.deepEqual(calls.at(-1), [
    'set',
    QUOTA,
    { count: 1, limit: FALLBACK_FREE_LIMIT, updatedAt: SERVER_TIME },
    undefined,
  ]);
});

test('a recount whose listing fails logs the error with the account and the object, writes nothing and does not throw', async () => {
  const refusal = new Error('the listing timed out');
  const calls = standIns({ objects: [`${PREFIX}a`], profile: {}, listingRefusal: refusal });

  await onReceiptImageFinalized.run(objectEvent(`${PREFIX}a`));

  const after = calls.filter(([op]) => op !== 'template');
  assert.deepEqual(after, [
    ['list', BUCKET, { prefix: PREFIX }],
    ['error', 'receipt quota recount failed', refusal, { userId: UID, objectName: `${PREFIX}a` }],
  ]);
  assert.equal(after[1][2], refusal);
});
