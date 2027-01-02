import { ValidateBy, type ValidationOptions } from 'class-validator';

import { listInstalledAssistants } from '../utils/installed-assistants.utils';

/** The value is the type of an assistant that is installed. */
export function IsInstalledAssistant(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isInstalledAssistant',
      validator: {
        validate: (value: unknown) => typeof value === 'string' && listInstalledAssistants().includes(value),
        defaultMessage: () => `Agent type must be one of: ${listInstalledAssistants().join(', ')}`,
      },
    },
    options,
  );
}
