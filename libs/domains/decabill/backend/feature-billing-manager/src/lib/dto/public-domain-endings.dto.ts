import type { BillingIntervalType } from '../entities/service-plan.entity';

/** Price in the requested currency; `gross` with the domestic tax of the seller. */
export interface PublicDomainPriceDto {
  net: number;
  gross: number;
}

/** A domain ending customers can order. Prices are final and contain the add-ons every order has; costs, margins and registrars are not part of it. */
export interface PublicDomainEndingDto {
  /** Without the leading dot, for example `com` or `co.uk`. */
  ending: string;
  planId: string;
  currency: string;
  billingIntervalType: BillingIntervalType;
  billingIntervalValue: number;
  /** First period of a new domain; null: cannot be registered. */
  registration: PublicDomainPriceDto | null;
  /** First period of a domain moved from another provider; null: cannot be transferred. */
  transfer: PublicDomainPriceDto | null;
  /** Every further period of a registered domain (of a transferred one when it cannot be registered). */
  renewal: PublicDomainPriceDto;
  /** Charged once per order; null: none. */
  setupFee: PublicDomainPriceDto | null;
}
