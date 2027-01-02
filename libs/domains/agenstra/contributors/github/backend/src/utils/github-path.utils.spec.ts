import { BadRequestException } from '@nestjs/common';

import { tokenConnection } from '../testing/github.testing';

import { apiBaseOf, numericId, repositoryPath, workflowSegment } from './github-path.utils';

describe('github-path.utils', () => {
  it('uses the public API unless the connection has an address', () => {
    expect(apiBaseOf(tokenConnection())).toBe('https://api.github.com');
    expect(apiBaseOf(tokenConnection({ baseUrl: 'https://ghe.example.com/api/v3/' }))).toBe(
      'https://ghe.example.com/api/v3',
    );
  });

  it('only takes owner and repository', () => {
    expect(repositoryPath('o/r.js')).toBe('/repos/o/r.js');

    for (const name of ['', 'o', 'a/b/c', '../x']) expect(() => repositoryPath(name)).toThrow(BadRequestException);
  });

  it('reduces the path of a workflow to its file', () => {
    expect(workflowSegment('.github/workflows/deploy.yml')).toBe('deploy.yml');
    expect(workflowSegment('42')).toBe('42');
  });

  it('only takes numbers as ids', () => {
    expect(numericId(' 7 ')).toBe('7');
    expect(() => numericId('../1', 'Job id')).toThrow('Job id is invalid');
  });
});
