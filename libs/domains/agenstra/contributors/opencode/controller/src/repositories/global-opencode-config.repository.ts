import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { GlobalOpencodeConfigEntity } from '../entities/global-opencode-config.entity';

@Injectable()
export class GlobalOpencodeConfigRepository {
  constructor(
    @InjectRepository(GlobalOpencodeConfigEntity)
    private readonly repository: Repository<GlobalOpencodeConfigEntity>,
  ) {}

  /** There is one row at most. Should there be more, the newest counts. */
  async findCurrent(): Promise<GlobalOpencodeConfigEntity | null> {
    const [row] = await this.repository.find({ take: 1, order: { updatedAt: 'DESC' } });

    return row ?? null;
  }

  create(): GlobalOpencodeConfigEntity {
    return this.repository.create({});
  }

  async save(row: GlobalOpencodeConfigEntity): Promise<GlobalOpencodeConfigEntity> {
    return await this.repository.save(row);
  }
}
