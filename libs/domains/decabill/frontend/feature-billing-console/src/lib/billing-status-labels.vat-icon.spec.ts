import { getVatIdValidationStatusIconClass } from './billing-status-labels';

// The country list registers i18n-iso-countries locales (JSON import), not needed here.
jest.mock('./billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

describe('getVatIdValidationStatusIconClass', () => {
  it.each([
    ['valid', 'bi-check-circle-fill', 'text-success'],
    ['invalid', 'bi-x-circle-fill', 'text-danger'],
    ['pending', 'bi-hourglass-split', 'text-info'],
    ['unavailable', 'bi-exclamation-triangle-fill', 'text-warning'],
    ['none', 'bi-dash-circle', 'text-body-secondary'],
    [null, 'bi-dash-circle', 'text-body-secondary'],
  ])('maps %s to an icon and a status color', (status, icon, color) => {
    const classes = getVatIdValidationStatusIconClass(status).split(' ');

    expect(classes).toEqual(expect.arrayContaining(['bi', icon, color]));
  });
});
