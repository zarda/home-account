import { Injectable, inject, untracked, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import {
  Firestore,
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  limitToLast,
  startAfter,
  startAt,
  endBefore,
  getCountFromServer,
  getDocsFromServer,
  getAggregateFromServer,
  count,
  sum,
  writeBatch,
  waitForPendingWrites,
  serverTimestamp,
  AggregateField,
  TransactionOptions,
  QueryConstraint,
  QueryDocumentSnapshot,
  DocumentData,
  CollectionReference,
  DocumentReference,
  Timestamp,
  onSnapshot,
  QuerySnapshot,
  runTransaction,
  Transaction as FirestoreTransaction
} from '@angular/fire/firestore';
import { Observable, Subscriber } from 'rxjs';
import { errorCode } from '../utils/firebase-error.utils';
import { ClientGoneService } from './client-gone.service';
import type { HeldAnswer } from './stale-reads.service';

export interface QueryOptions {
  where?: { field: string; op: WhereFilterOp; value: unknown }[];
  orderBy?: { field: string; direction?: 'asc' | 'desc' }[];
  limit?: number;
  startAfter?: unknown;
}

/**
 * Options for cursor-based page fetches (getPage). Exactly one cursor mode is
 * honored, in this precedence order: endBeforeDoc (backward page), then
 * startAfterDoc (forward page), then startAtValues (re-anchor by field values),
 * else the page starts at the beginning of the query.
 */
export interface PageQueryOptions {
  where?: QueryOptions['where'];
  orderBy?: QueryOptions['orderBy'];
  limit: number;
  startAfterDoc?: QueryDocumentSnapshot<DocumentData>;
  endBeforeDoc?: QueryDocumentSnapshot<DocumentData>;
  startAtValues?: unknown[];
}

/**
 * One emission of subscribeToDocumentWithMetadata. The server confirmed it
 * only when both flags are false.
 */
export interface DocumentWithMetadata<T> {
  /** The document with its id merged in, or null when it does not exist. */
  data: T | null;
  /** True while the listener is not in sync with the server. */
  fromCache: boolean;
  /** True when `data` includes a local write the server has not committed yet. */
  hasPendingWrites: boolean;
}

/**
 * One emission of subscribeToCollectionWithMetadata. The server confirmed it
 * only when both flags are false.
 */
export interface CollectionWithMetadata<T> {
  /** Every matching document with its id merged in, in the query's order. */
  docs: T[];
  /** True while the listener is not in sync with the server. */
  fromCache: boolean;
  /** True when some of `docs` hold a local write the server has not committed yet. */
  hasPendingWrites: boolean;
}

export interface PageResult<T> {
  items: T[];
  snapshots: QueryDocumentSnapshot<DocumentData>[];
}

type WhereFilterOp = '<' | '<=' | '==' | '!=' | '>=' | '>' | 'array-contains' | 'array-contains-any' | 'in' | 'not-in';

/**
 * How a commitBatch set or update stamps `updatedAt`. A stamp overwrites
 * any `updatedAt` the op's data carries, a `serverTimestamp()` included.
 * - 'client', the default: `Timestamp.now()`, the device clock, as
 *   setDocument and updateDocument stamp it.
 * - 'server': `serverTimestamp()`, the commit's own time, for a document
 *   whose rules pin `updatedAt` to request.time.
 * - false: no stamp, and the data is sent exactly as given, for a document
 *   whose rules allow no `updatedAt`.
 */
export type BatchStamp = 'client' | 'server' | false;

/**
 * One write in a commitBatch commit. Any sentinel an op carries
 * (serverTimestamp, arrayUnion, arrayRemove, deleteField) must be built
 * from '@angular/fire/firestore', never from the root 'firebase/firestore':
 * the root import loads a second copy of the SDK, whose sentinels the
 * client this app runs does not recognise.
 */
export type BatchOp =
  | { op: 'set'; path: string; data: DocumentData; merge?: boolean; stamp?: BatchStamp }
  | { op: 'update'; path: string; data: DocumentData; stamp?: BatchStamp }
  | { op: 'delete'; path: string };

/** What an aggregateFromServer call asks for; at least one part. */
export interface AggregateFields {
  /** Count the matching documents. */
  count?: boolean;
  /** Sum this field over the matching documents. */
  sum?: string;
}

/** An aggregateFromServer answer: exactly the parts that were asked for. */
export interface AggregateTotals {
  count?: number;
  sum?: number;
}

/**
 * A type alias rather than an interface: only an alias is assignable to the
 * SDK's index-signature AggregateSpec.
 */
export type AggregateRequest = Partial<Record<'count' | 'sum', AggregateField<number>>>;

/**
 * Refuses a request for neither a count nor a sum. It builds no SDK object,
 * so the mock applies the same check.
 */
export function assertAggregateAsks(fields: AggregateFields): void {
  if (!fields.count && !fields.sum) {
    throw new Error('aggregateFromServer needs a count or sum to ask for');
  }
}

/** The aggregation a request asks the server for, one field per part. */
export function aggregateSpecOf(fields: AggregateFields): AggregateRequest {
  assertAggregateAsks(fields);
  const spec: AggregateRequest = {};
  if (fields.count) spec.count = count();
  if (fields.sum) spec.sum = sum(fields.sum);
  return spec;
}

/** The server's answer, cut to the parts the request asked for. */
export function aggregateTotalsOf(fields: AggregateFields, data: AggregateTotals): AggregateTotals {
  return {
    ...(fields.count ? { count: data.count } : {}),
    ...(fields.sum ? { sum: data.sum } : {})
  };
}

/**
 * What a listener, a page read or a count ends with when it is asked of a
 * client known to have shut down: an error carrying the SDK's own code for a
 * terminated client.
 */
function clientShutDown(): Error {
  return Object.assign(new Error('The Firestore client has shut down; reload the page to read again.'), {
    code: 'failed-precondition'
  });
}

@Injectable({ providedIn: 'root' })
export class FirestoreService {
  private firestore = inject(Firestore);
  private injector = inject(EnvironmentInjector);
  private gone = inject(ClientGoneService);

  /**
   * True once this page's Firestore client has shut down, as it does when
   * the site's storage is cleared under the open page (#594). Learned from
   * the two signs the SDK gives: an open listener ending `aborted`, which
   * only the shutdown causes, and a listener refused as it opens with
   * `failed-precondition`, the SDK's "client has already been terminated".
   * The SDK gives the second sign only for a client that was terminated: on
   * one whose storage was cleared, a listener opened afterwards neither
   * answers nor fails. So once this is true the four `subscribeTo*` reads
   * no longer ask the SDK and end at once with `failed-precondition`
   * instead, and both shutdowns look the same to every page: its own
   * failed state, never a spinner. `getPage` and `countDocuments` refuse the
   * same way; the other one-shot reads and every write are not guarded
   * here. It never turns false again: only a reload brings a new
   * client. The flag itself is kept by `ClientGoneService`, which a failed
   * state reads without building this service.
   */
  readonly clientGone = this.gone.gone;

  /** The collection at `path`, cast to `T` with nothing checked. */
  getCollectionRef<T = DocumentData>(path: string): CollectionReference<T> {
    return collection(this.firestore, path) as CollectionReference<T>;
  }

  /** The document at `path`, cast to `T` with nothing checked; transactions name their documents through it. */
  getDocRef<T = DocumentData>(path: string): DocumentReference<T> {
    return doc(this.firestore, path) as DocumentReference<T>;
  }

  /** Get a single document by path */
  async getDocument<T>(path: string): Promise<T | null> {
    const docRef = doc(this.firestore, path);
    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() } as T;
    }
    return null;
  }

  /**
   * Like getDocument, but answered by the server as the rules stand now, or
   * not at all: it rejects when the rules refuse the read or the server
   * cannot be reached. Neither getDoc nor getDocFromServer can promise that.
   * Both join a listener already attached to the document and answer with
   * what it last heard, which can be a local write the server will refuse
   * or a state the server has since moved past; getDocFromServer only
   * refuses an answer the listener marks as from the cache. A transaction's
   * read always goes to the server, and this one is abandoned before it
   * commits, so it writes nothing.
   *
   * It makes one attempt: the transaction runner would otherwise retry an
   * unreachable server with backoff, and a read gains nothing from that. A
   * request the browser fails at once rejects 'unavailable' at once. No
   * client timeout bounds the attempt, though (the SDK's request timeout is
   * dropped by the transport it ships with), so on a network that silently
   * drops traffic it waits as long as the browser does. A caller that needs
   * a bounded wait has to add its own deadline.
   */
  async getDocumentFromServer<T>(path: string): Promise<T | null> {
    const readOnly = new Error('read only');
    let found: T | null = null;
    try {
      await this.runTransaction(async tx => {
        const snap = await tx.get(doc(this.firestore, path));
        found = snap.exists() ? ({ id: snap.id, ...snap.data() } as T) : null;
        throw readOnly;
      }, { maxAttempts: 1 });
    } catch (error) {
      if (error !== readOnly) throw error;
    }
    return found;
  }

  /** Get all documents from a collection with optional query options */
  async getCollection<T>(collectionPath: string, options?: QueryOptions): Promise<T[]> {
    const collectionRef = collection(this.firestore, collectionPath);
    const constraints = this.buildQueryConstraints(options);
    const q = query(collectionRef, ...constraints);
    const querySnap = await getDocs(q);

    return querySnap.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as T[];
  }

  /**
   * Like getCollection, but answered by the server or not at all: with the
   * persistent cache enabled, getDocs falls back to whatever the cache holds
   * when the server is unreachable, which silently shrinks reads that must
   * see the whole collection. This variant rejects ('unavailable') instead —
   * for reads whose caller has to fail loudly rather than accept a subset.
   */
  async getCollectionFromServer<T>(collectionPath: string, options?: QueryOptions): Promise<T[]> {
    const collectionRef = collection(this.firestore, collectionPath);
    const constraints = this.buildQueryConstraints(options);
    const q = query(collectionRef, ...constraints);
    const querySnap = await getDocsFromServer(q);

    return querySnap.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as T[];
  }

  /**
   * One-shot page fetch for cursor-based windowed lists. Returns the raw
   * document snapshots alongside the mapped items so callers can page from
   * exact document cursors — these disambiguate equal orderBy values via the
   * implicit document-ID tiebreaker, which value cursors cannot do.
   *
   * On a client known gone it rejects at once with the listeners'
   * `failed-precondition` and asks the SDK for nothing (#638), so a list
   * built on it fails where it would spin. A `failed-precondition` the SDK
   * answers with is passed on and never sets `clientGone`: from a query it
   * can mean a missing index.
   */
  async getPage<T>(collectionPath: string, options: PageQueryOptions): Promise<PageResult<T>> {
    if (untracked(this.gone.gone)) throw clientShutDown();
    const collectionRef = collection(this.firestore, collectionPath);
    const constraints: QueryConstraint[] = [];

    for (const w of options.where ?? []) {
      constraints.push(where(w.field, w.op, w.value));
    }
    for (const o of options.orderBy ?? []) {
      constraints.push(orderBy(o.field, o.direction ?? 'asc'));
    }

    if (options.endBeforeDoc) {
      constraints.push(endBefore(options.endBeforeDoc), limitToLast(options.limit));
    } else if (options.startAfterDoc) {
      constraints.push(startAfter(options.startAfterDoc), limit(options.limit));
    } else if (options.startAtValues) {
      constraints.push(startAt(...options.startAtValues), limit(options.limit));
    } else {
      constraints.push(limit(options.limit));
    }

    const querySnap = await getDocs(query(collectionRef, ...constraints));
    return {
      items: querySnap.docs.map(d => ({ id: d.id, ...d.data() })) as T[],
      snapshots: querySnap.docs
    };
  }

  /**
   * Count documents matching a query without downloading them
   * (server-side aggregation, billed as one read per 1000 matches). On a
   * client known gone it rejects at once, as `getPage` does and for the
   * same reason, and it never sets `clientGone` either.
   */
  async countDocuments(collectionPath: string, options?: QueryOptions): Promise<number> {
    if (untracked(this.gone.gone)) throw clientShutDown();
    const collectionRef = collection(this.firestore, collectionPath);
    const constraints = this.buildQueryConstraints(options);
    const q = query(collectionRef, ...constraints);
    const snapshot = await getCountFromServer(q);
    return snapshot.data().count;
  }

  /**
   * A count and a sum over a query in one server-side aggregation, billed as
   * countDocuments is. It is answered by the server or rejects: no cache or
   * listener ever answers it. The server sums numbers only and skips any
   * other value the field holds.
   */
  async aggregateFromServer(
    collectionPath: string,
    options: QueryOptions | undefined,
    fields: AggregateFields
  ): Promise<AggregateTotals> {
    const spec = aggregateSpecOf(fields);
    const collectionRef = collection(this.firestore, collectionPath);
    const q = query(collectionRef, ...this.buildQueryConstraints(options));
    const snapshot = await getAggregateFromServer(q, spec);
    return aggregateTotalsOf(fields, snapshot.data());
  }

  /**
   * One live listener as an Observable. `open` attaches it and answers with
   * the SDK's unsubscribe; it hands a failure to `stopped`, which ends the
   * stream with it. Both ways a listener can show that the client has shut
   * down set `clientGone` before the stream errors, so a subscriber's error
   * callback already reads it true: `stopped` on `aborted`, and a refusal to
   * open at all, thrown as `failed-precondition`. The throw is passed on,
   * and the Observable delivers it as the stream's error.
   *
   * On a client already known gone `open` is never called: the SDK would
   * leave the listener unanswered for good when the shutdown was the
   * storage being cleared. The stream ends instead with a
   * `failed-precondition` of this helper's own, thrown from the same place
   * and so delivered the same way as the SDK's refusal on a terminated
   * client, before the subscribe returns.
   */
  private listener<T>(
    open: (subscriber: Subscriber<T>, stopped: (error: unknown) => void) => () => void
  ): Observable<T> {
    return new Observable<T>((subscriber) => {
      if (untracked(this.gone.gone)) throw clientShutDown();
      return runInInjectionContext(this.injector, () => {
        try {
          const unsubscribe = open(subscriber, (error) => {
            if (errorCode(error) === 'aborted') this.gone.mark();
            subscriber.error(error);
          });
          return () => unsubscribe();
        } catch (error) {
          if (errorCode(error) === 'failed-precondition') this.gone.mark();
          throw error;
        }
      });
    });
  }

  /** Real-time subscription to a collection */
  subscribeToCollection<T>(
    collectionPath: string,
    options?: QueryOptions
  ): Observable<T[]> {
    return this.listener<T[]>((subscriber, stopped) => {
      const collectionRef = collection(this.firestore, collectionPath);
      const constraints = this.buildQueryConstraints(options);
      const q = query(collectionRef, ...constraints);

      return onSnapshot(
        q,
        (snapshot: QuerySnapshot) => {
          const data = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
          })) as T[];
          subscriber.next(data);
        },
        stopped
      );
    });
  }

  /** Real-time subscription to a single document */
  subscribeToDocument<T>(path: string): Observable<T | null> {
    return this.listener<T | null>((subscriber, stopped) => {
      const docRef = doc(this.firestore, path);

      return onSnapshot(
        docRef,
        (snapshot) => {
          if (snapshot.exists()) {
            subscriber.next({ id: snapshot.id, ...snapshot.data() } as T);
          } else {
            subscriber.next(null);
          }
        },
        stopped
      );
    });
  }

  /**
   * Like subscribeToDocument, but each emission carries the snapshot's
   * metadata, so a caller can tell a server-confirmed answer from a guess.
   * A null from the cache means only "nothing cached": an uncached document
   * reads null while offline. And fromCache false alone is not confirmation:
   * it says the listener is in sync, while a latency-compensated local write
   * (a pending delete included) emits with fromCache false and
   * hasPendingWrites true. Metadata-only changes are delivered too, so the
   * move from cache or pending to confirmed is heard even when the data is
   * unchanged.
   */
  subscribeToDocumentWithMetadata<T>(path: string): Observable<DocumentWithMetadata<T>> {
    return this.listener<DocumentWithMetadata<T>>((subscriber, stopped) => {
      const docRef = doc(this.firestore, path);

      return onSnapshot(
        docRef,
        { includeMetadataChanges: true },
        (snapshot) => {
          subscriber.next({
            data: snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as T) : null,
            fromCache: snapshot.metadata.fromCache,
            hasPendingWrites: snapshot.metadata.hasPendingWrites
          });
        },
        stopped
      );
    });
  }

  /**
   * Like subscribeToCollection, but each emission carries the snapshot's
   * metadata, so a caller can tell an answer from this device's cache from
   * one in sync with the server. fromCache false alone is not confirmation:
   * a latency-compensated local write emits with fromCache false and
   * hasPendingWrites true; confirmed is both false. An empty answer from the
   * cache means only "nothing cached". Metadata-only changes are delivered
   * too, so the move from the cache to the server is heard even when no
   * document changed.
   */
  subscribeToCollectionWithMetadata<T>(
    collectionPath: string,
    options?: QueryOptions
  ): Observable<CollectionWithMetadata<T>> {
    return this.listener<CollectionWithMetadata<T>>((subscriber, stopped) => {
      const q = query(collection(this.firestore, collectionPath), ...this.buildQueryConstraints(options));

      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot: QuerySnapshot) => {
          subscriber.next({
            docs: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as T[],
            fromCache: snapshot.metadata.fromCache,
            hasPendingWrites: snapshot.metadata.hasPendingWrites
          });
        },
        stopped
      );
    });
  }

  /**
   * subscribeToCollection for a read held under the stale mark: the same
   * rows at the same moments, each saying whether the server gave it.
   * `fromServer` is the snapshot's fromCache turned round, so it is true of
   * a listener in sync with the server even while a local write is pending.
   * The listener hears metadata changes, and a snapshot in which no document
   * was added, changed or removed since the one before is answered
   * `repeated`, carrying the rows already given: the move from the cache to
   * the server is heard, and nothing downstream is handed the same rows
   * twice. A listener's first snapshot is never `repeated`, empty or not.
   */
  subscribeToCollectionAnswers<T>(
    collectionPath: string,
    options?: QueryOptions
  ): Observable<HeldAnswer<T[]>> {
    return this.listener<HeldAnswer<T[]>>((subscriber, stopped) => {
      const q = query(collection(this.firestore, collectionPath), ...this.buildQueryConstraints(options));
      let given: T[] | undefined;

      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot: QuerySnapshot) => {
          const repeated = given !== undefined && snapshot.docChanges().length === 0;
          const value = repeated && given ? given : (snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as T[]);
          given = value;
          subscriber.next({ value, fromServer: !snapshot.metadata.fromCache, repeated });
        },
        stopped
      );
    });
  }

  /** Add a new document with auto-generated ID */
  async addDocument<T extends DocumentData>(
    collectionPath: string,
    data: T
  ): Promise<string> {
    const collectionRef = collection(this.firestore, collectionPath);
    const docRef = await addDoc(collectionRef, {
      ...data,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    });
    return docRef.id;
  }

  /** Set a document with a specific ID */
  async setDocument<T extends DocumentData>(
    path: string,
    data: T,
    merge = false
  ): Promise<void> {
    const docRef = doc(this.firestore, path);
    await setDoc(docRef, {
      ...data,
      updatedAt: Timestamp.now()
    }, { merge });
  }

  /** Merges `data` into the document at `path` and stamps `updatedAt` with the device clock; a document that does not exist refuses the write. */
  async updateDocument<T extends DocumentData>(
    path: string,
    data: Partial<T>
  ): Promise<void> {
    const docRef = doc(this.firestore, path);
    await updateDoc(docRef, {
      ...data,
      updatedAt: Timestamp.now()
    } as DocumentData);
  }

  /** Deletes the document at `path`, leaving its subcollections; a document that is not there deletes without error. */
  async deleteDocument(path: string): Promise<void> {
    const docRef = doc(this.firestore, path);
    await deleteDoc(docRef);
  }

  /**
   * Commits the ops as one batch: every write lands or none does, and a
   * single refused write refuses the whole commit. The writes are issued in
   * the order given before this returns, so a write issued after the call
   * cannot overtake them in the local cache or the persistent mutation
   * queue. The promise settles only when the server accepts or refuses the
   * commit; offline it stays pending until the connection returns. The
   * server refuses a commit of more than 500 writes. An op the SDK refuses
   * before sending, such as one carrying an undefined value or naming no
   * document, rejects the promise and is never thrown; nothing in the batch
   * is sent.
   *
   * Nothing may be awaited before batch.commit(): the ordering above holds
   * only while every write is issued before this first returns.
   */
  async commitBatch(ops: readonly BatchOp[]): Promise<void> {
    const batch = writeBatch(this.firestore);
    for (const op of ops) {
      const ref = doc(this.firestore, op.path);
      if (op.op === 'delete') {
        batch.delete(ref);
      } else if (op.op === 'update') {
        batch.update(ref, this.stamped(op));
      } else {
        batch.set(ref, this.stamped(op), { merge: op.merge ?? false });
      }
    }
    return batch.commit();
  }

  /**
   * Commits the ops as commitBatch does, all or none and each stamped the
   * same way, but in a transaction that only writes, so nothing enters the
   * persistent mutation queue: a commit the server never answered is not
   * kept to land, or be refused unseen, once the page is gone. Offline, or
   * when the connection drops mid-way, it rejects ('unavailable') once the
   * runner's attempts are spent.
   *
   * The runner's attempts are its default: an attempt whose answer was lost
   * is sent again, so a caller whose rules refuse a second delivery must
   * recognise its first one on the server. It does not retry a refusal or a
   * missing document ('permission-denied', 'not-found'). No client timeout
   * bounds it: on a network that silently drops traffic it waits as long as
   * the browser does, as getDocumentFromServer does.
   */
  async commitOnline(ops: readonly BatchOp[]): Promise<void> {
    await this.runTransaction(async tx => {
      for (const op of ops) {
        const ref = doc(this.firestore, op.path);
        if (op.op === 'delete') {
          tx.delete(ref);
        } else if (op.op === 'update') {
          tx.update(ref, this.stamped(op));
        } else {
          tx.set(ref, this.stamped(op), { merge: op.merge ?? false });
        }
      }
    });
  }

  private stamped(op: Exclude<BatchOp, { op: 'delete' }>): DocumentData {
    const stamp = op.stamp ?? 'client';
    if (stamp === false) return op.data;
    return { ...op.data, updatedAt: stamp === 'server' ? serverTimestamp() : Timestamp.now() };
  }

  /**
   * Run an atomic read-then-write transaction. All reads see fresh server
   * data and the writes only commit if none of the read documents changed
   * underneath; note this requires the network and rejects while offline.
   */
  async runTransaction<T>(
    updateFn: (transaction: FirestoreTransaction) => Promise<T>,
    options?: TransactionOptions
  ): Promise<T> {
    return runTransaction(this.firestore, updateFn, options);
  }

  /**
   * Resolves once the server has answered, accepting or refusing, every
   * write this client issued before the call; writes issued later are not
   * waited for. Offline it stays pending until the connection returns.
   */
  async waitForPendingWrites(): Promise<void> {
    return waitForPendingWrites(this.firestore);
  }

  /** Helper to build query constraints from options */
  private buildQueryConstraints(options?: QueryOptions): QueryConstraint[] {
    const constraints: QueryConstraint[] = [];

    if (options?.where) {
      for (const w of options.where) {
        constraints.push(where(w.field, w.op, w.value));
      }
    }

    if (options?.orderBy) {
      for (const o of options.orderBy) {
        constraints.push(orderBy(o.field, o.direction ?? 'asc'));
      }
    }

    if (options?.limit) {
      constraints.push(limit(options.limit));
    }

    if (options?.startAfter) {
      constraints.push(startAfter(options.startAfter));
    }

    return constraints;
  }

  /** A new auto-id under `collectionPath`, drawn on the device with no read or write, so a row's id is known before it is written. */
  generateId(collectionPath: string): string {
    const collectionRef = collection(this.firestore, collectionPath);
    return doc(collectionRef).id;
  }

  /** Batch write helper - returns timestamp for use in operations */
  getTimestamp(): Timestamp {
    return Timestamp.now();
  }

  /** Convert Date to Firestore Timestamp */
  dateToTimestamp(date: Date): Timestamp {
    return Timestamp.fromDate(date);
  }

  /** Convert Firestore Timestamp to Date */
  timestampToDate(timestamp: Timestamp): Date {
    return timestamp.toDate();
  }
}
