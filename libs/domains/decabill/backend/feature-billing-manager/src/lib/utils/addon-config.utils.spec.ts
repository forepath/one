import { BadRequestException } from '@nestjs/common';

import {
  assertAddonConfigsMatchSelection,
  assertAddonConfigsValid,
  getAddonOrderFields,
  interpolateAddonScriptTemplate,
  mergeAddonDefaultValues,
  resolveAddonConfigValues,
  sanitizeAddonConfigFields,
} from './addon-config.utils';

describe('addon-config.utils', () => {
  describe('sanitizeAddonConfigFields', () => {
    it('normalizes env fields and defaults', () => {
      const result = sanitizeAddonConfigFields(
        [
          { key: ' API_KEY ', label: ' API Key ', showInOrderForm: true },
          {
            key: 'SECRET',
            label: 'Secret',
            showInOrderForm: false,
            useRandomDefault: true,
            randomDefaultLength: 24,
          },
        ],
        { API_KEY: ' admin-secret ', SECRET: 'ignored-when-random' },
      );

      expect(result.configSchema.environmentVariables).toEqual([
        {
          key: 'API_KEY',
          label: 'API Key',
          showInOrderForm: true,
          hasDefault: true,
        },
        {
          key: 'SECRET',
          label: 'Secret',
          showInOrderForm: false,
          hasDefault: true,
          useRandomDefault: true,
          randomDefaultLength: 24,
          randomDefaultSpecialChars: false,
        },
      ]);
      expect(result.configDefaultValues).toEqual({ API_KEY: 'admin-secret' });
    });

    it('rejects unknown default keys and invalid keys', () => {
      expect(() =>
        sanitizeAddonConfigFields([{ key: 'API_KEY', label: 'Key', showInOrderForm: true }], {
          OTHER: 'x',
        }),
      ).toThrow(BadRequestException);

      expect(() => sanitizeAddonConfigFields([{ key: 'bad-key', label: 'Bad', showInOrderForm: false }], {})).toThrow(
        BadRequestException,
      );
    });
  });

  describe('resolveAddonConfigValues', () => {
    const fields = [
      { key: 'API_KEY', label: 'Key', showInOrderForm: true, hasDefault: true },
      { key: 'REGION', label: 'Region', showInOrderForm: true, hasDefault: false },
      {
        key: 'TOKEN',
        label: 'Token',
        showInOrderForm: false,
        hasDefault: true,
        useRandomDefault: true,
        randomDefaultLength: 21,
      },
    ];

    it('merges defaults, customer overrides, and random', () => {
      const resolved = resolveAddonConfigValues(fields, { API_KEY: 'admin' }, { REGION: 'eu', API_KEY: 'customer' });

      expect(resolved.API_KEY).toBe('customer');
      expect(resolved.REGION).toBe('eu');
      expect(resolved.TOKEN.length).toBeGreaterThanOrEqual(21);
    });

    it('fails on missing required and unknown keys', () => {
      expect(() => resolveAddonConfigValues(fields, { API_KEY: 'admin' }, {})).toThrow(BadRequestException);
      expect(() => resolveAddonConfigValues(fields, { API_KEY: 'admin' }, { REGION: 'eu', UNKNOWN: 'x' })).toThrow(
        BadRequestException,
      );
    });

    it.each(['__proto__', 'constructor', 'prototype'])('refuses the prototype-related key %s', (key) => {
      // A JSON body can carry "__proto__" as an own key (JSON.parse defines it instead of setting the prototype).
      const config = JSON.parse(`{"REGION":"eu","${key}":"polluted"}`) as Record<string, unknown>;

      expect(() => resolveAddonConfigValues(fields, { API_KEY: 'admin' }, config)).toThrow(BadRequestException);
      expect(Object.getPrototypeOf({})).toBe(Object.prototype);
    });

    it('refuses values for fields customers do not see and values outside the fixed choices', () => {
      const mode = {
        key: 'MODE',
        label: 'Mode',
        showInOrderForm: true,
        hasDefault: true,
        options: [{ value: 'on', label: 'On' }],
      };
      const hidden = { key: 'LIMIT', label: 'Limit', showInOrderForm: false, hasDefault: true };
      const resolve = (config: Record<string, string>) =>
        resolveAddonConfigValues([mode, hidden], { MODE: 'off', LIMIT: '5' }, config);

      expect(resolve({ MODE: 'on' })).toEqual({ MODE: 'on', LIMIT: '5' });
      expect(() => resolve({ LIMIT: '500' })).toThrow('Unknown addon config key: LIMIT');
      expect(() => resolve({ MODE: 'max' })).toThrow('Invalid value for addon config MODE: use on');
    });
  });

  describe('getAddonOrderFields', () => {
    it('names the preselected choice only when it is one of the fixed choices', () => {
      const field = {
        key: 'MODE',
        label: 'Mode',
        showInOrderForm: true,
        hasDefault: true,
        options: [{ value: 'on', label: 'On' }],
      };

      expect(getAddonOrderFields([field], { MODE: 'on' })[0].defaultValue).toBe('on');
      expect(getAddonOrderFields([field], { MODE: 'secret' })[0]).not.toHaveProperty('defaultValue');
      expect(getAddonOrderFields([{ ...field, options: undefined }], { MODE: 'on' })[0]).not.toHaveProperty('options');
    });

    it('returns only showInOrderForm fields without values', () => {
      expect(
        getAddonOrderFields([
          { key: 'A', label: 'A', showInOrderForm: true, hasDefault: true },
          { key: 'B', label: 'B', showInOrderForm: false, hasDefault: false },
        ]),
      ).toEqual([{ key: 'A', label: 'A', description: null, required: false, hasDefault: true }]);
    });
  });

  describe('mergeAddonDefaultValues', () => {
    it('merges and clears empty values', () => {
      expect(
        mergeAddonDefaultValues({ KEEP: '1', CLEAR: '2' }, { CLEAR: '', ADD: '3' }, new Set(['KEEP', 'CLEAR', 'ADD'])),
      ).toEqual({ KEEP: '1', ADD: '3' });
    });
  });

  describe('interpolateAddonScriptTemplate', () => {
    it('substitutes env placeholders', () => {
      const rendered = interpolateAddonScriptTemplate('export KEY={{env.API_KEY}}', { API_KEY: 'secret' }, ['API_KEY']);

      expect(rendered).toContain('secret');
    });
  });

  describe('assertAddonConfigsMatchSelection', () => {
    it('rejects configs for unselected addons', () => {
      expect(() => assertAddonConfigsMatchSelection(['a'], { b: { KEY: '1' } })).toThrow(BadRequestException);
    });
  });

  describe('assertAddonConfigsValid', () => {
    const addon = {
      id: 'a',
      configSchema: {
        environmentVariables: [
          { key: 'MODE', label: 'Mode', showInOrderForm: true, options: [{ value: 'all', label: 'All' }] },
          { key: 'INTERNAL', label: 'Internal', showInOrderForm: false },
        ],
      },
      configDefaultValues: { INTERNAL: 'x' },
    };

    it('refuses hidden, unknown and invalid settings', () => {
      expect(() => assertAddonConfigsValid([addon], { a: { INTERNAL: 'y' } })).toThrow('Unknown addon config key');
      expect(() => assertAddonConfigsValid([addon], { a: { OTHER: 'y' } })).toThrow('Unknown addon config key');
      expect(() => assertAddonConfigsValid([addon], { a: { MODE: 'evil' } })).toThrow('Invalid value');
    });

    it('requires all settings only when the order is placed', () => {
      expect(() => assertAddonConfigsValid([addon], undefined)).not.toThrow();
      expect(() => assertAddonConfigsValid([addon], undefined, { complete: true })).toThrow('Missing required');
      expect(() => assertAddonConfigsValid([addon], { a: { MODE: 'all' } }, { complete: true })).not.toThrow();
    });

    it('ignores settings of add-ons without fields', () => {
      expect(() => assertAddonConfigsValid([{ id: 'b' }], { b: { KEY: '1' } }, { complete: true })).not.toThrow();
    });
  });
});
