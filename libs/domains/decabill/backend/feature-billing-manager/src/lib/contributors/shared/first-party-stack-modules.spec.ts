import { createAgenstraControllerStackModule } from '../agenstra-controller/agenstra-controller.stack';
import {
  createAgenstraManagerStackModule,
  prepareAgenstraManagerOrderConfig,
} from '../agenstra-manager/agenstra-manager.stack';
import { createDecabillBillingStackModule } from '../decabill-billing/decabill-billing.stack';

describe('first-party integrated stack modules', () => {
  const stacks = [
    createAgenstraControllerStackModule(),
    createAgenstraManagerStackModule(),
    createDecabillBillingStackModule(),
  ];

  it('declares label, description, product fields, compatibility and provisioning hooks', () => {
    for (const stack of stacks) {
      expect(stack.displayName).toBeTruthy();
      expect(stack.description).toBeTruthy();
      expect(stack.productConfigFields?.length).toBeGreaterThan(0);
      expect(stack.compatibleOsImages?.length).toBeGreaterThan(0);
      expect(typeof stack.buildUserData).toBe('function');
      expect(typeof stack.buildUpdateCommand).toBe('function');
      expect(typeof stack.assertOrderConfig).toBe('function');
    }

    expect(stacks.map((stack) => stack.key)).toEqual(['agenstra-controller', 'agenstra-manager', 'decabill-billing']);
  });

  it('keeps the legacy ids: controller is the legacy default, manager the old manager id', () => {
    expect(stacks[0].legacyKeys).toEqual(['controller']);
    expect(stacks[0].legacyDefault).toBe(true);
    expect(stacks[1].legacyKeys).toEqual(['manager']);
    expect(stacks.filter((stack) => stack.legacyDefault)).toHaveLength(1);
  });

  it('offers the console link for console stacks only', () => {
    expect(stacks.map((stack) => stack.capabilities?.consoleLink === true)).toEqual([true, false, true]);
  });

  it('scopes manager-only and console-only product fields', () => {
    expect(stacks[1].productConfigFields).toContain('git');
    expect(stacks[1].productConfigFields).not.toContain('saml');
    expect(stacks[0].productConfigFields).toContain('saml');
    expect(stacks[2].productConfigFields).not.toContain('git');
  });

  it('maps the manager users method to api-key and keeps others', () => {
    const users: Record<string, unknown> = { authenticationMethod: 'users' };
    const oidc: Record<string, unknown> = { authenticationMethod: 'oidc' };

    prepareAgenstraManagerOrderConfig(users);
    prepareAgenstraManagerOrderConfig(oidc);

    expect(users['authenticationMethod']).toBe('api-key');
    expect(oidc['authenticationMethod']).toBe('oidc');
  });
});
