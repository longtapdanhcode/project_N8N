import { escapeRegex } from './escape-regex';

describe('escapeRegex', () => {
  it.each(['(', '[', 'a.b', '23IT+', 'a\\b', '^môn$'])(
    'matches %s as literal text',
    (value) => {
      const pattern = new RegExp('^' + escapeRegex(value) + '$');
      expect(pattern.test(value)).toBe(true);
      expect(pattern.test(value + 's')).toBe(false);
    },
  );

  it('keeps a dot from matching another character', () => {
    expect(new RegExp(escapeRegex('a.b')).test('axb')).toBe(false);
  });
});
