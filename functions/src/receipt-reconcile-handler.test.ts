import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ReceiptReconcileDeps,
  ReconcileLog,
  StoredObject,
  TransactionDeletedEvent,
  TransactionUpdatedEvent,
  handleTransactionDeleted,
  handleTransactionUpdated,
} from './receipt-reconcile-handler';

const UID = 'sam-uid';
const TX = 'k2Jd9QpLx0aB7cD1eF3g';
const OTHER = 'Zq8wT4mNb2Vc6Xy0Lk1R';
const ROOT = `users/${UID}/receipts/`;
const AT = '2026-11-23T10:00:00.250000Z';
const AT_MS = Date.parse(AT);
const EARLIER = AT_MS - 60_000;
const LATER = AT_MS + 1_000;

type Fields = Record<string, unknown>;

const THREE: Fields = { receiptUrl: 'u0', receiptUrls: ['u0', 'u1', 'u2'], receiptCount: 3 };

/**
 * An in-memory bucket behind the handler's deps, answering as Cloud Storage
 * does: a listing by name prefix in name order, a generation per write, and a
 * delete of a generation no longer stored deleting nothing. It also answers
 * the read of the transaction, from `row`. Every call is recorded in order.
 */
class Bucket {
  readonly objects = new Map<string, { created: number; generation: number }>();
  readonly calls: string[] = [];
  readonly infos: Array<[string, Record<string, unknown>]> = [];
  readonly warnings: Array<[string, Record<string, unknown>]> = [];
  readonly errors: Array<[string, unknown, Record<string, unknown>]> = [];
  /** A dep that rejects with the error instead of answering, `times` times. */
  failure: { dep: 'object' | 'list' | 'current' | 'remove'; error: unknown; times: number } | null = null;
  /** The transaction as Firestore holds it now; undefined, the default, is a document gone. */
  row: Fields | undefined = undefined;
  /** Runs before each delete, as another device's upload landing between the read and the delete. */
  beforeRemove: (name: string) => void = () => undefined;
  private generations = 1_700_000_000_000_000;

  put(name: string, created: number): this {
    this.generations += 1;
    this.objects.set(`${ROOT}${name}`, { created, generation: this.generations });
    return this;
  }

  names(): string[] {
    return [...this.objects.keys()].map(name => name.slice(ROOT.length)).sort();
  }

  private stored(name: string): StoredObject | null {
    const object = this.objects.get(name);
    return object ? { name, created: object.created, generation: String(object.generation) } : null;
  }

  private call(dep: 'object' | 'list' | 'current' | 'remove', name: string): void {
    this.calls.push(`${dep} ${name.startsWith(ROOT) ? name.slice(ROOT.length) : name}`);
    if (this.failure?.dep === dep && this.failure.times > 0) {
      this.failure.times -= 1;
      throw this.failure.error;
    }
  }

  deps(): ReceiptReconcileDeps {
    const log: ReconcileLog = {
      info: (message, context) => this.infos.push([message, context]),
      warn: (message, context) => this.warnings.push([message, context]),
      error: (message, error, context) => this.errors.push([message, error, context]),
    };
    return {
      object: async name => {
        this.call('object', name);
        return this.stored(name);
      },
      list: async prefix => {
        this.call('list', prefix);
        return [...this.objects.keys()]
          .filter(name => name.startsWith(prefix))
          .sort()
          .map(name => this.stored(name)!);
      },
      current: async (uid, txId) => {
        this.call('current', `users/${uid}/transactions/${txId}`);
        return this.row;
      },
      remove: async object => {
        this.call('remove', object.name);
        this.beforeRemove(object.name);
        const stored = this.objects.get(object.name);
        if (!stored || String(stored.generation) !== object.generation) return false;
        this.objects.delete(object.name);
        return true;
      },
      log,
    };
  }
}

/** A row's three images, each stored before the event, and another row's image beside them. */
function threeImages(): Bucket {
  return new Bucket()
    .put(TX, EARLIER)
    .put(`${TX}_1`, EARLIER)
    .put(`${TX}_2`, EARLIER)
    .put(OTHER, EARLIER);
}

function updated(before: Fields, after: Fields, time = AT): TransactionUpdatedEvent {
  return {
    params: { uid: UID, txId: TX },
    time,
    data: { before: { data: () => before }, after: { data: () => after } },
  };
}

function deleted(txId = TX, time = AT): TransactionDeletedEvent {
  return { params: { uid: UID, txId }, time };
}

