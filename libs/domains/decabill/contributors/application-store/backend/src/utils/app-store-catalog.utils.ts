import { compareSemVer, type LintIssue } from '@forepath/decabill/shared/util-app-store';

/** Newest installable version (stable first) of a list. */
export function latestInstallable(
  versions: Array<{ version: string; installable: boolean; channel: string }>,
): string | null {
  const installable = versions.filter((version) => version.installable);
  const pick = (list: typeof installable): string =>
    [...list].sort((a, b) => compareSemVer(b.version, a.version))[0]?.version;

  return pick(installable.filter((version) => version.channel === 'stable')) ?? pick(installable) ?? null;
}

/** Why a version cannot be installed, for its author: templates of own repositories are theirs to correct. */
export function notInstallableText({ version, lint }: { version: string; lint: readonly LintIssue[] | null }): string {
  const problems = [
    ...new Set(
      (lint ?? [])
        .filter(({ severity }) => severity === 'error')
        .map(({ service, message }) => `${service ? `service ${service}: ` : ''}${message}`),
    ),
  ];

  return (
    `Version ${version} did not pass the policy check and cannot be installed` +
    (problems.length > 0
      ? `. ${problems.slice(0, 3).join('; ')}${problems.length > 3 ? `; and ${problems.length - 3} more` : ''}. Correct the template in its repository`
      : '')
  ).slice(0, 1000);
}

/** SVG icons are served as images only; anything script-like is refused anyway. */
export function isSafeSvg(text: string): boolean {
  const head = text.trimStart().slice(0, 200).toLowerCase();

  return (
    (head.startsWith('<svg') || head.startsWith('<?xml')) &&
    !/<script|<foreignobject|\son[a-z]+\s*=|javascript:|<iframe|<embed|<object|xlink:href\s*=\s*["']?(?!#)/i.test(text)
  );
}
