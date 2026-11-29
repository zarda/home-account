import { TestBed } from '@angular/core/testing';
import { Storage } from '@angular/fire/storage';
import { StorageService, MAX_RECEIPT_BYTES } from './storage.service';
import { IMPORT_FILE_MAX_BYTES } from './share-intake.service';
import { RECEIPT_IMAGE_UNREADABLE } from '../utils/receipt-image.utils';
import storageRules from '../../../../storage.rules';

describe('StorageService', () => {
  let service: StorageService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        StorageService,
        { provide: Storage, useValue: {} }
      ]
    });
    service = TestBed.inject(StorageService);
  });

  it('creates the service', () => {
    expect(service).toBeTruthy();
  });

  it('caps the receipt size at 2 MB', () => {
    expect(MAX_RECEIPT_BYTES).toBe(2 * 1024 * 1024);
  });

  describe('the storage.rules size ceiling', () => {
    /** Multiplies a `2 * 1024 * 1024` expression out; anything but digits and `*` is refused, never evaluated. */
    function product(expression: string): number {
      if (!/^[\d\s*]+$/.test(expression)) {
        throw new Error(`Not a plain product: ${expression}`);
      }
      return expression
        .split('*')
        .map(factor => Number(factor.trim()))
        .reduce((total, factor) => total * factor, 1);
    }

    const ceilings = Array.from(
      storageRules.matchAll(/request\.resource\.size\s*<=\s*([^\n&|;)]+)/g),
      match => match[1].trim()
    );

    it('finds the size clauses it is meant to check', () => {
      const mentions = storageRules.match(/request\.resource\.size\b/g) ?? [];
      expect(ceilings.length).toBeGreaterThan(0);
      expect(ceilings.length)
        .withContext('a request.resource.size clause not written as <= …')
        .toBe(mentions.length);
    });

    it('holds every size clause to MAX_RECEIPT_BYTES', () => {
      expect(ceilings.map(product)).toEqual(ceilings.map(() => MAX_RECEIPT_BYTES));
    });

    it('keeps the intake ceiling for originals at or above the stored-photo ceiling', () => {
      expect(IMPORT_FILE_MAX_BYTES).toBeGreaterThanOrEqual(MAX_RECEIPT_BYTES);
    });

    it('caps an imported file at 10 MB, the figure the refusal and the docs state', () => {
      expect(IMPORT_FILE_MAX_BYTES).toBe(10 * 1024 * 1024);
    });
  });

  it('names an oversized file it cannot decode, rather than failing vaguely', async () => {
    const undecodable = new File(
      ['x'.repeat(MAX_RECEIPT_BYTES + 1)],
      'big.heic',
      { type: 'image/heic' }
    );

    await expectAsync(
      service.uploadReceipt('uid', 'txn-1', undecodable)
    ).toBeRejectedWithError(RECEIPT_IMAGE_UNREADABLE);
  });

  it('refuses the same file on a non-zero slot too', async () => {
    const undecodable = new File(
      ['x'.repeat(MAX_RECEIPT_BYTES + 1)],
      'big.heic',
      { type: 'image/heic' }
    );

    await expectAsync(
      service.uploadReceipt('uid', 'txn-1', undecodable, 2)
    ).toBeRejectedWithError(RECEIPT_IMAGE_UNREADABLE);
  });
});
