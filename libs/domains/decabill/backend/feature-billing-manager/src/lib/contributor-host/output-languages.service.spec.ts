import type { OutputLanguageApi } from '@decabill/platform-api';

import { OutputLanguagesService } from './output-languages.service';

describe('OutputLanguagesService', () => {
  const service = new OutputLanguagesService({
    defaultLanguage: () => 'en',
    forProfile: (profile) => (profile?.language === 'de' ? 'de' : 'en'),
    ofRecord: (record) => (record?.language === 'de' ? 'de' : 'en'),
  } as OutputLanguageApi);

  it('takes the language of the customer or of the record', () => {
    expect(service.forProfile({ language: 'de' })).toBe('de');
    expect(service.ofRecord({ language: 'de' })).toBe('de');
    expect(service.forProfile(null)).toBe(service.defaultLanguage());
  });

  it('translates texts', () => {
    expect(service.translate('de', 'common.customerFallbackName')).toBe('Kunde');
  });
});
