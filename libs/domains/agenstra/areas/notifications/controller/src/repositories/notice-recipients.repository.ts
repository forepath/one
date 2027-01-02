import { ClientEntity, ClientUserEntity, UserEntity, UserRole } from '@forepath/identity/backend';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type FindOptionsWhere, In, IsNull, Repository } from 'typeorm';

import { MAX_NOTICE_RECIPIENTS } from '../constants/notice-limits.constants';

/** Reads the accounts that receive notices, and the names of workspaces. */
@Injectable()
export class NoticeRecipientsRepository {
  constructor(
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
    @InjectRepository(ClientUserEntity) private readonly members: Repository<ClientUserEntity>,
    @InjectRepository(ClientEntity) private readonly workspaces: Repository<ClientEntity>,
  ) {}

  /** Members and creators of the workspaces. */
  async listMemberIds(workspaceIds: readonly string[]): Promise<string[]> {
    const [members, creators] = await Promise.all([
      this.members.find({ select: { userId: true }, where: { clientId: In(workspaceIds) } }),
      this.workspaces.find({ select: { id: true, userId: true }, where: { id: In(workspaceIds) } }),
    ]);

    return [...members, ...creators].flatMap(({ userId }) => userId ?? []);
  }

  /** Those of the accounts that are not locked. With `staff` also all administrators and managers. */
  async listActiveAccountIds(ids: readonly string[], { staff }: { staff: boolean }): Promise<string[]> {
    const where: FindOptionsWhere<UserEntity>[] = [
      ...(ids.length > 0 ? [{ id: In(ids), lockedAt: IsNull() }] : []),
      ...(staff ? [{ role: In([UserRole.ADMIN, UserRole.MANAGER]), lockedAt: IsNull() }] : []),
    ];
    // Without a condition the query would find everyone
    const users =
      where.length > 0 ? await this.users.find({ select: { id: true }, where, take: MAX_NOTICE_RECIPIENTS }) : [];

    return users.map(({ id }) => id);
  }

  async findWorkspaceName(id: string): Promise<string | null> {
    const workspace = await this.workspaces.findOne({ where: { id }, select: { id: true, name: true } });

    return workspace?.name ?? null;
  }
}
