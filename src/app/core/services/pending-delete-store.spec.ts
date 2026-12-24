import {
  KeptDelete,
  clearKeptDeletes,
  forgetKeptDelete,
  keepDelete,
  keptDeletesKey,
  lockManagerFactory,
  markKeptDeleteLanded,
  pendingDeleteLockName,
  readKeptDeletes
} from './pending-delete-store';
import { createTransaction } from './testing';

describe('pending delete store', () => {
  const UID = 'kept-spec-account';
  const OTHER = 'kept-spec-other';

  const clear = () => {
    for (const uid of [UID, OTHER, `${UID}x`]) localStorage.removeItem(keptDeletesKey(uid));
  };

  beforeEach(clear);
  afterEach(clear);

  const coffee = createTransaction({
    id: 'txn-coffee',
    type: 'expense',
    categoryId: 'food',
    receiptUrls: ['https://receipts/0', '', 'https://receipts/2']
  });
  const salary = createTransaction({ id: 'txn-salary', type: 'income', categoryId: 'pay' });

  it('keys the kept deletes by account, and names a row\'s lock by its account and id', () => {
    expect(keptDeletesKey('u1')).toBe('transactions.pendingDeletes.u1');
    expect(pendingDeleteLockName('u1', 't1')).toBe('pending-delete:u1:t1');
  });

  it('reads an account with nothing kept as empty', () => {
    expect(readKeptDeletes(UID)).toEqual([]);
  });

  it('keeps a row\'s id, the slots that still hold a receipt, its type and its category', () => {
    keepDelete(UID, coffee);
    keepDelete(UID, salary);
    keepDelete(UID, createTransaction({
      id: 'txn-typed',
      description: 'Therapy co-pay',
      amount: 42,
      note: 'Dr. Lee',
      categoryId: 'health_mentalHealth'
    }));

    const records: KeptDelete[] = [
      { id: 'txn-coffee', slots: [0, 2], type: 'expense', categoryId: 'food' },
      { id: 'txn-salary', slots: [], type: 'income', categoryId: 'pay' },
      { id: 'txn-typed', slots: [], type: 'expense', categoryId: 'health_mentalHealth' }
    ];
    expect(readKeptDeletes(UID)).toEqual(records);
    const stored = localStorage.getItem(keptDeletesKey(UID));
    expect(JSON.parse(stored ?? 'null')).withContext('what the device itself holds, field for field').toEqual(records);
    expect(stored).withContext('the description the reader typed').not.toContain('Therapy');
    expect(stored).withContext('the note the reader typed').not.toContain('Dr. Lee');
  });

  it('reads the one receipt a row from before the slot list held as slot 0', () => {
    keepDelete(UID, createTransaction({ id: 'txn-old', receiptUrl: 'https://receipts/old', categoryId: 'food' }));

    expect(readKeptDeletes(UID)).toEqual([{ id: 'txn-old', slots: [0], type: 'expense', categoryId: 'food' }]);
  });

  it('keeps one record per row, the latest in place of the one before', () => {
    keepDelete(UID, coffee);
    keepDelete(UID, salary);
    keepDelete(UID, { ...coffee, categoryId: 'drinks', receiptUrls: ['https://receipts/0'] });

    expect(readKeptDeletes(UID)).toEqual([
      { id: 'txn-salary', slots: [], type: 'income', categoryId: 'pay' },
      { id: 'txn-coffee', slots: [0], type: 'expense', categoryId: 'drinks' }
    ]);
  });

  it('forgets the row named and keeps the rest', () => {
    keepDelete(UID, coffee);
    keepDelete(UID, salary);

    forgetKeptDelete(UID, 'txn-coffee');
    forgetKeptDelete(UID, 'txn-never-kept');

    expect(readKeptDeletes(UID)).toEqual([{ id: 'txn-salary', slots: [], type: 'income', categoryId: 'pay' }]);
  });

  it('marks the row named as landed, through a write and a read and the next delete kept, and leaves the rest as they were', () => {
    keepDelete(UID, coffee);
    keepDelete(UID, salary);

    markKeptDeleteLanded(UID, 'txn-coffee');
    markKeptDeleteLanded(UID, 'txn-never-kept');
    keepDelete(UID, createTransaction({ id: 'txn-tea', type: 'expense', categoryId: 'food' }));

    const records: KeptDelete[] = [
      { id: 'txn-coffee', slots: [0, 2], type: 'expense', categoryId: 'food', landed: true },
      { id: 'txn-salary', slots: [], type: 'income', categoryId: 'pay' },
      { id: 'txn-tea', slots: [], type: 'expense', categoryId: 'food' }
    ];
    expect(readKeptDeletes(UID)).toEqual(records);
    expect(JSON.parse(localStorage.getItem(keptDeletesKey(UID)) ?? 'null')).withContext('on the device itself').toEqual(records);
  });

  it('keeps a delete confirmed again without the mark of the one before', () => {
    keepDelete(UID, coffee);
    markKeptDeleteLanded(UID, 'txn-coffee');

    keepDelete(UID, coffee);

    expect(readKeptDeletes(UID)).toEqual([{ id: 'txn-coffee', slots: [0, 2], type: 'expense', categoryId: 'food' }]);
  });

  it('removes the stored entry once nothing is left in it', () => {
    keepDelete(UID, coffee);
    forgetKeptDelete(UID, 'txn-coffee');

    expect(localStorage.getItem(keptDeletesKey(UID))).toBeNull();
  });

  it('keeps one account\'s deletes apart from another\'s, and erases one account\'s alone', () => {
    keepDelete(UID, coffee);
    keepDelete(OTHER, salary);
    keepDelete(`${UID}x`, coffee);

    expect(readKeptDeletes(OTHER).map(kept => kept.id)).toEqual(['txn-salary']);

    clearKeptDeletes(UID);

    expect(localStorage.getItem(keptDeletesKey(UID))).toBeNull();
    expect(readKeptDeletes(OTHER).map(kept => kept.id)).toEqual(['txn-salary']);
    expect(readKeptDeletes(`${UID}x`).map(kept => kept.id))
      .withContext('an account whose id begins with the one erased')
      .toEqual(['txn-coffee']);
  });

  describe('what another build or a broken write left', () => {
    it('reads text that is not JSON, or JSON that is not a list, as nothing kept', () => {
      for (const stored of ['{not json', '"txn-coffee"', '{"id":"txn-coffee"}', 'null', '7']) {
        localStorage.setItem(keptDeletesKey(UID), stored);
        expect(readKeptDeletes(UID)).withContext(stored).toEqual([]);
      }
    });

    it('keeps only the records of the shape it writes, each with only the fields it reads', () => {
      localStorage.setItem(keptDeletesKey(UID), JSON.stringify([
        { id: 'txn-coffee', slots: [0, 2], type: 'expense', categoryId: 'food', keptAt: 1700000000000 },
        { id: 'txn-no-slots', type: 'expense', categoryId: 'food' },
        { id: 'txn-bad-slot', slots: [0, -1], type: 'expense', categoryId: 'food' },
        { id: 'txn-half-slot', slots: [1.5], type: 'expense', categoryId: 'food' },
        { id: 'txn-transfer', slots: [], type: 'transfer', categoryId: 'food' },
        { id: 'txn-no-category', slots: [], type: 'income' },
        { id: '', slots: [], type: 'income', categoryId: 'pay' },
        { slots: [], type: 'income', categoryId: 'pay' },
        'txn-salary',
        null
      ]));

      expect(readKeptDeletes(UID)).toEqual([{ id: 'txn-coffee', slots: [0, 2], type: 'expense', categoryId: 'food' }]);
    });

    it('drops a landed mark it did not write and keeps the record, as one without a mark', () => {
      for (const landed of [false, 'true', 1, null, {}]) {
        localStorage.setItem(keptDeletesKey(UID), JSON.stringify([
          { id: 'txn-coffee', slots: [0], type: 'expense', categoryId: 'food', landed }
        ]));

        const [record] = readKeptDeletes(UID);

        expect(record).withContext(JSON.stringify(landed)).toEqual({ id: 'txn-coffee', slots: [0], type: 'expense', categoryId: 'food' });
        expect('landed' in record).withContext(JSON.stringify(landed)).toBeFalse();
      }
    });

    it('writes over what it could not read when it keeps the next delete', () => {
      localStorage.setItem(keptDeletesKey(UID), '{not json');

      keepDelete(UID, salary);

      expect(readKeptDeletes(UID)).toEqual([{ id: 'txn-salary', slots: [], type: 'income', categoryId: 'pay' }]);
    });
  });

  describe('storage it cannot use', () => {
    it('reads as nothing kept when a read is refused by the storage itself', () => {
      keepDelete(UID, coffee);
      spyOn(Storage.prototype, 'getItem').and.throwError('SecurityError');

      expect(readKeptDeletes(UID)).toEqual([]);
      expect(() => forgetKeptDelete(UID, 'txn-coffee')).not.toThrow();
    });

    it('never throws when the browser refuses a write, a full storage included', () => {
      const setItem = spyOn(Storage.prototype, 'setItem').and.throwError('QuotaExceededError');
      const removeItem = spyOn(Storage.prototype, 'removeItem').and.throwError('SecurityError');

      expect(() => keepDelete(UID, coffee)).not.toThrow();
      expect(readKeptDeletes(UID)).withContext('a write refused keeps nothing').toEqual([]);
      setItem.and.callThrough();
      keepDelete(UID, coffee);
      expect(() => forgetKeptDelete(UID, 'txn-coffee')).not.toThrow();
      expect(() => clearKeptDeletes(UID)).not.toThrow();

      removeItem.and.callThrough();
    });

    it('reads as nothing kept, and never throws, when the browser refuses localStorage itself (blocked site data)', () => {
      keepDelete(UID, coffee);
      const own = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        get: () => {
          throw new DOMException('Access is denied for this document.', 'SecurityError');
        }
      });
      try {
        expect(readKeptDeletes(UID)).toEqual([]);
        expect(() => keepDelete(UID, salary)).not.toThrow();
        expect(() => forgetKeptDelete(UID, 'txn-coffee')).not.toThrow();
        expect(() => clearKeptDeletes(UID)).not.toThrow();
      } finally {
        if (own) Object.defineProperty(globalThis, 'localStorage', own);
        else delete (globalThis as { localStorage?: Storage }).localStorage;
      }

      expect(readKeptDeletes(UID).map(kept => kept.id)).withContext('what was kept before, untouched').toEqual(['txn-coffee']);
    });
  });

  describe('the lock manager the app is handed', () => {
    it('is the browser\'s own Web Locks where it has them', () => {
      const locks = {} as LockManager;

      expect(lockManagerFactory({ locks } as Navigator)).toBe(locks);
      expect(lockManagerFactory()).toBe(navigator.locks);
    });

    it('is none where the browser has no Web Locks, or will not say', () => {
      const refusing = Object.defineProperty({}, 'locks', {
        get: () => {
          throw new Error('SecurityError');
        }
      }) as Navigator;

      expect(lockManagerFactory({} as Navigator)).toBeNull();
      expect(lockManagerFactory(refusing)).toBeNull();
    });
  });
});
