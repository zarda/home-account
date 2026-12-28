import { NewestPick } from './newest-pick.utils';

describe('NewestPick', () => {
  it('answers that a pick is the newest until another is made on the same control', () => {
    const picks = new NewestPick<'currency' | 'dateFormat'>();

    const first = picks.take('currency');
    expect(first()).withContext('the only pick').toBeTrue();

    const second = picks.take('currency');
    expect(first()).withContext('the first, once a second was made').toBeFalse();
    expect(second()).withContext('the second').toBeTrue();
  });

  it('keeps each control its own count, so a pick on one leaves the newest of another as it was', () => {
    const picks = new NewestPick<'currency' | 'dateFormat'>();

    const currency = picks.take('currency');
    const dateFormat = picks.take('dateFormat');

    expect(currency()).withContext('the currency pick, after a date format pick').toBeTrue();
    expect(dateFormat()).toBeTrue();
  });

  it('keeps each page its own count', () => {
    const one = new NewestPick<'currency'>();
    const other = new NewestPick<'currency'>();

    const first = one.take('currency');
    other.take('currency');

    expect(first()).toBeTrue();
  });
});
