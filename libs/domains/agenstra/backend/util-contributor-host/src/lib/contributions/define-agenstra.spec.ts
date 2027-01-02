import { defineAgenstraArea, defineAgenstraContributor } from './define-agenstra';

describe('defineAgenstraArea', () => {
  it('describes an area, which needs no family, no version and no name of its own', () => {
    expect(defineAgenstraArea({ key: 'acme' })).toMatchObject({
      registration: 1,
      kind: 'area',
      key: 'acme',
      family: null,
      apiVersion: null,
    });
  });
});

describe('defineAgenstraContributor', () => {
  it('describes a contributor with the version of the host API that it was written for', () => {
    expect(defineAgenstraContributor({ key: 'acme', displayName: 'Acme', apiVersion: 1 })).toMatchObject({
      registration: 1,
      kind: 'contributor',
      key: 'acme',
      displayName: 'Acme',
      apiVersion: 1,
    });
  });
});
