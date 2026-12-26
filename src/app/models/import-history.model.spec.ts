import { REVIEW_AMOUNT_CONFIDENCE, VERIFY_FIELD_THRESHOLD, gradeNeedsVerification } from './import-history.model';

describe('gradeNeedsVerification', () => {
  it('sends a grade under the bar to review and passes one at the bar', () => {
    expect(gradeNeedsVerification(0)).withContext('an unreadable field, graded zero').toBeTrue();
    expect(gradeNeedsVerification(VERIFY_FIELD_THRESHOLD - 0.01))
      .withContext('a grade just under the bar')
      .toBeTrue();
    expect(gradeNeedsVerification(VERIFY_FIELD_THRESHOLD))
      .withContext('a grade exactly at the bar')
      .toBeFalse();
    expect(gradeNeedsVerification(1)).withContext('a grade above the bar').toBeFalse();
  });

  it('reads an ungraded field as nobody\'s doubt', () => {
    expect(gradeNeedsVerification(undefined)).toBeFalse();
  });
});

describe('REVIEW_AMOUNT_CONFIDENCE', () => {
  it('holds the grade of an amount to check under the review bar', () => {
    expect(REVIEW_AMOUNT_CONFIDENCE).toBeLessThan(VERIFY_FIELD_THRESHOLD);
    expect(gradeNeedsVerification(REVIEW_AMOUNT_CONFIDENCE)).toBeTrue();
  });
});
