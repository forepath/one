import type { ExchangeRateFilter } from '@decabill/tax-currency-api';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, type EntityManager, LessThanOrEqual, Repository } from 'typeorm';

import { MAX_RATE_AGE_DAYS } from '../constants/exchange-rates.constants';
import { AccountingFxRateEntity } from '../entities/accounting-fx-rate.entity';
import type { CurrentRate, EcbRate } from '../types/exchange-rates.types';

/** Stored rates: units of a currency per 1 EUR. They belong to the whole installation. */
@Injectable()
export class ExchangeRatesRepository {
  constructor(
    @InjectRepository(AccountingFxRateEntity)
    private readonly repository: Repository<AccountingFxRateEntity>,
  ) {}

  /** The latest rate on or before `date`, however old. A manual one wins over the ECB rate of the same day. */
  async findLatest(currency: string, date: string, manager?: EntityManager): Promise<AccountingFxRateEntity | null> {
    const repository = manager?.getRepository(AccountingFxRateEntity) ?? this.repository;
    const candidates = await repository.find({
      where: { currency, rateDate: LessThanOrEqual(date) },
      order: { rateDate: 'DESC' },
      take: 4,
    });
    const sameDay = candidates.filter(({ rateDate }) => rateDate === candidates[0].rateDate);

    return sameDay.find(({ source }) => source === 'manual') ?? sameDay[0] ?? null;
  }

  /** The latest rate per currency on or before `date`, at most 14 days old, sorted by currency. */
  async listCurrent(date: string): Promise<CurrentRate[]> {
    const rows: Array<{ currency: string; rate: string; rate_date: string }> = await this.repository.query(
      `SELECT DISTINCT ON (currency) currency, rate, rate_date::text AS rate_date
         FROM billing_accounting_fx_rates
        WHERE rate_date <= $1::date AND rate_date >= $1::date - ${MAX_RATE_AGE_DAYS}
        ORDER BY currency, rate_date DESC, (source = 'manual') DESC`,
      [date],
    );

    return rows.map((row) => ({ currency: row.currency, rate: Number(row.rate), rateDate: row.rate_date }));
  }

  async listPage(params: ExchangeRateFilter): Promise<{ items: AccountingFxRateEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('r')
      .orderBy('r.rateDate', 'DESC')
      .addOrderBy('r.currency', 'ASC')
      .take(params.limit)
      .skip(params.offset);

    if (params.currency) {
      qb.andWhere('r.currency = :currency', { currency: params.currency.toUpperCase() });
    }

    if (params.from) {
      qb.andWhere('r.rate_date >= :from', { from: params.from });
    }

    if (params.to) {
      qb.andWhere('r.rate_date <= :to', { to: params.to });
    }

    const search = params.search?.trim();

    if (search) {
      const codes = (params.searchCodes ?? []).filter((code) => /^[A-Z]{3}$/.test(code));
      const like = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

      qb.andWhere(
        new Brackets((where) => {
          where
            .where('r.currency ILIKE :like', { like })
            .orWhere('r.source ILIKE :like', { like })
            .orWhere('CAST(r.rate_date AS text) LIKE :like', { like });

          if (codes.length > 0) {
            where.orWhere('r.currency IN (:...codes)', { codes });
          }
        }),
      );
    }

    const [items, total] = await qb.getManyAndCount();

    return { items, total };
  }

  /** Replaces the manual rate of that day. */
  async saveManual(
    currency: string,
    rateDate: string,
    rate: number,
    userId: string | null,
  ): Promise<AccountingFxRateEntity> {
    await this.repository.query(
      `INSERT INTO billing_accounting_fx_rates (currency, rate_date, rate, source, created_by_user_id)
       VALUES ($1, $2, $3, 'manual', $4)
       ON CONFLICT (currency, rate_date, source) DO UPDATE SET rate = EXCLUDED.rate, created_by_user_id = EXCLUDED.created_by_user_id`,
      [currency, rateDate, rate, userId],
    );

    return await this.repository.findOneOrFail({ where: { currency, rateDate, source: 'manual' } });
  }

  async saveEcb(rates: readonly EcbRate[]): Promise<void> {
    for (const { currency, date, rate } of rates) {
      await this.repository.query(
        `INSERT INTO billing_accounting_fx_rates (currency, rate_date, rate, source) VALUES ($1, $2, $3, 'ecb')
         ON CONFLICT (currency, rate_date, source) DO UPDATE SET rate = EXCLUDED.rate`,
        [currency, date, rate],
      );
    }
  }

  async hasEcbRates(): Promise<boolean> {
    return (await this.findLatestEcbDate()) !== null;
  }

  async findLatestEcbDate(): Promise<string | null> {
    const [row]: Array<{ latest: string | null }> = await this.repository.query(
      `SELECT MAX(rate_date)::text AS latest FROM billing_accounting_fx_rates WHERE source = 'ecb'`,
    );

    return row?.latest ?? null;
  }
}