void test('deletes the object of a slot this write emptied', async () => {
  const shapes: Array<[string, Fields, string[]]> = [
    ['a tombstone', { receiptUrl: 'u0', receiptUrls: ['u0', '', 'u2'], receiptCount: 2 }, [`${TX}_1`]],
    ['a shortened array', { receiptUrl: 'u0', receiptUrls: ['u0'], receiptCount: 1 }, [`${TX}_1`, `${TX}_2`]],
    ['the fields deleted with the last image', { receiptCount: 0 }, [TX, `${TX}_1`, `${TX}_2`]],
  ];
  for (const [shape, after, gone] of shapes) {
    const bucket = threeImages();
    const result = await handleTransactionUpdated(bucket.deps(), updated(THREE, after));
    assert.deepEqual(result, { outcome: 'swept', deleted: gone.length }, shape);
    assert.deepEqual(
      bucket.names(),
      [OTHER, TX, `${TX}_1`, `${TX}_2`].filter(name => !gone.includes(name)).sort(),
      shape
    );
    assert.deepEqual(
      bucket.calls.filter(call => call.startsWith('object')),
      gone.map(name => `object ${name}`),
      `${shape}: only the emptied slots are asked for`
    );
    assert.equal(bucket.infos.length, 1, shape);
    assert.deepEqual(bucket.infos[0][1], { trigger: 'update', uid: UID, transactionId: TX, deleted: gone.length }, shape);
  }
});

void test('keeps an object created after the event', async () => {
  for (const created of [LATER, AT_MS]) {
    const refilled = new Bucket().put(TX, EARLIER).put(`${TX}_1`, created);
    const update = await handleTransactionUpdated(
      refilled.deps(),
      updated({ receiptUrls: ['u0', 'u1'] }, { receiptUrls: ['u0'] })
    );
    assert.deepEqual(update, { outcome: 'swept', deleted: 0 }, 'a later append into the slot this write emptied');
    assert.deepEqual(refilled.names(), [TX, `${TX}_1`]);
    assert.ok(!refilled.calls.some(call => call.startsWith('remove')), 'no delete is asked for');

    const rewritten = new Bucket().put(TX, EARLIER).put(`${TX}_1`, created);
    const removal = await handleTransactionDeleted(rewritten.deps(), deleted());
    assert.deepEqual(removal, { outcome: 'swept', deleted: 1 }, 'a row written again under the same id');
    assert.deepEqual(rewritten.names(), [`${TX}_1`]);
  }
});

void test('keeps an object a later write names again', async () => {
  const emptied = updated({ receiptUrls: ['u0', 'u1'] }, { receiptUrls: ['u0'] });
  const appended = new Bucket().put(TX, EARLIER).put(`${TX}_1`, EARLIER);
  appended.row = { receiptUrls: ['u0', 'u1-appended'] };
  assert.deepEqual(
    await handleTransactionUpdated(appended.deps(), emptied),
    { outcome: 'swept', deleted: 0 },
    'an append that read the row before a removal emptied the slot: its upload landed before this update, its commit after'
  );
  assert.deepEqual(appended.names(), [TX, `${TX}_1`]);
  assert.deepEqual(
    appended.calls,
    [`object ${TX}_1`, `current users/${UID}/transactions/${TX}`],
    'the row is read once, after the object is found, and no delete is asked for'
  );

  const rows: Array<[string, Fields | undefined]> = [
    ['the row as this update left it', { receiptUrls: ['u0'] }],
    ['the row gone since', undefined],
  ];
  for (const [now, row] of rows) {
    const bucket = new Bucket().put(TX, EARLIER).put(`${TX}_1`, EARLIER);
    bucket.row = row;
    assert.deepEqual(await handleTransactionUpdated(bucket.deps(), emptied), { outcome: 'swept', deleted: 1 }, now);
    assert.deepEqual(bucket.names(), [TX], now);
  }

  const unread = new Bucket().put(`${TX}_1`, EARLIER);
  unread.failure = { dep: 'current', error: Object.assign(new Error('7 PERMISSION_DENIED'), { code: 7 }), times: 1 };
  assert.deepEqual(
    await handleTransactionUpdated(unread.deps(), emptied),
    { outcome: 'failed', deleted: 0 },
    'a row that cannot be read deletes nothing'
  );
  assert.deepEqual(unread.names(), [`${TX}_1`]);
  assert.equal(unread.errors.length, 1);
});

