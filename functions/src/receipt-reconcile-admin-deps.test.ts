import test from 'node:test';
import assert from 'node:assert/strict';

import type { Firestore } from 'firebase-admin/firestore';

import {
  ReceiptBucket,
  reconcileBucketName,
  receiptReconcileAdminDeps,
} from './receipt-reconcile-admin-deps';
import { ReconcileLog, handleTransactionDeleted } from './receipt-reconcile-handler';

const UID = 'sam-uid';
const TX = 'k2Jd9QpLx0aB7cD1eF3g';
const ROOT = `users/${UID}/receipts/`;
const AT = '2026-11-23T10:00:00.250000Z';
const EARLIER = '2026-11-23T09:59:00.000Z';
const LATER = '2026-11-23T10:00:01.000Z';

interface FakeObject {
  timeCreated?: string;
  generation: string;
}

/** The error the storage client rejects with: an HTTP status on `code`. */
function apiError(code: number, message: string): Error {
  return Object.assign(new Error(message), { code });
}

/**
 * The slice of the Admin SDK's bucket the deps touch, over an in-memory map of
 * objects, answering as the storage client does: metadata and listings carry
 * timeCreated and generation as strings, a missing object rejects with 404 and
 * a delete whose ifGenerationMatch names another generation with 412. Every
 * request is recorded with its options, which the handler's own fakes never see.
 */
class FakeBucket {
  readonly objects = new Map<string, FakeObject>();
  readonly requests: Array<[op: string, target: string, options?: unknown]> = [];
  /** A refusal every request answers with instead, when set. */
  refusal: Error | null = null;

  put(name: string, object: FakeObject): this {
    this.objects.set(`${ROOT}${name}`, object);
    return this;
  }

  file(name: string) {
    return {
      getMetadata: async () => {
        this.requests.push(['getMetadata', name]);
        if (this.refusal) throw this.refusal;
        const object = this.objects.get(name);
        if (!object) throw apiError(404, `No such object: ${name}`);
        return [{ name, ...object }];
      },
      delete: async (options?: { ifGenerationMatch?: string | number; ignoreNotFound?: boolean }) => {
        this.requests.push(['delete', name, options]);
        if (this.refusal) throw this.refusal;
        const object = this.objects.get(name);
        if (!object) {
          if (options?.ignoreNotFound) return [{}];
          throw apiError(404, `No such object: ${name}`);
        }
        if (options?.ifGenerationMatch !== undefined && String(options.ifGenerationMatch) !== object.generation) {
          throw apiError(412, 'At least one of the pre-conditions you specified did not hold.');
        }
        this.objects.delete(name);
        return [{}];
      },
    };
  }

  async getFiles(query: { prefix: string }) {
    this.requests.push(['getFiles', query.prefix, query]);
    if (this.refusal) throw this.refusal;
    const files = [...this.objects.keys()]
      .filter(name => name.startsWith(query.prefix))
      .sort()
      .map(name => ({ name, metadata: { name, ...this.objects.get(name)! } }));
    return [files];
  }
}

/**
 * The slice of the Admin SDK's Firestore the deps touch: a document read by
 * its path, answering its fields, or undefined for a document gone, as a
 * snapshot's data() does. Every read is recorded by path.
 */
class FakeFirestore {
  readonly documents = new Map<string, Record<string, unknown>>();
  readonly reads: string[] = [];

  doc(path: string) {
    return {
      get: async () => {
        this.reads.push(path);
        const fields = this.documents.get(path);
        return { exists: fields !== undefined, data: () => fields };
      },
    };
  }
}

const silentLog: ReconcileLog = { info: () => undefined, warn: () => undefined, error: () => undefined };

function setup() {
  const bucket = new FakeBucket();
  const firestore = new FakeFirestore();
  const deps = receiptReconcileAdminDeps({
    bucket: bucket as unknown as ReceiptBucket,
    firestore: firestore as unknown as Firestore,
    log: silentLog,
  });
  return { bucket, firestore, deps };
}

void test('object reads the time and generation storage holds, and nothing for a missing object', async () => {
  const { bucket, deps } = setup();
  bucket.put(TX, { timeCreated: EARLIER, generation: '1731000000000001' });
  assert.deepEqual(await deps.object(`${ROOT}${TX}`), {
    name: `${ROOT}${TX}`,
    created: Date.parse(EARLIER),
    generation: '1731000000000001',
  });
  assert.equal(await deps.object(`${ROOT}${TX}_1`), null);
  assert.deepEqual(bucket.requests, [
    ['getMetadata', `${ROOT}${TX}`],
    ['getMetadata', `${ROOT}${TX}_1`],
  ]);
});

void test("list asks for the prefix and reads each object's time and generation", async () => {
  const { bucket, deps } = setup();
  bucket
    .put(TX, { timeCreated: EARLIER, generation: '1' })
    .put(`${TX}_1`, { timeCreated: LATER, generation: '2' })
    .put('Zq8wT4mNb2Vc6Xy0Lk1R', { timeCreated: EARLIER, generation: '3' });
  assert.deepEqual(await deps.list(`${ROOT}${TX}`), [
    { name: `${ROOT}${TX}`, created: Date.parse(EARLIER), generation: '1' },
    { name: `${ROOT}${TX}_1`, created: Date.parse(LATER), generation: '2' },
  ]);
  assert.deepEqual(bucket.requests, [['getFiles', `${ROOT}${TX}`, { prefix: `${ROOT}${TX}` }]]);
});

