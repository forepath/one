import { FPC_CHART_RESPONSIVE, fpcChartCategoryAxis } from '@forepath/shared/frontend/ui-components';

import { billingChartTimeAxis } from './billing-chart.utils';
import { BILLING_CHART_RESPONSIVE } from './constants/billing-chart.constants';

describe('billing charts', () => {
  it('use the shared axis with at most six labels', () => {
    const months = ['Jan', 'Feb', 'Mar'];

    expect(JSON.stringify(billingChartTimeAxis(months))).toBe(
      JSON.stringify(fpcChartCategoryAxis(months, { maxTicks: 6 })),
    );
    expect(BILLING_CHART_RESPONSIVE).toBe(FPC_CHART_RESPONSIVE);
  });
});
