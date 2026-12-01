import { BadRequestException } from '@nestjs/common';
import { readSearchFilter } from './search-filter';

describe('readSearchFilter', () => {
  it('treats an omitted or blank filter as empty', () => {
    expect(readSearchFilter(undefined)).toBe('');
    expect(readSearchFilter('   ')).toBe('');
  });

  it('accepts a trimmed value of exactly 100 characters', () => {
    const limit = 'a'.repeat(100);
    expect(readSearchFilter(' ' + limit + ' ')).toBe(limit);
  });

  it('rejects a filter longer than 100 characters and names the field', () => {
    expect(() => readSearchFilter('a'.repeat(101), 'major')).toThrow(
      'major tối đa 100 ký tự',
    );
  });

  it('rejects repeated or otherwise non-string values', () => {
    expect(() => readSearchFilter(['a', 'b'])).toThrow(BadRequestException);
  });
});
