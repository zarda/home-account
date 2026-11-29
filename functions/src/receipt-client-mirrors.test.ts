import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { receiptObjectPath, slotOfObject } from './receipt-reconcile-handler';
import { receiptPrefixFor } from './receipt-quota';

/**
 * The app names a transaction's receipt objects in its StorageService, and the
 * reconcile triggers delete by those names: the object of an emptied slot by
 * its slot, a deleted transaction's by the names a listing gives back. The app
 * cannot be imported from here, so its naming is read as source text and held
 * to the triggers'. The tests run from lib/, two levels below the repository
 * root.
 */
const STORAGE_SERVICE = resolve(__dirname, '..', '..', 'src', 'app', 'core', 'services', 'storage.service.ts');

/**
 * The app's receipt path, rebuilt from receiptPath's two lines: slot 0 the bare
 * id, slot n the id, a separator and n, under the owner's prefix. A body
 * written another way fails here rather than go unread.
 */
function appReceiptPath(source: string): (uid: string, transactionId: string, slot: number) => string {
  const match =
    /private receiptPath\(userId: string, transactionId: string, slot: number\): string \{\s*const objectName = slot === 0 \? transactionId : `\$\{transactionId\}([^`$]*)\$\{slot\}`;\s*return `([^`$]*)\$\{userId\}([^`$]*)\$\{objectName\}`;\s*\}/.exec(
      source
    );
  assert.ok(match, 'storage.service.ts names a receipt object in the two lines this reads');
  const [, separator, head, middle] = match;
  return (uid, transactionId, slot) =>
    `${head}${uid}${middle}${slot === 0 ? transactionId : `${transactionId}${separator}${slot}`}`;
}

/** The app's cap on a transaction's receipt images, as a number literal. */
function appSlotCap(source: string): number {
  const match = /\bconst MAX_RECEIPTS_PER_TRANSACTION\s*=\s*(\d+)\s*;/.exec(source);
  assert.ok(match, 'storage.service.ts declares MAX_RECEIPTS_PER_TRANSACTION as a number literal');
  return Number(match[1]);
}

void test("the objects the receipt triggers delete are the ones the app's StorageService names", () => {
  const source = readFileSync(STORAGE_SERVICE, 'utf8');
  const app = appReceiptPath(source);
  const uid = 'sam-uid';
  const ids = ['k2Jd9QpLx0aB7cD1eF3g', '0f3a9c1e5b7d2f4a6c8e0b1d3f5a7c9e', 'img_1731000000000_k3x9-1', 'rec-r1-1731000000000'];
  const slots = [...Array.from({ length: appSlotCap(source) }, (_, slot) => slot), 12];
  for (const transactionId of ids) {
    for (const slot of slots) {
      const name = app(uid, transactionId, slot);
      assert.equal(receiptObjectPath(uid, transactionId, slot), name, `${transactionId} slot ${slot}`);
      assert.ok(name.startsWith(receiptPrefixFor(uid)), `${name} sits under the prefix the recount lists`);
      assert.equal(
        slotOfObject(transactionId, name.slice(receiptPrefixFor(uid).length)),
        slot,
        `a deleted transaction's listing keeps ${name} as slot ${slot}`
      );
    }
  }
});