void test("current reads the transaction's document by its path, and nothing for one gone", async () => {
  const { firestore, deps } = setup();
  firestore.documents.set(`users/${UID}/transactions/${TX}`, { receiptUrls: ['u0', 'u1'], receiptCount: 2 });
  assert.deepEqual(await deps.current(UID, TX), { receiptUrls: ['u0', 'u1'], receiptCount: 2 });
  assert.equal(await deps.current(UID, 'Zq8wT4mNb2Vc6Xy0Lk1R'), undefined);
  assert.deepEqual(firestore.reads, [`users/${UID}/transactions/${TX}`, `users/${UID}/transactions/Zq8wT4mNb2Vc6Xy0Lk1R`]);
});

void test('remove deletes only the generation it read, and deletes nothing of an object gone or written again', async () => {
  const { bucket, deps } = setup();
  bucket.put(TX, { timeCreated: EARLIER, generation: '1' }).put(`${TX}_1`, { timeCreated: LATER, generation: '7' });
  assert.equal(await deps.remove({ name: `${ROOT}${TX}`, created: Date.parse(EARLIER), generation: '1' }), true);
  assert.equal(await deps.remove({ name: `${ROOT}${TX}`, created: Date.parse(EARLIER), generation: '1' }), false);
  assert.equal(await deps.remove({ name: `${ROOT}${TX}_1`, created: Date.parse(EARLIER), generation: '6' }), false);
  assert.deepEqual([...bucket.objects.keys()], [`${ROOT}${TX}_1`]);
  assert.deepEqual(
    bucket.requests.map(([, , options]) => options),
    [{ ifGenerationMatch: '1' }, { ifGenerationMatch: '1' }, { ifGenerationMatch: '6' }]
  );
});

void test('a refusal reaches the handler as the error storage gave', async () => {
  const forbidden = apiError(403, 'Forbidden');
  for (const step of ['object', 'list', 'remove'] as const) {
    const { bucket, deps } = setup();
    bucket.put(TX, { timeCreated: EARLIER, generation: '1' });
    bucket.refusal = forbidden;
    const run =
      step === 'object'
        ? deps.object(`${ROOT}${TX}`)
        : step === 'list'
          ? deps.list(`${ROOT}${TX}`)
          : deps.remove({ name: `${ROOT}${TX}`, created: Date.parse(EARLIER), generation: '1' });
    await assert.rejects(run, error => error === forbidden, step);
  }
});

void test('an object whose creation time storage does not give is never deleted', async () => {
  const { bucket, deps } = setup();
  bucket.put(TX, { generation: '1' }).put(`${TX}_1`, { timeCreated: 'soon', generation: '2' });
  const result = await handleTransactionDeleted(deps, { params: { uid: UID, txId: TX }, time: AT });
  assert.deepEqual(result, { outcome: 'swept', deleted: 0 });
  assert.equal(bucket.objects.size, 2);
  assert.ok(!bucket.requests.some(([op]) => op === 'delete'));
});

void test("a deleted transaction's objects go through the Admin deps, each by its generation", async () => {
  const { bucket, deps } = setup();
  bucket
    .put(TX, { timeCreated: EARLIER, generation: '11' })
    .put(`${TX}_2`, { timeCreated: EARLIER, generation: '12' })
    .put(`${TX}_3`, { timeCreated: LATER, generation: '13' })
    .put(`${TX}9`, { timeCreated: EARLIER, generation: '14' });
  const result = await handleTransactionDeleted(deps, { params: { uid: UID, txId: TX }, time: AT });
  assert.deepEqual(result, { outcome: 'swept', deleted: 2 });
  assert.deepEqual(bucket.requests, [
    ['getFiles', `${ROOT}${TX}`, { prefix: `${ROOT}${TX}` }],
    ['delete', `${ROOT}${TX}`, { ifGenerationMatch: '11' }],
    ['delete', `${ROOT}${TX}_2`, { ifGenerationMatch: '12' }],
  ]);
  assert.deepEqual([...bucket.objects.keys()].sort(), [`${ROOT}${TX}9`, `${ROOT}${TX}_3`]);
});

void test("the triggers sweep the receipt bucket, and under the emulator the demo project's own", () => {
  assert.equal(reconcileBucketName('home-accounter.firebasestorage.app', {}), 'home-accounter.firebasestorage.app');
  assert.equal(
    reconcileBucketName('home-accounter.firebasestorage.app', { FUNCTIONS_EMULATOR: 'false' }),
    'home-accounter.firebasestorage.app'
  );
  assert.equal(reconcileBucketName('home-accounter.firebasestorage.app', { FUNCTIONS_EMULATOR: 'true' }), undefined);
});
