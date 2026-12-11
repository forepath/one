import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { type ProjectI18nConfig, readProjectLocales } from './sitemap';

const WORKSPACE_ROOT = resolve(__dirname, '../../..');

interface AngularAppProject {
  i18n?: ProjectI18nConfig;
  targets?: Record<string, { executor?: string; options?: { localize?: unknown; define?: Record<string, string> } }>;
}

function findLocalizedAngularApps(): { path: string; project: AngularAppProject }[] {
  const appsRoot = join(WORKSPACE_ROOT, 'apps');
  const result: { path: string; project: AngularAppProject }[] = [];

  for (const domain of readdirSync(appsRoot)) {
    const domainDir = join(appsRoot, domain);

    if (!statSync(domainDir).isDirectory()) {
      continue;
    }

    for (const app of readdirSync(domainDir)) {
      const projectPath = join(domainDir, app, 'project.json');

      try {
        const project = JSON.parse(readFileSync(projectPath, 'utf8')) as AngularAppProject;
        const build = project.targets?.['build'];

        if (build?.executor === '@angular/build:application' && build.options?.localize) {
          result.push({ path: projectPath.slice(WORKSPACE_ROOT.length + 1), project });
        }
      } catch {
        // Not an app folder with a project.json.
      }
    }
  }

  return result;
}

/**
 * `SUPPORTED_LOCALES` (language switcher, hreflang) reads the `NG_SUPPORTED_LOCALES` define of the build; it must
 * name exactly the locales the build emits (and the servers discover), i.e. the project's `i18n` block.
 */
describe('NG_SUPPORTED_LOCALES build define', () => {
  const apps = findLocalizedAngularApps();

  it('finds the localized web apps', () => {
    expect(apps.length).toBeGreaterThanOrEqual(9);
  });

  it.each(apps.map((app) => [app.path, app.project] as const))('%s defines its i18n locales', (_path, project) => {
    const define = project.targets?.['build']?.options?.define?.['NG_SUPPORTED_LOCALES'];

    expect(define).toBeDefined();
    expect(JSON.parse(define as string)).toEqual(readProjectLocales(project.i18n));
  });
});
