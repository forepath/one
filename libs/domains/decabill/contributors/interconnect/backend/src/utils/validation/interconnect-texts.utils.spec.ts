import { value, fails } from '../../testing/interconnect-validation.testing';

import {
  validateNetworkName,
  validateMemberName,
  validateDescription,
  validateComment,
} from './interconnect-texts.utils';
describe('interconnect-texts.utils', () => {
  describe('names and texts', () => {
    it('validates names, descriptions and comments', () => {
      expect(value(validateNetworkName('  Office   mesh '))).toBe('Office mesh');
      expect(value(validateMemberName('Laptop (Anna)'))).toBe('Laptop (Anna)');
      expect(fails(validateNetworkName(''))).toBe(true);
      expect(fails(validateNetworkName('a'.repeat(65)))).toBe(true);
      expect(fails(validateNetworkName('x"; drop'))).toBe(true);
      expect(fails(validateNetworkName('$(id)'))).toBe(true);
      expect(value(validateDescription(undefined))).toBe('');
      expect(value(validateDescription("Ann's servers!"))).toBe("Ann's servers!");
      expect(fails(validateDescription('<script>'))).toBe(true);
      expect(value(validateComment('allow web'))).toBe('allow web');
      expect(fails(validateComment('a`b'))).toBe(true);
    });
  });
});
