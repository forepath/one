import { isKnownCurrency } from '@forepath/shared/shared/util-currency';
import { Transform } from 'class-transformer';
import { registerDecorator, type ValidationOptions } from 'class-validator';

/** Trims and upper-cases string input (`' usd '` → `'USD'`); other values pass unchanged for validation. */
export function toCurrencyCode({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

/**
 * Currency input restricted to the known ISO 4217 codes (`KNOWN_CURRENCY_CODES` of
 * `@forepath/shared/shared/util-currency`). Trims and upper-cases first, so `usd` from older clients still works.
 * Combine with `@IsOptional()` where the currency may be omitted (callers then default to EUR).
 */
export function IsKnownCurrency(validationOptions?: ValidationOptions): PropertyDecorator {
  const transform = Transform(toCurrencyCode);

  return (object: object, propertyName: string | symbol) => {
    transform(object, propertyName);
    registerDecorator({
      name: 'isKnownCurrency',
      target: object.constructor,
      propertyName: propertyName as string,
      options: {
        message: `${String(propertyName)} must be a known ISO 4217 currency code`,
        ...validationOptions,
      },
      validator: {
        validate: (value: unknown) => isKnownCurrency(value),
      },
    });
  };
}
