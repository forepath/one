import {
  assertNoCredentialKeysInConfig as assertNoCredentialKeysInConfigShared,
  assertNoV1RootKeys,
  assertOverlayRespectsHeredity,
  assertSecretsRespectLocks,
  type InheritedAdditiveEntry,
  type JsonObject,
  OpencodeConfigValidationError,
} from '@forepath/agenstra/shared/util-opencode-config';
import { BadRequestException } from '@nestjs/common';

/** Runs checks of the shared library and answers with 400 when one of them fails. */
export function rejectInvalidConfig(check: () => void): void {
  try {
    check();
  } catch (error) {
    if (error instanceof OpencodeConfigValidationError) {
      throw new BadRequestException(error.message);
    }

    throw error;
  }
}

/** Credentials belong into the encrypted secrets, never into the configuration itself. */
export function assertNoCredentialKeysInConfig(config: Record<string, unknown> | null | undefined): void {
  rejectInvalidConfig(() => assertNoCredentialKeysInConfigShared(config as JsonObject | null | undefined));
}

export function assertWritableOverlay(
  config: Record<string, unknown> | null | undefined,
  lockedPaths: string[],
  inheritedAdditive: InheritedAdditiveEntry[],
): void {
  const overlay = (config ?? undefined) as JsonObject | undefined;

  rejectInvalidConfig(() => {
    assertNoCredentialKeysInConfigShared(overlay);
    assertNoV1RootKeys(overlay);
    assertOverlayRespectsHeredity(overlay, lockedPaths, inheritedAdditive);
  });
}

export function assertWritableSecrets(secrets: Record<string, string> | null | undefined, lockedPaths: string[]): void {
  if (secrets === undefined || secrets === null) {
    return;
  }

  rejectInvalidConfig(() => assertSecretsRespectLocks(secrets, lockedPaths));
}
