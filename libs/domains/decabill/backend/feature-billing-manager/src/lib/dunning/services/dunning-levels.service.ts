import { isOutputLanguage, type OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';

import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { roundMoney } from '../../utils/settlement-state.util';
import {
  DEFAULT_DUNNING_LEVELS,
  DUNNING_COST_REIMBURSEMENT_MAX,
  DUNNING_DAYS_MAX,
  DUNNING_LEVEL_NAME_MAX_LENGTH,
  DUNNING_MAX_LEVELS,
  DUNNING_TEXT_MAX_LENGTH,
  type DunningLevelDefinition,
} from '../constants/dunning.constants';
import type { DunningLevelTranslations } from '../entities/dunning-level.entity';
import { DunningLevelsRepository } from '../repositories/dunning.repositories';

export interface DunningLevelsView {
  /** True while the tenant uses the built-in levels. */
  defaults: boolean;
  levels: DunningLevelDefinition[];
}

/** Strips control characters (except line breaks) and trims; blank → null. */
export function cleanDunningText(value: string | null | undefined, maxLength: number): string | null {
  const cleaned = (value ?? '')
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .trim();

  return cleaned ? cleaned.slice(0, maxLength) : null;
}

/** Texts of a level printed on a notice. */
export interface LocalizedDunningLevelTexts {
  name: string;
  introText: string | null;
  closingText: string | null;
}

/** A level's texts in a language: each field from `translations[language]` when set, else the plain column. */
export function localizeDunningLevel(
  level: Pick<DunningLevelDefinition, 'name' | 'introText' | 'closingText' | 'translations'>,
  language: OutputLanguage,
): LocalizedDunningLevelTexts {
  const translated = level.translations?.[language];

  return {
    name: translated?.name?.trim() || level.name,
    introText: translated?.introText?.trim() || level.introText,
    closingText: translated?.closingText?.trim() || level.closingText,
  };
}

/**
 * Cleans the per-language texts of a level: known output languages only (unknown codes are refused), each field
 * cleaned like the plain texts; empty fields and languages are dropped (null when nothing is left).
 */
export function cleanDunningLevelTranslations(
  level: number,
  input: DunningLevelTranslations | null | undefined,
): DunningLevelTranslations | null {
  if (input === null || input === undefined) {
    return null;
  }

  if (typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException(`Level ${level}: translations must be an object keyed by language`);
  }

  const cleaned: DunningLevelTranslations = {};

  for (const [language, texts] of Object.entries(input)) {
    if (!isOutputLanguage(language)) {
      throw new BadRequestException(`Level ${level}: unsupported translation language "${language}"`);
    }

    if (texts === null || texts === undefined) {
      continue;
    }

    const name = cleanDunningText(texts.name, DUNNING_LEVEL_NAME_MAX_LENGTH)?.replace(/\n/g, ' ') ?? null;
    const introText = cleanDunningText(texts.introText, DUNNING_TEXT_MAX_LENGTH);
    const closingText = cleanDunningText(texts.closingText, DUNNING_TEXT_MAX_LENGTH);

    if (name || introText || closingText) {
      cleaned[language] = { name, introText, closingText };
    }
  }

  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

/** Tenant dunning levels (Administration → Dunning); built-in defaults apply while a tenant has none. */
@Injectable()
export class DunningLevelsService {
  constructor(
    private readonly repository: DunningLevelsRepository,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
  ) {}

  async getLevels(): Promise<DunningLevelDefinition[]> {
    return (await this.view()).levels;
  }

  async view(): Promise<DunningLevelsView> {
    const rows = await this.repository.findForTenant();

    if (rows.length === 0) {
      return {
        defaults: true,
        levels: DEFAULT_DUNNING_LEVELS.map((level) => ({
          ...level,
          translations: level.translations ? structuredClone(level.translations) : null,
        })),
      };
    }

    return {
      defaults: false,
      levels: rows.map((row) => ({
        level: row.level,
        name: row.name,
        daysAfterPrevious: row.daysAfterPrevious,
        paymentDeadlineDays: row.paymentDeadlineDays,
        costReimbursement: Number(row.costReimbursement),
        introText: row.introText,
        closingText: row.closingText,
        translations: row.translations ?? null,
      })),
    };
  }

  /**
   * Replaces the tenant's levels (order = level). Level 1 never carries costs (the notice that puts the customer in
   * default is not recoverable); later levels may carry documented material / postage costs up to the cap.
   */
  async replace(input: Array<Omit<DunningLevelDefinition, 'level'>>): Promise<DunningLevelsView> {
    if (!Array.isArray(input) || input.length < 1 || input.length > DUNNING_MAX_LEVELS) {
      throw new BadRequestException(`Between 1 and ${DUNNING_MAX_LEVELS} dunning levels are required`);
    }

    const levels = input.map((entry, index) => {
      const level = index + 1;
      const name = cleanDunningText(entry.name, DUNNING_LEVEL_NAME_MAX_LENGTH)?.replace(/\n/g, ' ');
      const cost = roundMoney(Number(entry.costReimbursement ?? 0));

      if (!name) {
        throw new BadRequestException(`Level ${level}: a name is required`);
      }

      this.assertDays(level, 'daysAfterPrevious', entry.daysAfterPrevious, 1);
      this.assertDays(level, 'paymentDeadlineDays', entry.paymentDeadlineDays, 1);

      if (!Number.isFinite(cost) || cost < 0 || cost > DUNNING_COST_REIMBURSEMENT_MAX) {
        throw new BadRequestException(
          `Level ${level}: the cost reimbursement must be between 0 and ${DUNNING_COST_REIMBURSEMENT_MAX}`,
        );
      }

      if (level === 1 && cost > 0) {
        throw new BadRequestException('Level 1 cannot carry costs: the first notice puts the customer in default');
      }

      return {
        level,
        name,
        daysAfterPrevious: entry.daysAfterPrevious,
        paymentDeadlineDays: entry.paymentDeadlineDays,
        costReimbursement: cost,
        introText: cleanDunningText(entry.introText, DUNNING_TEXT_MAX_LENGTH),
        closingText: cleanDunningText(entry.closingText, DUNNING_TEXT_MAX_LENGTH),
        translations: cleanDunningLevelTranslations(level, entry.translations),
      };
    });

    await this.repository.replaceForTenant(levels);

    return this.published(await this.view(), false);
  }

  /** Back to the built-in levels. */
  async reset(): Promise<DunningLevelsView> {
    await this.repository.deleteForTenant();

    return this.published(await this.view(), true);
  }

  /** One `dunning_level.updated` per replace / reset (levels without names and texts). */
  private published(view: DunningLevelsView, reset: boolean): DunningLevelsView {
    this.notifications?.publishDunningLevelsUpdated({ reset, defaults: view.defaults, levels: view.levels });

    return view;
  }

  private assertDays(level: number, field: string, value: number, min: number): void {
    if (!Number.isInteger(value) || value < min || value > DUNNING_DAYS_MAX) {
      throw new BadRequestException(
        `Level ${level}: ${field} must be a whole number between ${min} and ${DUNNING_DAYS_MAX}`,
      );
    }
  }
}
