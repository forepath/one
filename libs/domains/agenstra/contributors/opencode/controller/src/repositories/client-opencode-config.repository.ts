import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ClientOpencodeConfigEntity } from '../entities/client-opencode-config.entity';

@Injectable()
export class ClientOpencodeConfigRepository {
  constructor(
    @InjectRepository(ClientOpencodeConfigEntity)
    private readonly repository: Repository<ClientOpencodeConfigEntity>,
  ) {}

  async findByClientId(clientId: string): Promise<ClientOpencodeConfigEntity | null> {
    return await this.repository.findOne({ where: { clientId } });
  }

  create(clientId: string): ClientOpencodeConfigEntity {
    return this.repository.create({ clientId });
  }

  async save(row: ClientOpencodeConfigEntity): Promise<ClientOpencodeConfigEntity> {
    return await this.repository.save(row);
  }
}
