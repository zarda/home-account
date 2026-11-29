import { isSeed, newSeed, opaqueRowId, toHex } from './opaque-id.utils';

describe('opaque-id.utils', () => {
  const ruleId = 'q7Lx2mPaVn9RtB4cKd1Z';
  const ms = 1_760_000_000_123;

  it('encodes bytes as zero-padded lower-case hex', () => {
    expect(toHex(new Uint8Array([0, 1, 15, 16, 171, 255]))).toBe('00010f10abff');
  });

  it('draws a seed of 32 lower-case hex characters, and two draws differ', () => {
    const first = newSeed();
    const second = newSeed();

    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(second).toMatch(/^[0-9a-f]{32}$/);
    expect(second).not.toBe(first);
  });

  it('accepts a seed it drew', () => {
    expect(isSeed(newSeed())).toBe(true);
    expect(isSeed('0123456789abcdef0123456789abcdef')).toBe(true);
  });

  it('refuses upper case, a wrong length, non-hex characters and non-strings as a seed', () => {
    expect(isSeed('0123456789ABCDEF0123456789abcdef')).toBe(false);
    expect(isSeed('0123456789abcdef0123456789abcde')).toBe(false);
    expect(isSeed('0123456789abcdef0123456789abcdef0')).toBe(false);
    expect(isSeed('0123456789abcdeg0123456789abcdef')).toBe(false);
    expect(isSeed('')).toBe(false);
    expect(isSeed(undefined)).toBe(false);
    expect(isSeed(null)).toBe(false);
    expect(isSeed(123456789)).toBe(false);
    expect(isSeed({})).toBe(false);
    expect(isSeed(['0123456789abcdef0123456789abcdef'])).toBe(false);
  });

  it('is deterministic', async () => {
    const first = await opaqueRowId('rec', ruleId, ms);
    const second = await opaqueRowId('rec', ruleId, ms);

    expect(second).toBe(first);
  });

  it('is 32 lower-case hex characters, with no underscore or slash', async () => {
    const ids = await Promise.all([
      opaqueRowId('rec', ruleId, ms),
      opaqueRowId('rec', ruleId, ms + 86_400_000),
      opaqueRowId('scan', 'a1b2c3d4e5f60718293a4b5c6d7e8f90', 0),
      opaqueRowId('scan', 'a1b2c3d4e5f60718293a4b5c6d7e8f90', 7),
    ]);

    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{32}$/);
      expect(id).not.toContain('_');
      expect(id).not.toContain('/');
    }
  });

  it('contains neither an input id nor the millisecond value', async () => {
    const id = await opaqueRowId('rec', ruleId, ms);

    expect(id).not.toContain(ruleId);
    expect(id.includes(String(ms))).toBe(false);
  });

  it('contains no hex-only input id either, the only kind that could appear in a hex id', async () => {
    const hexSeed = '0123456789abcdef0123456789abcdef';
    const hexRule = 'deadbeef00112233';

    const [scan, rec, salted] = await Promise.all([
      opaqueRowId('scan', hexSeed, 0),
      opaqueRowId('rec', hexRule, ms),
      opaqueRowId('rec', hexSeed, hexRule, ms),
    ]);

    expect(scan).not.toContain(hexSeed);
    expect(scan).not.toContain(hexSeed.slice(0, 8));
    expect(rec).not.toContain(hexRule);
    expect(rec).not.toContain(hexRule.slice(0, 8));
    expect(salted).withContext('the salt, which a household copy must not carry').not.toContain(hexSeed);
    expect(salted).withContext('the salt, which a household copy must not carry').not.toContain(hexSeed.slice(0, 8));
    expect(salted).not.toContain(hexRule);
    expect(salted).not.toContain(hexRule.slice(0, 8));
  });

  it('gives two indexes of one seed no shared 4-character prefix', async () => {
    const seed = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
    const ids = await Promise.all(
      [0, 1, 2, 3, 4, 5].map(index => opaqueRowId('scan', seed, index))
    );

    const prefixes = ids.map(id => id.slice(0, 4));
    expect(new Set(prefixes).size).toBe(ids.length);
  });

  it('gives two salts two ids, and neither is the unsalted id', async () => {
    const [unsalted, first, second] = await Promise.all([
      opaqueRowId('rec', ruleId, ms),
      opaqueRowId('rec', '00112233445566778899aabbccddeeff', ruleId, ms),
      opaqueRowId('rec', 'ffeeddccbbaa99887766554433221100', ruleId, ms),
    ]);

    expect(first).not.toBe(second);
    expect(first).not.toBe(unsalted);
    expect(second).not.toBe(unsalted);
  });

  it('keeps the two kinds apart for the same parts', async () => {
    const rec = await opaqueRowId('rec', ruleId, ms);
    const scan = await opaqueRowId('scan', ruleId, ms);

    expect(rec).not.toBe(scan);
  });

  it('keeps part boundaries and part types in the preimage', async () => {
    const [left, right] = await Promise.all([
      opaqueRowId('rec', 'a:b', 'c'),
      opaqueRowId('rec', 'a', 'b:c'),
    ]);
    expect(left).not.toBe(right);

    const [text, num] = await Promise.all([
      opaqueRowId('scan', 'x', '5'),
      opaqueRowId('scan', 'x', 5),
    ]);
    expect(text).not.toBe(num);
  });

  it('pins the exact ids for known inputs', async () => {
    expect(await opaqueRowId('rec', 'rule1', 1))
      .withContext('persisted rows carry this id: a failure means the helper changed, not the literal')
      .toBe('c5f49f1c8d24ddb3423ef31980c05ce1');
    expect(await opaqueRowId('rec', '00112233445566778899aabbccddeeff', 'rule1', 1))
      .withContext('persisted rows carry this id: a failure means the helper changed, not the literal')
      .toBe('e3e86f902d84ead0754cf709449f6596');
    expect(await opaqueRowId('scan', '0123456789abcdef0123456789abcdef', 0))
      .withContext('persisted rows carry this id: a failure means the helper changed, not the literal')
      .toBe('071013a6631227ed7c099b245af187c8');
  });
});
