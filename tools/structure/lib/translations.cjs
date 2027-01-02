// Libraries bring their own translations. This checks that each console reads them.
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');

const LIBRARY =
  /^libs\/domains\/([^/]+)\/(contributors|areas)\/([^/]+)\/console$/;
const CONSOLE = /^apps\/([^/]+)\/frontend-(billing|agent)-console\//;
const SOURCE = 'messages.xlf';

const readIds = (file) =>
  [...readFileSync(file, 'utf8').matchAll(/<trans-unit id="([^"]+)"/g)].map(
    ([, id]) => id,
  );

const asList = (value) => (Array.isArray(value) ? value : [value]);

/** Consoles with the files they read, per language. */
function listConsoles(workspace, roots) {
  return roots.flatMap((root) => {
    const project = join(root, 'project.json');
    const locales =
      JSON.parse(readFileSync(join(workspace, project), 'utf8')).i18n
        ?.locales ?? {};
    const files = Object.entries(locales).map(([language, value]) => [
      language,
      asList(value),
    ]);
    const domain = files[0]?.[1]
      .map((file) => file.match(CONSOLE)?.[1])
      .find(Boolean);

    return domain
      ? [{ project, domain, files: Object.fromEntries(files) }]
      : [];
  });
}

function checkTranslations(workspace, roots) {
  const consoles = listConsoles(workspace, roots);

  return roots.flatMap((root) => {
    const [, domain, kind, key] = root.match(LIBRARY) ?? [];
    const folder = `${root}/src/i18n`;

    if (!key || !existsSync(join(workspace, folder))) return [];

    const names = readdirSync(join(workspace, folder)).filter((name) =>
      name.endsWith('.xlf'),
    );

    if (!names.includes(SOURCE)) {
      return [
        {
          rule: 'translations',
          file: folder,
          message: `The texts in English (${SOURCE}) are missing.`,
        },
      ];
    }

    const sourceIds = readIds(join(workspace, folder, SOURCE));
    const problems = sourceIds
      .filter((id) => kind === 'contributors' && !id.startsWith(`${key}-`))
      .map((id) => ({
        rule: 'translations',
        file: `${folder}/${SOURCE}`,
        message: `The id ${id} has to start with "${key}-".`,
      }));

    for (const name of names.filter((other) => other !== SOURCE)) {
      const file = `${folder}/${name}`;
      const language = name.split('.')[1];
      const ids = new Set(readIds(join(workspace, file)));
      const missing = sourceIds.filter((id) => !ids.has(id));

      if (missing.length > 0) {
        problems.push({
          rule: 'translations',
          file,
          message: `These texts are missing: ${missing.join(', ')}.`,
        });
      }

      problems.push(
        ...consoles
          .filter(
            (app) =>
              (domain === 'shared' || domain === app.domain) &&
              app.files[language] &&
              !app.files[language].includes(file),
          )
          .map(({ project }) => ({
            rule: 'translations',
            file: project,
            message: `Add ${file} to i18n.locales.${language}.`,
          })),
      );
    }

    return problems;
  });
}

module.exports = { checkTranslations };
