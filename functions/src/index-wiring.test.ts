import test from 'node:test';
import assert from 'node:assert/strict';

import { deletedHousehold, deletedMember } from './household-ledger-cleanup-events';
import {
  onHouseholdDissolved,
  onHouseholdMemberDeleted,
  onReceiptImageDeleted,
  onReceiptImageFinalized,
  onTransactionDeleted,
  onTransactionUpdated,
} from './index';

/**
 * The cleanup triggers as they deploy: the endpoint each export carries is
 * what the Firebase CLI reads to create the trigger, so these hold the
 * deployed objects rather than restating their options. The handler's
 * "rethrown, so delivered again" holds only while retry is on.
 */
const DOCUMENT_DELETED = 'google.cloud.firestore.document.v1.deleted';

test('onHouseholdMemberDeleted fires on the delete of a member document and is retried', () => {
  const trigger = onHouseholdMemberDeleted.__endpoint.eventTrigger;
  assert.ok(trigger);
  assert.equal(trigger.eventType, DOCUMENT_DELETED);
  assert.deepEqual(trigger.eventFilterPathPatterns, {
    document: 'households/{householdId}/members/{uid}',
  });
  assert.equal(trigger.retry, true);
});

test('onHouseholdDissolved fires on the delete of a household document and is retried', () => {
  const trigger = onHouseholdDissolved.__endpoint.eventTrigger;
  assert.ok(trigger);
  assert.equal(trigger.eventType, DOCUMENT_DELETED);
  assert.deepEqual(trigger.eventFilterPathPatterns, { document: 'households/{householdId}' });
  assert.equal(trigger.retry, true);
});

/**
 * The event the receipt update trigger fires on. Both receipt triggers on a
 * transaction run where Firestore is, in asia-east1 under the global options,
 * unlike the storage triggers, which must run in the bucket's region, and
 * neither binds a secret.
 */
const DOCUMENT_UPDATED = 'google.cloud.firestore.document.v1.updated';

test('onTransactionUpdated fires on the update of a transaction document, beside Firestore, and is retried', () => {
  const endpoint = onTransactionUpdated.__endpoint;
  const trigger = endpoint.eventTrigger;
  assert.ok(trigger);
  assert.equal(trigger.eventType, DOCUMENT_UPDATED);
  assert.deepEqual(trigger.eventFilterPathPatterns, { document: 'users/{uid}/transactions/{txId}' });
  assert.equal(trigger.retry, true);
  assert.deepEqual(endpoint.region, ['asia-east1']);
  assert.equal(endpoint.secretEnvironmentVariables, undefined);
});

test('onTransactionDeleted fires on the delete of a transaction document, beside Firestore, and is retried', () => {
  const endpoint = onTransactionDeleted.__endpoint;
  const trigger = endpoint.eventTrigger;
  assert.ok(trigger);
  assert.equal(trigger.eventType, DOCUMENT_DELETED);
  assert.deepEqual(trigger.eventFilterPathPatterns, { document: 'users/{uid}/transactions/{txId}' });
  assert.equal(trigger.retry, true);
  assert.deepEqual(endpoint.region, ['asia-east1']);
  assert.equal(endpoint.secretEnvironmentVariables, undefined);
});

/** The one bucket the app keeps receipt images in, and so the one both recount triggers are bound to. */
const RECEIPT_BUCKET = 'home-accounter.firebasestorage.app';

/**
 * The two recount triggers as they deploy, each beside the object event it
 * fires on. Each runs in the receipt bucket's own region, which Eventarc
 * requires of a storage trigger, on that bucket alone, as one instance
 * serving one event at a time, and is not retried: a recount that fails is
 * corrected by the next object event.
 */
const RECOUNT_TRIGGERS = [
  ['onReceiptImageFinalized', onReceiptImageFinalized, 'google.cloud.storage.object.v1.finalized'],
  ['onReceiptImageDeleted', onReceiptImageDeleted, 'google.cloud.storage.object.v1.deleted'],
] as const;

for (const [name, recount, eventType] of RECOUNT_TRIGGERS) {
  test(`${name} fires on its own object event in the receipt bucket, in the bucket's region, one event at a time, and is not retried`, () => {
    const endpoint = recount.__endpoint;
    const trigger = endpoint.eventTrigger;
    assert.ok(trigger);
    assert.equal(trigger.eventType, eventType);
    assert.deepEqual(trigger.eventFilters, { bucket: RECEIPT_BUCKET });
    assert.equal(trigger.retry, false);
    assert.deepEqual(endpoint.region, ['us-west1']);
    assert.equal(endpoint.concurrency, 1);
    assert.equal(endpoint.maxInstances, 1);
    assert.equal(endpoint.secretEnvironmentVariables, undefined);
  });
}

/** The event each trigger's handler receives, as the SDK types it from the document path. */
type MemberTriggerEvent = Parameters<typeof onHouseholdMemberDeleted.run>[0];
type HouseholdTriggerEvent = Parameters<typeof onHouseholdDissolved.run>[0];

/** Whether an event of type E may be handed to the mapper M. */
type Accepts<M extends (event: never) => unknown, E> = [E] extends [Parameters<M>[0]]
  ? true
  : false;

test("each trigger's event fits its own mapper and not the other's", () => {
  const memberToMember: Accepts<typeof deletedMember, MemberTriggerEvent> = true;
  const householdToHousehold: Accepts<typeof deletedHousehold, HouseholdTriggerEvent> = true;
  const memberToHousehold: Accepts<typeof deletedHousehold, MemberTriggerEvent> = false;
  const householdToMember: Accepts<typeof deletedMember, HouseholdTriggerEvent> = false;

  assert.deepEqual(
    [memberToMember, householdToHousehold, memberToHousehold, householdToMember],
    [true, true, false, false]
  );
});
