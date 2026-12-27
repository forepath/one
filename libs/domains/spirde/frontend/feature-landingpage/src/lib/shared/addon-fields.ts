import type { PublicPlanBuilderAddonField } from '@forepath/decabill/frontend/data-access-portal';

/** Texts of the order fields of integrated add-ons in the page language; the API has them in English only. */
const FIELD_TEXTS: Record<string, { label: string; options: Record<string, string> }> = {
  UPDATES_DEFAULT_AUTOMATIC: {
    label: $localize`:@@featureSpirde-field-updates:Automatic updates`,
    options: {
      security: $localize`:@@featureSpirde-field-updates-security:Security updates`,
      all: $localize`:@@featureSpirde-field-updates-all:All updates`,
      off: $localize`:@@featureSpirde-field-updates-off:Off`,
    },
  },
};

export function localizeAddonField(field: PublicPlanBuilderAddonField): PublicPlanBuilderAddonField {
  const texts = FIELD_TEXTS[field.key];

  return texts
    ? {
        ...field,
        label: texts.label,
        options: field.options.map(({ value, label }) => ({ value, label: texts.options[value] ?? label })),
      }
    : field;
}
