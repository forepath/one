import { BadRequestException } from '@nestjs/common';

import {
  buildDeploymentBasicAuthHeader,
  encodeDeploymentPathSegment,
  normalizeDeploymentBaseUrl,
} from './deployment-url.utils';

describe('deployment-url.utils', () => {
  describe('normalizeDeploymentBaseUrl', () => {
    it('strips trailing slashes and keeps the path', () => {
      expect(normalizeDeploymentBaseUrl(' https://ghe.example.com/api/v3/ ')).toBe('https://ghe.example.com/api/v3');
      expect(normalizeDeploymentBaseUrl('http://jenkins:8080')).toBe('http://jenkins:8080');
    });

    it.each([
      ['', 'empty'],
      ['ftp://host', 'protocol'],
      ['not a url', 'relative'],
      ['https://user:pw@host', 'credentials'],
      ['https://host/?a=1', 'query'],
      ['https://host/#x', 'fragment'],
    ])('rejects %s (%s)', (raw) => {
      expect(() => normalizeDeploymentBaseUrl(raw)).toThrow(BadRequestException);
    });
  });

  it('encodes path segments and rejects traversal', () => {
    expect(encodeDeploymentPathSegment('a/b c')).toBe('a%2Fb%20c');
    expect(() => encodeDeploymentPathSegment('..')).toThrow(BadRequestException);
    expect(() => encodeDeploymentPathSegment('')).toThrow(BadRequestException);
    expect(() => encodeDeploymentPathSegment('a\nb')).toThrow(BadRequestException);
  });

  it('builds the header for user and password', () => {
    expect(buildDeploymentBasicAuthHeader('user', 'päss')).toBe(
      `Basic ${Buffer.from('user:päss', 'utf8').toString('base64')}`,
    );
  });
});
