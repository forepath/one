import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

export type CustomData = Record<string, string>;

/** Names of the prototype. Custom data never reaches it. */
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Refuses names (400) that cannot be stored. */
export function assertCustomDataKey(key: string): void {
  if (!key || key.length > 64 || !/^[a-zA-Z0-9._-]+$/.test(key) || RESERVED_KEYS.has(key)) {
    throw new BadRequestException('Invalid custom data key');
  }
}

/** Stored values as texts. Records of employees also leave out reserved names that are already stored. */
export function normalizeCustomData(
  value: CustomData | null | undefined,
  { skipReserved = false }: { skipReserved?: boolean } = {},
): CustomData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, entry]) => entry != null && !(skipReserved && RESERVED_KEYS.has(key)))
      .map(([key, entry]) => [key, String(entry)]),
  );
}

export function withCustomData(stored: CustomData, key: string, value: string): CustomData {
  if (Object.hasOwn(stored, key)) throw new ConflictException('Custom data key already exists');

  return Object.fromEntries([...Object.entries(stored), [key, value]]);
}

export function withChangedCustomData(stored: CustomData, key: string, value: string): CustomData {
  assertStored(stored, key);

  return Object.fromEntries([...Object.entries(stored), [key, value]]);
}

export function withoutCustomData(stored: CustomData, key: string): CustomData {
  assertStored(stored, key);

  return Object.fromEntries(Object.entries(stored).filter(([entryKey]) => entryKey !== key));
}

function assertStored(stored: CustomData, key: string): void {
  if (!Object.hasOwn(stored, key)) throw new NotFoundException('Custom data key not found');
}
