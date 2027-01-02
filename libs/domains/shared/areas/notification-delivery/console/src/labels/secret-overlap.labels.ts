/** Hours that the previous secret usually stays valid. */
export const DEFAULT_OVERLAP_HOURS = 24;

export const OVERLAP_OPTIONS: readonly { hours: number; label: string; hint: string }[] = [
  {
    hours: 0,
    label: $localize`:@@featureNotifications-rotateOverlapNone:Immediately`,
    hint: $localize`:@@featureNotifications-rotateOverlapNoneHint:The old secret stops working right away, for example after a leak.`,
  },
  {
    hours: 1,
    label: $localize`:@@featureNotifications-rotateOverlapHour:After 1 hour`,
    hint: $localize`:@@featureNotifications-rotateOverlapHourHint:For receivers you can update within minutes.`,
  },
  {
    hours: DEFAULT_OVERLAP_HOURS,
    label: $localize`:@@featureNotifications-rotateOverlapDay:After 24 hours (recommended)`,
    hint: $localize`:@@featureNotifications-rotateOverlapDayHint:Enough time to roll out the new secret to the receiver.`,
  },
  {
    hours: 168,
    label: $localize`:@@featureNotifications-rotateOverlapWeek:After 7 days`,
    hint: $localize`:@@featureNotifications-rotateOverlapWeekHint:For receivers that are updated through a slow release process.`,
  },
];
