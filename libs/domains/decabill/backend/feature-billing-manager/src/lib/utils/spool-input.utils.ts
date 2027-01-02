import { permanentSpoolError } from '@decabill/output-api';
import { type ClassConstructor, plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

/** Checks the stored input of a job with the class that has checked the request. */
export async function readSpoolInput<T extends object>(
  input: ClassConstructor<T>,
  value: unknown,
  message = 'Invalid printout job input',
): Promise<T> {
  const instance = plainToInstance(input, value ?? {});
  const errors = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });

  if (errors.length > 0) throw permanentSpoolError(message);

  return instance;
}
