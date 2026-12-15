import {
  DEFAULT_COMPOSE_TEMPLATE,
  DEFAULT_USER_DATA_TEMPLATE,
  interpolateScriptTemplate,
  type ScriptTemplateContext,
} from './template-interpolation.utils';

describe('template-interpolation.utils', () => {
  const baseContext: ScriptTemplateContext = {
    hostname: 'app1',
    fqdn: 'app1.example.com',
    workDir: '/opt/custom-app',
    sshPublicKey: 'ssh-rsa AAA',
    dockerImage: 'nginx:alpine',
    containerPort: 8080,
    hostPort: 80,
    environment: {
      API_KEY: 'secret',
    },
  };

  describe('interpolateScriptTemplate', () => {
    it('replaces built-in placeholders', () => {
      const rendered = interpolateScriptTemplate(
        'host={{HOSTNAME}} image={{DOCKER_IMAGE}} port={{HOST_PORT}}',
        baseContext,
        ['API_KEY'],
      );

      expect(rendered).toBe('host=app1 image=nginx:alpine port=80');
    });

    it('replaces environment placeholders for yaml output', () => {
      const rendered = interpolateScriptTemplate('API_KEY: {{env.API_KEY}}', baseContext, ['API_KEY'], 'yaml');

      expect(rendered).toBe('API_KEY: secret');
    });

    it('shell-escapes environment placeholders for user-data templates', () => {
      const rendered = interpolateScriptTemplate(
        'export API_KEY={{env.API_KEY}}',
        { ...baseContext, environment: { API_KEY: "o'hara" } },
        ['API_KEY'],
        'shell',
      );

      expect(rendered).toBe("export API_KEY='o'\"'\"'hara'");
    });

    it('shell-escapes built-in placeholders for user-data templates', () => {
      const rendered = interpolateScriptTemplate('mkdir -p {{WORK_DIR}}', baseContext, [], 'shell');

      expect(rendered).toBe("mkdir -p '/opt/custom-app'");
    });

    it('rejects unknown built-in placeholders', () => {
      expect(() => interpolateScriptTemplate('{{UNKNOWN}}', baseContext, [])).toThrow('Unknown template placeholder');
    });

    it('rejects unknown environment placeholders', () => {
      expect(() => interpolateScriptTemplate('{{env.MISSING}}', baseContext, ['API_KEY'])).toThrow(
        'Unknown environment placeholder',
      );
    });

    it('rejects unresolved placeholders after interpolation', () => {
      expect(() => interpolateScriptTemplate('value={{ ENV }}', baseContext, [])).toThrow('unresolved placeholders');
    });
  });

  it('exports a default compose template with docker placeholders', () => {
    expect(DEFAULT_COMPOSE_TEMPLATE).toContain('{{DOCKER_IMAGE}}');
    expect(DEFAULT_COMPOSE_TEMPLATE).toContain('environment: {}');
  });

  it('exports a default user-data template that interpolates without env keys', () => {
    const context: ScriptTemplateContext = {
      hostname: 'app1',
      fqdn: 'app1.example.com',
      workDir: '/opt/custom-app',
      sshPublicKey: 'ssh-rsa AAA',
      dockerImage: 'nginx:alpine',
      containerPort: 8080,
      hostPort: 80,
      environment: {},
    };
    const rendered = interpolateScriptTemplate(DEFAULT_USER_DATA_TEMPLATE, context, [], 'shell');

    expect(rendered).toContain('#!/bin/bash');
    expect(rendered).toContain('Provisioning app1 (app1.example.com)');
    expect(rendered).toContain("mkdir -p '/opt/custom-app'");
    expect(rendered).toContain('image: nginx:alpine');
    expect(rendered).not.toContain('{{HOSTNAME}}');
  });
});
