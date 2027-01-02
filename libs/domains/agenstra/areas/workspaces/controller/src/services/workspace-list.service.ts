import {
  findSearchIds,
  hydrateBySearchIds,
  sanitizeListSearch,
  SEARCH_INDEX,
  type SearchIndexApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { type ClientEntity, ClientUsersRepository } from '@forepath/identity/backend';
import type { UserInfoFromRequest } from '@forepath/shared/backend/util-access';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { ClientResponseDto } from '../dto/client-response.dto';
import { ClientsRepository } from '../repositories/clients.repository';

import { WorkspaceAccessService } from './workspace-access.service';
import { WorkspaceAnswersService } from './workspace-answers.service';

interface WorkspaceListPage {
  readonly limit: number;
  readonly offset: number;
  readonly search?: string;
}

const MAX_SEARCH_RESULTS = 10_000;
const MAX_WORKSPACES = 1000;

/** Workspaces that somebody may read. */
@Injectable()
export class WorkspaceListService {
  private readonly logger = new Logger(WorkspaceListService.name);

  constructor(
    private readonly clients: ClientsRepository,
    private readonly members: ClientUsersRepository,
    private readonly access: WorkspaceAccessService,
    private readonly answers: WorkspaceAnswersService,
    @Inject(SEARCH_INDEX) private readonly searchIndex: SearchIndexApi,
  ) {}

  async list(page: WorkspaceListPage, caller: UserInfoFromRequest): Promise<ClientResponseDto[]> {
    return await this.answers.describeWithHost(await this.listReadable(page, caller), caller);
  }

  /** Throws `NotFoundException` or `ForbiddenException`. */
  async get(id: string, caller: UserInfoFromRequest): Promise<ClientResponseDto> {
    const client = await this.clients.getById(id);

    await this.access.assertMayRead(id, caller);

    return (await this.answers.describeWithHost([client], caller))[0];
  }

  private async listReadable(
    { limit, offset, search }: WorkspaceListPage,
    caller: UserInfoFromRequest,
  ): Promise<ClientEntity[]> {
    const term = sanitizeListSearch(search);

    // Without an account nobody sees anything, whatever the role says
    if (!this.access.isUnrestricted(caller) && (!caller.userId || !caller.userRole)) return [];

    if (this.access.seesEverything(caller)) {
      return term ? await this.searchAll(term, limit, offset) : await this.clients.listPage(limit, offset);
    }

    const own = await this.listOwn(caller.userId);

    return (term ? await this.searchOwn(own, term) : own).slice(offset, offset + limit);
  }

  /** Those that the user has created, and those with a membership. */
  private async listOwn(userId: string | undefined): Promise<ClientEntity[]> {
    if (!userId) return [];

    const ids = new Set((await this.members.findByUserId(userId)).map(({ clientId }) => clientId));

    return (await this.clients.listPage(MAX_WORKSPACES, 0)).filter(
      (client) => client.userId === userId || ids.has(client.id),
    );
  }

  private async searchAll(search: string, limit: number, offset: number): Promise<ClientEntity[]> {
    const clientIds = await this.clients.listIds();

    return (
      (await this.searchInIndex(search, clientIds, limit, offset)) ??
      (await this.clients.listFiltered(limit, offset, { search, clientIds }))
    );
  }

  private async searchOwn(own: ClientEntity[], search: string): Promise<ClientEntity[]> {
    const clientIds = own.map(({ id }) => id);
    const found = await this.searchInIndex(search, clientIds, MAX_SEARCH_RESULTS, 0);

    if (found) return found;

    const text = search.toLowerCase();

    return own.filter(({ id, name, description, endpoint }) =>
      [id, name, description, endpoint].some((value) => (value ?? '').toLowerCase().includes(text)),
    );
  }

  /** `null` when the database has to be searched instead. */
  private async searchInIndex(
    query: string,
    clientIds: string[],
    limit: number,
    offset: number,
  ): Promise<ClientEntity[] | null> {
    const hits = await findSearchIds(
      this.searchIndex,
      { entityType: 'clients', query, clientIds, limit, offset },
      this.logger,
    );
    const found = await hydrateBySearchIds(
      hits,
      (ids) => this.clients.listByIds(ids),
      ({ id }) => id,
    );

    return found?.items ?? null;
  }
}
