import { BadRequestException } from '@nestjs/common';

const MAX_SEARCH_LENGTH = 100;

export function readSearchFilter(value: unknown, field = 'search'): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') {
    throw new BadRequestException(`${field} phải là chuỗi`);
  }

  const text = value.trim();
  if (text.length > MAX_SEARCH_LENGTH) {
    throw new BadRequestException(`${field} tối đa ${MAX_SEARCH_LENGTH} ký tự`);
  }
  return text;
}
