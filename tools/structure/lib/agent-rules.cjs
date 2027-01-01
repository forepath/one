// Checks .agenstra: the parts about folders come from the layout, and everything that is named there exists.
const {
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} = require('node:fs');
const { join } = require('node:path');

const { layout } = require('./layout.cjs');

const KINDS = {
  rules: '.mdc',
  skills: '.skill.mdc',
  commands: '.command.mdc',
  agents: '.agent.mdc',
  subagents: '.subagent.mdc',
};
const BLOCK = /<!-- layout:([a-z]+) -->\n[\s\S]*?<!-- \/layout -->/g;
/** Everything that is always loaded takes room from every task. */
const ALWAYS_LOADED_LINES = 260;
/** Places in which a file name without placeholder has to exist. */
const PATH =
  /`((?:apps|libs|tools|docs|graph|\.agenstra)\/[A-Za-z0-9_./-]+|[a-z][a-z.-]+\.(?:json|mjs))`/g;
/** Files that exist in many places and are meant in general. */
const GENERAL_FILES = new Set(['package.json', 'project.json']);

function folderTable(partNames) {
  const rows = partNames.flatMap((partName) => {
    const part = layout.parts[partName];

    return part.folders.map((folder) => {
      const { contains, endings, pattern, example } = layout.folders[folder];

      return `| ${partName} | \`${folder}/\` | ${contains} | ${pattern ? `\`${example}\`` : endings.map((ending) => `\`${ending}\``).join(', ')} |`;
    });
  });

  return [
    '| Part | Folder | Contains | Endings |',
    '| ---- | ------ | -------- | ------- |',
    ...rows,
    '',
    `Limits: ${layout.limits.fileLines} lines per file, ${layout.limits.componentLines.error} per component, ${layout.limits.templateLines.error} per template, ${layout.limits.folderFiles} files per folder. Changes to this table belong into \`tools/structure/layout.json\`.`,
  ].join('\n');
}

const GENERATED = { folders: () => folderTable(Object.keys(layout.parts)) };

/** Returns the text with its generated parts as the layout describes them today. */
function withGeneratedParts(text) {
  return text.replace(BLOCK, (block, name) =>
    GENERATED[name]
      ? `<!-- layout:${name} -->\n${GENERATED[name]()}\n<!-- /layout -->`
      : block,
  );
}

function listNames(directory) {
  return Object.fromEntries(
    Object.entries(KINDS).map(([kind, ending]) => {
      const folder = join(directory, kind);
      const files = existsSync(folder) ? readdirSync(folder) : [];

      return [
        kind,
        new Set(
          files
            .filter((file) => file.endsWith(ending))
            .map((file) => file.slice(0, -ending.length)),
        ),
      ];
    }),
  );
}

/** Names that the text mentions but that do not exist. */
function findUnknownNames(text, { workspace, names, generators, targets }) {
  const unknown = [];
  const add = (kind, name) => unknown.push(`${kind} "${name}"`);

  for (const [, path] of text.matchAll(PATH)) {
    if (!GENERAL_FILES.has(path) && !existsSync(join(workspace, path)))
      add('file', path);
  }

  for (const [, generator] of text.matchAll(/@forepath\/code:([a-z-]+)/g)) {
    if (!generators.has(generator)) add('generator', generator);
  }

  for (const [, project, target] of text.matchAll(
    /\bnx run ([a-z][a-z-]*):([a-z-]+)/g,
  )) {
    if (project !== 'my-app' && !targets(project)?.has(target))
      add('command', `nx run ${project}:${target}`);
  }

  for (const [sentence] of text.matchAll(
    /\brules? `[a-z-]+`(?:(?:, | and )`[a-z-]+`)*|`[a-z-]+` rule\b/g,
  )) {
    for (const [, name] of sentence.matchAll(/`([a-z-]+)`/g))
      if (!names.rules.has(name)) add('rule', name);
  }

  for (const [, name] of text.matchAll(/\bcommand `([a-z-]+)`/g))
    if (!names.commands.has(name)) add('command', name);

  for (const [, name, kind] of text.matchAll(
    /`([a-z-]+)\.(skill|command|agent|subagent)\.mdc`/g,
  )) {
    if (!names[`${kind}s`].has(name)) add(kind, name);
  }

  // `nx-cli.mdc` names a rule
  for (const [, name] of text.matchAll(/`([a-z-]+)\.mdc`/g))
    if (!names.rules.has(name)) add('rule', name);

  return [...new Set(unknown)];
}

function targetsOf(workspace) {
  return (project) => {
    for (const folder of ['tools', 'libs', 'apps']) {
      const file = join(workspace, folder, project, 'project.json');

      if (existsSync(file))
        return new Set(
          Object.keys(JSON.parse(readFileSync(file, 'utf8')).targets ?? {}),
        );
    }

    return undefined;
  };
}

/** Checks all files of .agenstra. With `update`, the generated parts are written. */
function checkAgentRules(workspace, { update = false } = {}) {
  const directory = join(workspace, '.agenstra');

  if (!existsSync(directory)) return [];

  const problems = [];
  const names = listNames(directory);
  const generators = new Set(
    Object.keys(
      JSON.parse(
        readFileSync(join(workspace, 'tools/code/generators.json'), 'utf8'),
      ).generators,
    ),
  );
  let alwaysLoaded = 0;

  for (const [kind, ending] of Object.entries(KINDS)) {
    for (const name of names[kind]) {
      const file = `.agenstra/${kind}/${name}${ending}`;
      const text = readFileSync(join(workspace, file), 'utf8');
      const generated = withGeneratedParts(text);

      if (generated !== text && update)
        writeFileSync(join(workspace, file), generated);
      else if (generated !== text) {
        problems.push({
          rule: 'agent-rules',
          file,
          message:
            'The part about folders does not match layout.json. Write it with: node tools/structure/check.mjs --update',
        });
      }

      if (kind === 'rules' && /^alwaysApply: true$/m.test(text))
        alwaysLoaded += text.split('\n').length;

      for (const unknown of findUnknownNames(text, {
        workspace,
        names,
        generators,
        targets: targetsOf(workspace),
      })) {
        problems.push({
          rule: 'agent-rules',
          file,
          message: `It names the ${unknown}, which does not exist.`,
        });
      }
    }
  }

  if (alwaysLoaded > ALWAYS_LOADED_LINES) {
    problems.push({
      rule: 'agent-rules',
      file: '.agenstra/rules',
      message: `Rules that always load have ${alwaysLoaded} lines together, ${ALWAYS_LOADED_LINES} are allowed. Shorten them or limit them to files.`,
    });
  }

  return problems;
}

module.exports = { checkAgentRules, findUnknownNames, withGeneratedParts };