void test('leaves slots still named', async () => {
  const writes: Array<[string, Fields, Fields]> = [
    ['an image replaced in its slot', THREE, { receiptUrl: 'u0', receiptUrls: ['u0', 'u1-again', 'u2'], receiptCount: 3 }],
    ['an image appended', THREE, { receiptUrl: 'u0', receiptUrls: ['u0', 'u1', 'u2', 'u3'], receiptCount: 4 }],
    ['a tombstone already there', { receiptUrls: ['u0', '', 'u2'] }, { receiptUrls: ['u0', '', 'u2'], note: 'lunch' }],
    ['a row without receipts', { amount: 12 }, { amount: 13 }],
  ];
  for (const [write, before, after] of writes) {
    const bucket = threeImages();
    const result = await handleTransactionUpdated(bucket.deps(), updated(before, after));
    assert.deepEqual(result, { outcome: 'swept', deleted: 0 }, write);
    assert.deepEqual(bucket.calls, [], `${write}: storage is asked nothing`);
    assert.deepEqual(bucket.names(), [OTHER, TX, `${TX}_1`, `${TX}_2`], write);
    assert.equal(bucket.infos.length, 0, write);
  }
});

void test('reads a legacy receiptUrl as slot 0', async () => {
  const cleared = new Bucket().put(TX, EARLIER).put(OTHER, EARLIER);
  const result = await handleTransactionUpdated(cleared.deps(), updated({ receiptUrl: 'u0' }, { receiptCount: 0 }));
  assert.deepEqual(result, { outcome: 'swept', deleted: 1 });
  assert.deepEqual(cleared.names(), [OTHER]);

  const appended = new Bucket().put(TX, EARLIER).put(`${TX}_1`, EARLIER);
  await handleTransactionUpdated(
    appended.deps(),
    updated({ receiptUrl: 'u0' }, { receiptUrl: 'u0', receiptUrls: ['u0', 'u1'], receiptCount: 2 })
  );
  assert.deepEqual(appended.calls, [], 'a legacy image moved into the array is still named');
  assert.deepEqual(appended.names(), [TX, `${TX}_1`]);

  const pointer = new Bucket().put(TX, EARLIER).put(`${TX}_1`, EARLIER);
  await handleTransactionUpdated(
    pointer.deps(),
    updated({ receiptUrl: 'u1', receiptUrls: ['', 'u1'], receiptCount: 1 }, { receiptCount: 0 })
  );
  assert.deepEqual(
    pointer.calls,
    [`object ${TX}_1`, `current users/${UID}/transactions/${TX}`, `remove ${TX}_1`],
    'where the array is, receiptUrl is only its pointer'
  );
  assert.deepEqual(pointer.names(), [TX]);
});

void test('deletes every object of a deleted transaction, a refilled slot included', async () => {
  const bucket = threeImages().put(`${OTHER}_1`, EARLIER);
  const result = await handleTransactionDeleted(bucket.deps(), deleted());
  assert.deepEqual(result, { outcome: 'swept', deleted: 3 });
  assert.deepEqual(bucket.calls, [`list ${TX}`, `remove ${TX}`, `remove ${TX}_1`, `remove ${TX}_2`]);
  assert.deepEqual(bucket.names(), [OTHER, `${OTHER}_1`]);
  assert.deepEqual(bucket.infos[0][1], { trigger: 'delete', uid: UID, transactionId: TX, deleted: 3 });
});

void test('leaves another id sharing the prefix', async () => {
  const queued = 'img_1731000000000_k3x9-1';
  const sibling = 'img_1731000000000_k3x9-12';
  const bucket = new Bucket()
    .put(queued, EARLIER)
    .put(`${queued}_2`, EARLIER)
    .put(sibling, EARLIER)
    .put(`${sibling}_1`, EARLIER);
  const result = await handleTransactionDeleted(bucket.deps(), deleted(queued));
  assert.deepEqual(result, { outcome: 'swept', deleted: 2 });
  assert.equal(bucket.calls[0], `list ${queued}`, 'the listing is by the id as a prefix');
  assert.deepEqual(bucket.names(), [sibling, `${sibling}_1`]);
});

