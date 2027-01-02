import { checkManagerRegistrations } from '@forepath/agenstra/backend/feature-agent-manager';

import { AREAS } from './areas';
import { CONTRIBUTORS } from './contributors';
import { createRegistrations } from './registrations';
import { typeormConfig } from './typeorm.config';

describe('AREAS', () => {
  it('fit together with the contributors', () => {
    expect(checkManagerRegistrations([...AREAS, ...CONTRIBUTORS]).leftOut).toEqual([]);
    expect(AREAS.map(({ key, kind }) => `${kind} ${key}`)).toEqual(['area agents', 'area containers']);
  });

  it('run in the application and bring their tables along', () => {
    expect(createRegistrations().registrations).toEqual(expect.arrayContaining([...AREAS, ...CONTRIBUTORS]));
    expect(typeormConfig.entities).toEqual(expect.arrayContaining(AREAS.flatMap(({ entities = [] }) => entities)));
  });

  it('have no settings for a page, because the agent manager has none', () => {
    expect(AREAS.flatMap(({ settings = [] }) => ('definitions' in settings ? settings.definitions : settings))).toEqual(
      [],
    );
  });
});
