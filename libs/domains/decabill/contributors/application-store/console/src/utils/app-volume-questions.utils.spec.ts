import { QUESTION } from '../testing/application-store.testing';

import { questionedVolumes } from './app-volume-questions.utils';

describe('questionedVolumes', () => {
  it('takes the volumes from a question, and nothing from other errors', () => {
    expect(questionedVolumes(QUESTION)).toEqual(QUESTION.error.volumes);
    expect(questionedVolumes({ error: { ...QUESTION.error, volumes: [] } })).toBeNull();
    expect(questionedVolumes({ error: { code: 'OTHER', volumes: QUESTION.error.volumes } })).toBeNull();
    expect(questionedVolumes(null)).toBeNull();
  });
});
