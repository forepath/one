/** `/ month`, `/ 3 months`, ... after a price. */
export function billingIntervalSuffix(type: string, value: number): string {
  if (value === 1) {
    switch (type) {
      case 'hour':
        return $localize`:@@featureSpirde-interval-hour:/ hour`;
      case 'day':
        return $localize`:@@featureSpirde-interval-day:/ day`;
      case 'year':
        return $localize`:@@featureSpirde-interval-year:/ year`;
      case 'once':
        return '';
      default:
        return $localize`:@@featureSpirde-interval-month:/ month`;
    }
  }

  switch (type) {
    case 'hour':
      return $localize`:@@featureSpirde-interval-hours:/ ${value}:INTERVAL: hours`;
    case 'day':
      return $localize`:@@featureSpirde-interval-days:/ ${value}:INTERVAL: days`;
    case 'year':
      return $localize`:@@featureSpirde-interval-years:/ ${value}:INTERVAL: years`;
    case 'once':
      return '';
    default:
      return $localize`:@@featureSpirde-interval-months:/ ${value}:INTERVAL: months`;
  }
}
