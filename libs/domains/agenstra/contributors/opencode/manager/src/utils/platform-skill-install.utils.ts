/**
 * Command that puts a skill of the platform into the container, as root.
 *
 * It checks the folders above from the top before it touches the skill folder, which once belonged to the user of the
 * container. When the parent is trusted, taking over the folder and replacing the file in one step cannot follow links
 * of that user. The empty environment keeps programs from the user's `PATH` out.
 */
export function platformSkillInstallCommand(filePath: string, parentList: string, skillMarkdown: string): string[] {
  const dir = filePath.slice(0, filePath.lastIndexOf('/'));
  const base64 = Buffer.from(skillMarkdown, 'utf8').toString('base64');

  return [
    '/usr/bin/env',
    '-i',
    'PATH=/usr/bin:/bin',
    '/bin/sh',
    '-c',
    `set -eu
for parent in ${parentList}; do
  if [ -L "$parent" ]; then
    printf 'Unsafe platform skill ancestor: %s\\n' "$parent" >&2
    exit 1
  fi
  if [ ! -e "$parent" ]; then
    # Platform skill installs run concurrently: another install may create it first (validated below).
    mkdir -m 755 -- "$parent" 2>/dev/null || [ -d "$parent" ]
  fi
  if [ -L "$parent" ]; then
    printf 'Unsafe platform skill ancestor: %s\\n' "$parent" >&2
    exit 1
  fi
  owner=$(stat -c %u -- "$parent")
  mode=$(stat -c %a -- "$parent")
  if [ ! -d "$parent" ] || [ "$owner" != 0 ] || [ "$((0$mode & 022))" -ne 0 ]; then
    printf 'Untrusted platform skill ancestor: %s\\n' "$parent" >&2
    exit 1
  fi
done
dir=${JSON.stringify(dir)}
if [ -L "$dir" ] || { [ -e "$dir" ] && [ ! -d "$dir" ]; }; then
  printf 'Unsafe platform skill directory: %s\\n' "$dir" >&2
  exit 1
fi
install -d -m 755 -o root -g root -- "$dir"
tmp=$(mktemp "$dir/.SKILL.md.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT
printf '%s' ${JSON.stringify(base64)} | base64 -d > "$tmp"
chmod 644 -- "$tmp"
mv -fT -- "$tmp" ${JSON.stringify(filePath)}`,
  ];
}
