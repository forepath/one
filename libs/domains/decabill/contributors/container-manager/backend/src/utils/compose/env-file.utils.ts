import { EnvFileError, parseEnvFile as parse } from '@forepath/decabill/backend/util-addon-scripts';

import { ComposeDocumentError } from './compose-document-error.utils';

/** Variables of the `.env` file of a project or stack. Its problems are reported like those of the compose file. */
export function parseEnvFile(text: string): Array<[string, string]> {
  try {
    return parse(text);
  } catch (error) {
    throw error instanceof EnvFileError ? new ComposeDocumentError(error.message) : error;
  }
}
