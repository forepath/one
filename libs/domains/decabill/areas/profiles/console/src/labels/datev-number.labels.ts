const numberText = (value: number | null | undefined, missing: string): string =>
  value === null || value === undefined ? missing : String(value);

export const debtorNumberLabel = (value: number | null | undefined): string =>
  numberText(value, $localize`:@@featureAdminProfiles-datevDebtorNotAssigned:Not assigned yet`);

export const creditorNumberLabel = (value: number | null | undefined): string =>
  numberText(value, $localize`:@@featureAdminSupplierProfiles-datevCreditorNotAssigned:Not assigned yet`);
