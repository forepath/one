import type { OpencodeBuiltinModelStatus } from '@forepath/agenstra/shared/util-opencode-providers';

export class OpencodeProviderModelDto {
  id!: string;
  name!: string;
  /** models.dev release status; absent = active. OpenCode never offers `deprecated` (nor `alpha`) models. */
  status?: OpencodeBuiltinModelStatus;
}

export class OpencodeProviderDto {
  id!: string;
  name!: string;
  env!: string[];
  models!: OpencodeProviderModelDto[];
  npm?: string;
  api?: string;
}

export class OpencodeProvidersListDto {
  providers!: OpencodeProviderDto[];
  total!: number;
  limit!: number;
  offset!: number;
}
