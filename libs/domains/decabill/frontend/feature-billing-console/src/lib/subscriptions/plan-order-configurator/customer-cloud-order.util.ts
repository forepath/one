import type {
  CustomerCloudAccountChoice,
  CustomerCloudAccountMode,
  ServicePlanResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';

/** Customer cloud account mode of a plan (missing = prohibited). */
export function planCustomerCloudMode(
  plan: Pick<ServicePlanResponse, 'customerCloudAccountMode'> | null | undefined,
): CustomerCloudAccountMode {
  const mode = plan?.customerCloudAccountMode;

  return mode === 'optional' || mode === 'required' ? mode : 'prohibited';
}

/** Whether customers may (or must) run the plan's service in their own cloud account. */
export function planAllowsCustomerCloud(
  plan: Pick<ServicePlanResponse, 'customerCloudAccountMode' | 'serviceTypeId'> | null | undefined,
): boolean {
  return !!plan?.serviceTypeId && planCustomerCloudMode(plan) !== 'prohibited';
}

export function planRequiresCustomerCloud(
  plan: Pick<ServicePlanResponse, 'customerCloudAccountMode' | 'serviceTypeId'> | null | undefined,
): boolean {
  return !!plan?.serviceTypeId && planCustomerCloudMode(plan) === 'required';
}

/** Accounts of the providers the plan offers (no provider list: every account; the server checks again). */
export function filterCloudAccountChoices(
  choices: readonly CustomerCloudAccountChoice[],
  providerIds: readonly string[],
): CustomerCloudAccountChoice[] {
  return providerIds.length ? choices.filter((choice) => providerIds.includes(choice.providerId)) : [...choices];
}

/**
 * The account an order form keeps after the choices (re)loaded: the current one when still offered, else the
 * prefilled one (edited cart line), else the first account for plans that require one, else none (platform).
 */
export function resolveCloudAccountSelection(
  current: string,
  choices: readonly CustomerCloudAccountChoice[],
  options: { required: boolean; prefill?: string | null },
): string {
  const ids = choices.map((choice) => choice.id);

  if (current.trim() && ids.includes(current.trim())) {
    return current.trim();
  }

  if (options.prefill && ids.includes(options.prefill)) {
    return options.prefill;
  }

  return options.required ? (ids[0] ?? '') : '';
}

/** Whether the plan's customer cloud price differs from its standard price (worth showing on catalog cards). */
export function customerCloudPriceDiffers(
  plan: Pick<
    ServicePlanResponse,
    'customerCloudAccountMode' | 'serviceTypeId' | 'customerCloudCustomerPrice' | 'customerPrice'
  >,
): boolean {
  const cloud = plan.customerCloudCustomerPrice;

  return (
    planAllowsCustomerCloud(plan) &&
    cloud !== null &&
    cloud !== undefined &&
    Math.abs(cloud - Number(plan.customerPrice ?? 0)) > 0.000001
  );
}

/** Customer cloud plan line of an offer (for the acceptance choice). */
export interface CustomerCloudOfferLine {
  id: string;
  customerCloud?: boolean;
  recommendedCloudAccountId?: string | null;
}

/** Initial account per customer cloud line: the recommendation when the customer can still choose it. */
export function initialCloudAccountSelections(
  lines: readonly CustomerCloudOfferLine[],
  choicesByLine: Readonly<Record<string, readonly CustomerCloudAccountChoice[]>>,
): Record<string, string> {
  const out: Record<string, string> = {};

  for (const line of lines) {
    if (!line.customerCloud) {
      continue;
    }

    const choices = choicesByLine[line.id] ?? [];
    const recommended = line.recommendedCloudAccountId ?? '';

    out[line.id] = choices.some((choice) => choice.id === recommended) ? recommended : (choices[0]?.id ?? '');
  }

  return out;
}

/** Acceptance payload: chosen account per customer cloud line (lines without a choice are left out). */
export function buildCloudAccountSelections(
  lines: readonly CustomerCloudOfferLine[],
  selected: Readonly<Record<string, string>>,
): Record<string, string> | undefined {
  const out: Record<string, string> = {};

  for (const line of lines) {
    const id = selected[line.id]?.trim();

    if (line.customerCloud && id) {
      out[line.id] = id;
    }
  }

  return Object.keys(out).length ? out : undefined;
}

/** Whether every customer cloud line has an account (acceptance can be sent). */
export function cloudAccountSelectionsComplete(
  lines: readonly CustomerCloudOfferLine[],
  selected: Readonly<Record<string, string>>,
): boolean {
  return lines.every((line) => !line.customerCloud || !!selected[line.id]?.trim());
}

/**
 * Admin service detail: whether the manual Suspend action is offered. Services in a customer cloud account cannot be
 * suspended manually (`manualSuspensionAllowed === false`); automations such as dunning still apply.
 */
export function canSuspendManually(detail: {
  suspended?: boolean;
  provisioningStatus?: string;
  suspension?: { manualSuspensionAllowed?: boolean } | null;
}): boolean {
  return (
    !detail.suspended && detail.provisioningStatus === 'active' && detail.suspension?.manualSuspensionAllowed !== false
  );
}