void test('a second delivery of either event deletes nothing and succeeds', async () => {
  const update = updated(THREE, { receiptUrl: 'u0', receiptUrls: ['u0', '', 'u2'], receiptCount: 2 });
  const bucket = threeImages();
  await handleTransactionUpdated(bucket.deps(), update);
  await handleTransactionDeleted(bucket.deps(), deleted());
  assert.deepEqual(bucket.names(), [OTHER]);
  bucket.calls.length = 0;

  assert.deepEqual(await handleTransactionUpdated(bucket.deps(), update), { outcome: 'swept', deleted: 0 });
  assert.deepEqual(await handleTransactionDeleted(bucket.deps(), deleted()), { outcome: 'swept', deleted: 0 });
  assert.deepEqual(bucket.calls, [`object ${TX}_1`, `list ${TX}`], 'a redelivery only asks what is there now');
  assert.deepEqual(bucket.names(), [OTHER]);
  assert.equal(bucket.errors.length, 0);
});

void test('keeps an object written again between its read and its delete', async () => {
  for (const run of [
    (bucket: Bucket) => handleTransactionUpdated(bucket.deps(), updated({ receiptUrls: ['u0', 'u1'] }, { receiptUrls: ['u0'] })),
    (bucket: Bucket) => handleTransactionDeleted(bucket.deps(), deleted()),
  ]) {
    const bucket = new Bucket().put(`${TX}_1`, EARLIER);
    bucket.beforeRemove = name => {
      if (name === `${ROOT}${TX}_1`) bucket.put(`${TX}_1`, LATER);
    };
    assert.deepEqual(await run(bucket), { outcome: 'swept', deleted: 0 });
    assert.deepEqual(bucket.names(), [`${TX}_1`]);
    assert.equal(bucket.objects.get(`${ROOT}${TX}_1`)?.created, LATER, 'the newer write is the one kept');
  }
});

void test('an event without its snapshots or a readable time asks storage nothing', async () => {
  const events: Array<[string, (deps: ReceiptReconcileDeps) => Promise<unknown>]> = [
    ['an update without snapshots', deps => handleTransactionUpdated(deps, { params: { uid: UID, txId: TX }, time: AT })],
    ['an update without a time', deps => handleTransactionUpdated(deps, updated(THREE, { receiptCount: 0 }, ''))],
    ['a delete without a time', deps => handleTransactionDeleted(deps, deleted(TX, 'not a time'))],
  ];
  for (const [event, run] of events) {
    const bucket = threeImages();
    assert.deepEqual(await run(bucket.deps()), { outcome: 'skipped', deleted: 0 }, event);
    assert.deepEqual(bucket.calls, [], event);
    assert.equal(bucket.warnings.length, 1, event);
    assert.deepEqual(bucket.names(), [OTHER, TX, `${TX}_1`, `${TX}_2`], event);
  }
});

void test('a transient failure is rethrown, so the event is delivered again, and the next delivery finishes', async () => {
  const unavailable = Object.assign(new Error('503 Service Unavailable'), { code: 503 });
  const bucket = threeImages();
  bucket.failure = { dep: 'remove', error: unavailable, times: 1 };
  await assert.rejects(handleTransactionDeleted(bucket.deps(), deleted()), error => error === unavailable);
  assert.equal(bucket.warnings.length, 1);
  assert.deepEqual(bucket.warnings[0][1], { trigger: 'delete', uid: UID, transactionId: TX, deleted: 0, code: 503 });
  assert.equal(bucket.errors.length, 0);

  const retried = await handleTransactionDeleted(bucket.deps(), deleted());
  assert.deepEqual(retried, { outcome: 'swept', deleted: 3 });
  assert.deepEqual(bucket.names(), [OTHER]);

  for (const dep of ['object', 'list'] as const) {
    const again = threeImages();
    const timeout = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
    again.failure = { dep, error: timeout, times: 1 };
    const run =
      dep === 'object'
        ? handleTransactionUpdated(again.deps(), updated(THREE, { receiptCount: 0 }))
        : handleTransactionDeleted(again.deps(), deleted());
    await assert.rejects(run, error => error === timeout, dep);
  }
});

void test('a permanent failure is logged with its error and the event let go', async () => {
  const forbidden = Object.assign(new Error('403 Forbidden'), { code: 403 });
  const bucket = threeImages();
  bucket.failure = { dep: 'remove', error: forbidden, times: 1 };
  const result = await handleTransactionUpdated(bucket.deps(), updated(THREE, { receiptCount: 0 }));
  assert.deepEqual(result, { outcome: 'failed', deleted: 0 });
  assert.equal(bucket.errors.length, 1);
  const [, cause, context] = bucket.errors[0];
  assert.equal(cause, forbidden);
  assert.deepEqual(context, { trigger: 'update', uid: UID, transactionId: TX, deleted: 0 });
  assert.equal(bucket.calls.at(-1), `remove ${TX}`, 'nothing after the refused delete runs');
});
