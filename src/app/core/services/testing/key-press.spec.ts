import { pressKey } from './key-press';

describe('pressKey', () => {
  let button: HTMLButtonElement;
  let clicks: number;

  beforeEach(() => {
    button = document.createElement('button');
    button.type = 'button';
    clicks = 0;
    button.addEventListener('click', () => clicks++);
    document.body.appendChild(button);
  });

  afterEach(() => button.remove());

  it('presses a button on Enter, unless the keydown was cancelled', () => {
    pressKey(button, 'Enter');
    expect(clicks).withContext('Enter, let through').toBe(1);

    button.addEventListener('keydown', event => event.preventDefault(), { once: true });
    expect(pressKey(button, 'Enter').defaultPrevented).withContext('the keydown, cancelled').toBeTrue();
    expect(clicks).withContext('Enter, cancelled on the way').toBe(1);
  });

  it('presses nothing on End: it only moves', () => {
    const keydown = pressKey(button, 'End');
    expect(keydown.key).toBe('End');
    expect(clicks).toBe(0);
  });

  it('presses nothing on Home: it only moves, and whatever takes it on the way can cancel it', () => {
    const keydown = pressKey(button, 'Home');
    expect(keydown.key).toBe('Home');
    expect(keydown.bubbles).withContext('bubbles, to whatever holds the control').toBeTrue();
    expect(keydown.defaultPrevented).withContext('nothing took it').toBeFalse();
    expect(clicks).toBe(0);

    button.addEventListener('keydown', event => event.preventDefault(), { once: true });
    expect(pressKey(button, 'Home').defaultPrevented).withContext('the keydown, cancelled').toBeTrue();
    expect(clicks).withContext('Home, cancelled on the way').toBe(0);
  });

  it("carries the legacy key code Chrome also sends, only when asked: the menu's key manager moves on it", () => {
    const keys = ['Enter', ' ', 'End', 'Home'] as const;
    const codes = keys.map(key => pressKey(button, key, { legacyKeyCode: true }).keyCode);
    expect(codes).withContext('asked for').toEqual([13, 32, 35, 36]);

    const plain = keys.map(key => pressKey(button, key).keyCode);
    expect(plain).withContext('not asked for').toEqual([0, 0, 0, 0]);
  });
});
