import { TestBed } from '@angular/core/testing';

import { ProfileTrustPanelComponent } from './profile-trust-panel.component';

jest.mock('../../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  DEFAULT_BILLING_COUNTRY_CODE: 'DE',
  getCountryDisplayName: (code: string) => code,
  withOptionalCountry: jest.requireActual('../../billing-country-default').withOptionalCountry,
}));

describe('ProfileTrustPanelComponent', () => {
  const create = () => TestBed.createComponent(ProfileTrustPanelComponent).componentInstance;

  it('keeps the points on stacked cards (narrow panels show priority-1 fields only)', () => {
    const points = create().columns.find((column) => column.id === 'points');

    expect(points?.priority).toBe(1);
  });

  it('signs the points and shows the strongest factors first in compact mode', () => {
    const fixture = TestBed.createComponent(ProfileTrustPanelComponent);
    const panel = fixture.componentInstance;

    fixture.componentRef.setInput('compact', true);
    fixture.componentRef.setInput('detail', {
      profileId: 'p',
      userId: null,
      score: 85,
      level: 'yellow',
      baseScore: 100,
      computedAt: '2026-12-20T00:00:00Z',
      sources: [],
      factors: [
        { id: 'base_score', label: 'Base', description: '', points: 100, source: 'system' },
        { id: 'a', label: 'A', description: '', points: 5, source: 'x' },
        { id: 'b', label: 'B', description: '', points: -20, source: 'x' },
      ],
    });

    expect(panel.factors().map((factor) => factor.id)).toEqual(['b', 'a']);
    expect(panel.formatPoints(10)).toBe('+10');
    expect(panel.formatPoints(-15)).toBe('-15');
  });
});
