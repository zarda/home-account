/**
 * The Admin SDK behind the receipt reconcile handler. What is deleted is
 * decided in ./receipt-reconcile-handler; each dep here only reads, lists or
 * deletes one object, or reads one transaction. The bucket and the Firestore
 * handle come in as arguments so a test can record how each request is made,
 * which the handler's own fakes never see.
 */

import type { Firestore } from 'firebase-admin/firestore';
import type { Storage } from 'firebase-admin/storage';

import type { ReceiptReconcileDeps, ReconcileLog, StoredObject } from './receipt-reconcile-handler';

/** The bucket the receipts live in, as the Admin SDK hands it out. */
export type ReceiptBucket = ReturnType<Storage['bucket']>;

export interface ReceiptReconcileAdminWiring {
  bucket: ReceiptBucket;
  firestore: Firestore;
  log: ReconcileLog;
}

/** The fields of an object's metadata the deps read; storage gives both as strings. */
interface ObjectMetadata {
  timeCreated?: string;
  generation?: string | number;
}

/** The HTTP status a storage client error carries on `code`. */
function statusOf(error: unknown): unknown {
  return (error as { code?: unknown } | null | undefined)?.code;
}

/**
 * An object as the handler reads it. A creation time storage did not give
 * parses to NaN, which no event time follows, so such an object is never
 * deleted.
 */
function storedObject(name: string, metadata: ObjectMetadata): StoredObject {
  return {
    name,
    created: Date.parse(metadata.timeCreated ?? ''),
    generation: String(metadata.generation ?? ''),
  };
}

/**
 * The bucket the reconcile triggers sweep: `production`, the one the app keeps
 * its receipts in, except under the Functions emulator, where undefined asks
 * for the Admin app's default bucket, the demo project's own, which the app's
 * emulator build writes to.
 */
export function reconcileBucketName(
  production: string,
  env: Readonly<Record<string, string | undefined>>
): string | undefined {
  return env['FUNCTIONS_EMULATOR'] === 'true' ? undefined : production;
}

/**
 * The deps over one bucket and the project's Firestore. A missing object is no
 * error: its read answers null (storage's 404) and its delete deletes nothing.
 * A delete names the generation that was read (ifGenerationMatch), so storage
 * refuses it with 412 once the name holds a newer write, and that too deletes
 * nothing. A transaction gone reads as undefined. Any other failure reaches
 * the handler as the error storage or Firestore gave.
 */
export function receiptReconcileAdminDeps({
  bucket,
  firestore,
  log,
}: ReceiptReconcileAdminWiring): ReceiptReconcileDeps {
  return {
    object: async name => {
      try {
        const [metadata] = await bucket.file(name).getMetadata();
        return storedObject(name, metadata);
      } catch (error) {
        if (statusOf(error) === 404) return null;
        throw error;
      }
    },

    list: async prefix => {
      const [files] = await bucket.getFiles({ prefix });
      return files.map(file => storedObject(file.name, file.metadata));
    },

    current: async (uid, txId) => (await firestore.doc(`users/${uid}/transactions/${txId}`).get()).data(),

    remove: async object => {
      try {
        await bucket.file(object.name).delete({ ifGenerationMatch: object.generation });
        return true;
      } catch (error) {
        const status = statusOf(error);
        if (status === 404 || status === 412) return false;
        throw error;
      }
    },

    log,
  };
}
