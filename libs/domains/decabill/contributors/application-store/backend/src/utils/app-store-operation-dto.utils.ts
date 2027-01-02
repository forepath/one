import type { AppOperationDto } from '../dto/app-installation.dto';
import type { AppStoreOperationEntity } from '../entities/app-store-operation.entity';

export function toOperationDto(operation: AppStoreOperationEntity): AppOperationDto {
  return {
    id: operation.id,
    kind: operation.kind,
    status: operation.status,
    params: operation.params as Record<string, unknown>,
    error: operation.error,
    errorCode: operation.errorCode ?? null,
    log: operation.log,
    queuedAt: operation.queuedAt.toISOString(),
    startedAt: operation.startedAt?.toISOString() ?? null,
    finishedAt: operation.finishedAt?.toISOString() ?? null,
  };
}
