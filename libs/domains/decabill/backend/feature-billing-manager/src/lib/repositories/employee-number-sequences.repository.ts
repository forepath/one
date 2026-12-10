import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { EmployeeNumberSequenceEntity } from '../entities/employee-number-sequence.entity';
import { resolveNumberScopeKey } from '../utils/number-scope.utils';

/** Prefix of employee numbers (`EMP-000001`); its counter is independent of customer and supplier numbers. */
export const EMPLOYEE_NUMBER_PREFIX = 'EMP-';

@Injectable()
export class EmployeeNumberSequencesRepository {
  constructor(
    @InjectRepository(EmployeeNumberSequenceEntity)
    private readonly repository: Repository<EmployeeNumberSequenceEntity>,
  ) {}

  async nextEmployeeNumber(): Promise<{ number: string; numberScope: string }> {
    const scopeKey = resolveNumberScopeKey();

    return await this.repository.manager.transaction(async (manager) => {
      const rows = await manager.query(
        `
          INSERT INTO billing_employee_number_sequences (scope_key, last_value)
          VALUES ($1, 1)
          ON CONFLICT (scope_key)
          DO UPDATE SET last_value = billing_employee_number_sequences.last_value + 1
          RETURNING last_value
        `,
        [scopeKey],
      );
      const lastValue = Number(rows?.[0]?.last_value);

      if (!Number.isFinite(lastValue) || lastValue < 1) {
        throw new Error(`Failed to allocate employee number for scope ${scopeKey}`);
      }

      return {
        number: `${EMPLOYEE_NUMBER_PREFIX}${String(lastValue).padStart(6, '0')}`,
        numberScope: scopeKey,
      };
    });
  }
}
