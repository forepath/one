import { buildSearchTermCondition } from '@forepath/agenstra/backend/util-contributor-host';
import { AuthenticationType, ClientEntity, ClientUserEntity } from '@forepath/identity/backend';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

const SEARCHED_COLUMNS = ['c.name', 'c.description', 'CAST(c.id AS text)'];

/**
 * Repository for client database operations.
 * Abstracts TypeORM-specific details and provides intention-revealing methods.
 */
@Injectable()
export class ClientsRepository {
  constructor(
    @InjectRepository(ClientEntity)
    private readonly repository: Repository<ClientEntity>,
  ) {}

  /**
   * Find a client by ID.
   * @param id - The UUID of the client
   * @returns The client entity if found
   * @throws NotFoundException if client is not found
   */
  async getById(id: string): Promise<ClientEntity> {
    const client = await this.repository.findOne({ where: { id } });

    if (!client) {
      throw new NotFoundException(`Client with ID ${id} not found`);
    }

    return client;
  }

  /**
   * Find a client by ID without throwing an error.
   * @param id - The UUID of the client
   * @returns The client entity if found, null otherwise
   */
  async findById(id: string): Promise<ClientEntity | null> {
    return await this.repository.findOne({ where: { id } });
  }

  /**
   * Find a client by name.
   * @param name - The name of the client
   * @returns The client entity if found, null otherwise
   */
  async findByName(name: string): Promise<ClientEntity | null> {
    return await this.repository.findOne({ where: { name } });
  }

  /**
   * Find all clients with pagination.
   * @param limit - Maximum number of clients to return
   * @param offset - Number of clients to skip
   * @returns Array of client entities
   */
  async listPage(limit = 10, offset = 0): Promise<ClientEntity[]> {
    return await this.repository.find({
      take: limit,
      skip: offset,
      order: { createdAt: 'DESC' },
    });
  }

  async listByIds(ids: string[]): Promise<ClientEntity[]> {
    if (ids.length === 0) {
      return [];
    }

    const rows = await this.repository.findBy({ id: In(ids) });
    const byId = new Map(rows.map((row) => [row.id, row]));

    return ids.map((id) => byId.get(id)).filter((row): row is ClientEntity => row != null);
  }

  async listFiltered(
    limit: number,
    offset: number,
    options?: { search?: string; clientIds?: string[] },
  ): Promise<ClientEntity[]> {
    const qb = this.repository.createQueryBuilder('c').orderBy('c.createdAt', 'DESC');

    if (options?.clientIds?.length) {
      qb.andWhere('c.id IN (:...clientIds)', { clientIds: options.clientIds });
    }

    const term = buildSearchTermCondition(SEARCHED_COLUMNS, options?.search);

    if (term) qb.andWhere(term.condition, term.parameters);

    qb.take(limit).skip(offset);

    return await qb.getMany();
  }

  /**
   * Count total number of clients.
   * @returns Total count of clients
   */
  async count(): Promise<number> {
    return await this.repository.count();
  }

  /**
   * Find all client IDs (for statistics access filtering).
   * @returns Array of client UUIDs
   */
  async listIds(): Promise<string[]> {
    const rows = await this.repository.find({ select: { id: true } });

    return rows.map((r) => r.id);
  }

  /**
   * Find the endpoint of every client (to detect agent-managers that host several workspaces).
   * @returns Array of client ids with their endpoint
   */
  async listEndpoints(): Promise<{ id: string; endpoint: string }[]> {
    const rows = await this.repository.find({ select: { id: true, endpoint: true } });

    return rows.map((r) => ({ id: r.id, endpoint: r.endpoint }));
  }

  /**
   * Find all clients with minimal fields for statistics mirror sync.
   * @returns Array of client sync data
   */
  async listForStatistics(): Promise<
    { id: string; name: string; endpoint: string; authenticationType: AuthenticationType }[]
  > {
    const rows = await this.repository.find({
      select: { id: true, name: true, endpoint: true, authenticationType: true },
    });

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      endpoint: r.endpoint,
      authenticationType: r.authenticationType,
    }));
  }

  /**
   * Find client IDs where the user is the creator.
   * @param userId - The UUID of the user (creator)
   * @returns Array of client UUIDs
   */
  async listIdsByCreatorId(userId: string): Promise<string[]> {
    const rows = await this.repository.find({
      where: { userId },
      select: { id: true },
    });

    return rows.map((r) => r.id);
  }

  /** The creator and the members of each workspace. Administrators are not listed. */
  async listReaders(ids: readonly string[]): Promise<Map<string, string[]>> {
    const [workspaces, members] = await Promise.all([
      this.repository.find({ select: { id: true, userId: true }, where: { id: In([...ids]) } }),
      this.repository.manager.find(ClientUserEntity, {
        select: { clientId: true, userId: true },
        where: { clientId: In([...ids]) },
      }),
    ]);

    return new Map(
      workspaces.map(({ id, userId }) => [
        id,
        [
          ...new Set([
            ...(userId ? [userId] : []),
            ...members.filter(({ clientId }) => clientId === id).map((member) => member.userId),
          ]),
        ],
      ]),
    );
  }

  /**
   * Create a new client.
   * @param dto - Data transfer object for creating a client
   * @returns The created client entity
   */
  async create(dto: Partial<ClientEntity>): Promise<ClientEntity> {
    const client = this.repository.create(dto);

    return await this.repository.save(client);
  }

  /**
   * Update an existing client.
   * @param id - The UUID of the client to update
   * @param dto - Data transfer object for updating a client
   * @returns The updated client entity
   * @throws NotFoundException if client is not found
   */
  async update(id: string, dto: Partial<ClientEntity>): Promise<ClientEntity> {
    const client = await this.getById(id);

    Object.assign(client, dto);

    return await this.repository.save(client);
  }

  /**
   * Delete a client by ID.
   * @param id - The UUID of the client to delete
   * @throws NotFoundException if client is not found
   */
  async delete(id: string): Promise<void> {
    const client = await this.getById(id);

    await this.repository.remove(client);
  }
}
