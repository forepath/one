import { Injectable } from '@nestjs/common';

import { VatIdValidationStatus } from '../constants/vat-id-validation.constants';
import { SupplierContractsRepository } from '../repositories/supplier-contracts.repository';
import { SupplierInvoicesRepository } from '../repositories/supplier-invoices.repository';
import { SupplierProfilesRepository } from '../repositories/supplier-profiles.repository';
import { SupplierProfilesService } from '../services/supplier-profiles.service';

import type { TrustScoreProvider } from './trust-score-provider.interface';
import { SUPPLIER_TRUST_SCORE_FACTOR_CONFIG as CONFIG } from './trust-score.constants';
import type { CustomerTrustScoreFactor, TrustScoreSubject } from './trust-score.types';

const plural = (count: number, singular: string, pluralForm = `${singular}s`): string =>
  `${count} ${count === 1 ? singular : pluralForm}`;

/**
 * Supplier trust from the data we hold and how the supplier's invoices behave (Decabill data only).
 * Suppliers have no account, so the provider evaluates by profile id.
 */
@Injectable()
export class InternalSupplierTrustScoreProvider implements TrustScoreProvider {
  readonly id = 'internal_supplier';
  readonly kinds = ['supplier'] as const;

  constructor(
    private readonly supplierProfilesRepository: SupplierProfilesRepository,
    private readonly supplierContractsRepository: SupplierContractsRepository,
    private readonly supplierInvoicesRepository: SupplierInvoicesRepository,
    private readonly supplierProfilesService: SupplierProfilesService,
  ) {}

  async evaluate(subjectKey: string, subject?: TrustScoreSubject): Promise<CustomerTrustScoreFactor[]> {
    const profile = await this.supplierProfilesRepository.findByIdOrThrow(subject?.profileId ?? subjectKey);
    const [contractCount, stats] = await Promise.all([
      this.supplierContractsRepository.countBySupplierId(profile.id),
      this.supplierInvoicesRepository.trustStatsBySupplierId(profile.id, {
        vatId: profile.vatId,
        country: profile.country,
      }),
    ]);
    const factors: CustomerTrustScoreFactor[] = [];
    const push = (factor: Omit<CustomerTrustScoreFactor, 'source'>): void => {
      factors.push({ ...factor, source: this.id });
    };

    if (this.supplierProfilesService.isProfileComplete(profile)) {
      push({
        id: CONFIG.profileComplete.id,
        label: 'Complete supplier profile',
        description: 'The supplier profile contains the data required for booking and paying its invoices.',
        points: CONFIG.profileComplete.points,
      });
    }

    if (profile.vatIdValidationStatus === VatIdValidationStatus.VALID) {
      push({
        id: CONFIG.vatIdValidated.id,
        label: 'VAT ID validated',
        description: 'The supplier VAT ID passed validation.',
        points: CONFIG.vatIdValidated.points,
      });
    } else if (profile.vatIdValidationStatus === VatIdValidationStatus.INVALID) {
      push({
        id: CONFIG.vatIdInvalid.id,
        label: 'VAT ID invalid',
        description: 'The supplier VAT ID failed validation.',
        points: CONFIG.vatIdInvalid.points,
      });
    }

    if (contractCount > 0) {
      push({
        id: CONFIG.contractOnFile.id,
        label: 'Contract on file',
        description: `${plural(contractCount, 'supplier contract')} recorded.`,
        points: CONFIG.contractOnFile.points,
        metadata: { count: contractCount },
      });
    }

    if (stats.bookedMonths >= CONFIG.tenure.minMonths) {
      push({
        id: CONFIG.tenure.id,
        label: 'Established supplier',
        description: `Supplier invoices were booked in ${plural(stats.bookedMonths, 'month')}.`,
        points: CONFIG.tenure.points,
        metadata: { months: stats.bookedMonths },
      });
    }

    const documentedApplied = Math.min(stats.documented, CONFIG.documentedInvoices.cap);

    if (documentedApplied > 0) {
      push({
        id: CONFIG.documentedInvoices.id,
        label: 'Documented invoices',
        description: `${plural(stats.documented, 'booked invoice')} with the supplier's original document attached.`,
        points: documentedApplied * CONFIG.documentedInvoices.points,
        metadata: { count: stats.documented, appliedCount: documentedApplied },
      });
    }

    const mismatchApplied = Math.min(stats.identityMismatches, CONFIG.identityMismatch.cap);

    if (mismatchApplied > 0) {
      push({
        id: CONFIG.identityMismatch.id,
        label: 'Identity mismatch on invoices',
        description: `${plural(stats.identityMismatches, 'booked invoice')} carry a VAT ID or country that differs from the supplier profile.`,
        points: mismatchApplied * CONFIG.identityMismatch.points,
        metadata: { count: stats.identityMismatches, appliedCount: mismatchApplied },
      });
    }

    const voidedApplied = Math.min(stats.voided, CONFIG.voidedInvoices.cap);

    if (voidedApplied > 0) {
      push({
        id: CONFIG.voidedInvoices.id,
        label: 'Voided invoices',
        description: `${plural(stats.voided, 'supplier invoice')} had to be voided.`,
        points: voidedApplied * CONFIG.voidedInvoices.points,
        metadata: { count: stats.voided, appliedCount: voidedApplied },
      });
    }

    const undocumentedApplied = Math.min(stats.undocumented, CONFIG.undocumentedInvoices.cap);

    if (undocumentedApplied > 0) {
      push({
        id: CONFIG.undocumentedInvoices.id,
        label: 'Invoices without document',
        description: `${plural(stats.undocumented, 'booked invoice')} have no original document attached.`,
        points: undocumentedApplied * CONFIG.undocumentedInvoices.points,
        metadata: { count: stats.undocumented, appliedCount: undocumentedApplied },
      });
    }

    return factors;
  }
}
