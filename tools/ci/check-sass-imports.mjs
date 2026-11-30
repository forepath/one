#!/usr/bin/env node
// Sass `@import` is deprecated (removed in Dart Sass 3). Only the Bootstrap layer still needs it: Bootstrap 5 has no
// Sass module support, and the brand palettes override its `!default` variables in the global scope. The app builds
// therefore silence the `import` deprecation (`stylePreprocessorOptions.sass.silenceDeprecations`), which would also
// hide new `@import`s anywhere else. Fails when one appears outside the Bootstrap entry files; use `@use` there.
// Usage: node tools/ci/check-sass-imports.mjs
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const ALLOWED = [
  // App global stylesheets: Bootstrap functions, brand palette, chrome, Bootstrap, shared styles, brand extras.
  /^apps\/[^/]+\/[^/]+\/src\/styles\.scss$/,
  // Storybook brand overlays and the Bootstrap mixins they share.
  /^libs\/domains\/shared\/frontend\/ui-components\/\.storybook\/brands\/[^/]+\.scss$/,
];

const files = execSync("git ls-files -co --exclude-standard '*.scss'", {
  encoding: 'utf8',
})
  .split('\n')
  .filter((file) => file && !ALLOWED.some((pattern) => pattern.test(file)));
const problems = [];

for (const file of files) {
  let text;

  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue;
  }

  // Drop block and line comments so documented examples do not count.
  const code = text
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ''))
    .replace(/\/\/.*$/gm, '');

  code.split('\n').forEach((line, index) => {
    if (/^\s*@import\b/.test(line)) {
      problems.push(
        `${file}:${index + 1}: Sass @import is deprecated; use @use (or @forward)`,
      );
    }
  });
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}

console.log(`sass imports ok (${files.length} files)`);
