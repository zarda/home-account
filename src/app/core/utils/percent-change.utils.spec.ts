import { roundsToNoChange } from './percent-change.utils';

describe('roundsToNoChange', () => {
  for (const percent of [0, -0, 0.04, -0.04, 1e-12]) {
    it(`calls ${percent}% no change`, () => {
      expect(roundsToNoChange(percent)).toBeTrue();
    });
  }

  for (const percent of [0.05, -0.05, 0.1, -0.1, 33.3, -100]) {
    it(`calls ${percent}% a change`, () => {
      expect(roundsToNoChange(percent)).toBeFalse();
    });
  }
});
