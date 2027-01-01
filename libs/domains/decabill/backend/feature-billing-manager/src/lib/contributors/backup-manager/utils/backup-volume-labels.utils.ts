import type { BackupProjectRef, BackupVolumeOrigin, BackupVolumeRef } from '../entities/backup-run.entity';

import { quoteLines } from './backup-shell.utils';

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/**
 * Labels that say who a volume belongs to. Only these go into a backup and back onto a volume that a restore creates.
 * The fingerprint of Compose (`com.docker.compose.config-hash`) is left out on purpose: when it does not match, Compose
 * offers to delete the volume and to create it again.
 */
export const BACKUP_VOLUME_LABELS: Readonly<Record<string, RegExp>> = {
  'com.docker.compose.project': /^[a-z0-9][a-z0-9_-]{0,127}$/,
  'com.docker.compose.volume': NAME,
  'com.docker.stack.namespace': NAME,
  'io.decabill.owner': /^[a-z][a-z0-9-]{0,63}$/,
  'io.decabill.owner-ref': /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/,
};

/** Go template of `docker volume inspect`: one line `label="value"` (JSON) for each of these labels. */
const LABEL_TEMPLATE = `{{range $k, $v := .Labels}}{{if or ${Object.keys(BACKUP_VOLUME_LABELS)
  .map((label) => `(eq $k "${label}")`)
  .join(' ')}}}{{$k}}={{json $v}}{{println}}{{end}}{{end}}`;

/** `volume_labels <volume>`: what {@link parseVolumeLabels} reads. */
export function buildVolumeLabelsScript(): string {
  return `volume_labels() { docker volume inspect -f '${LABEL_TEMPLATE}' "$1" 2> /dev/null | head -c 4096; }`;
}

/** The customer is root on the server: only known labels with a harmless value are taken over. */
export function parseVolumeLabels(text: string): Record<string, string> {
  const labels: Record<string, string> = {};

  for (const line of text.split('\n')) {
    const at = line.indexOf('=');
    const name = line.slice(0, Math.max(at, 0));

    if (!Object.hasOwn(BACKUP_VOLUME_LABELS, name)) continue;

    try {
      const value: unknown = JSON.parse(line.slice(at + 1));

      if (typeof value === 'string' && BACKUP_VOLUME_LABELS[name].test(value)) labels[name] = value;
    } catch {
      // Cut off or made up.
    }
  }

  // An owner without its reference is nobody.
  if (!labels['io.decabill.owner'] || !labels['io.decabill.owner-ref']) {
    delete labels['io.decabill.owner'];
    delete labels['io.decabill.owner-ref'];
  }

  return labels;
}

/** A volume of a restore; `origin` only when the backup has no labels for it. */
export type RestoreVolume = BackupVolumeRef & { origin?: BackupVolumeOrigin };

/** The Compose file that created a volume of an older backup: only when a single project with a single file used it. */
export function volumeOrigin(
  volume: BackupVolumeRef,
  projects: readonly BackupProjectRef[],
): BackupVolumeOrigin | undefined {
  const users = projects.filter((project) => project.volumes.includes(volume.name));
  const [project] = users;

  if (users.length !== 1 || project.configFiles.length !== 1 || !volume.name.startsWith(`${project.name}_`)) {
    return undefined;
  }

  const key = volume.name.slice(project.name.length + 1);

  return NAME.test(key) ? { project: project.name, key, file: project.configFiles[0] } : undefined;
}

/**
 * `create_volume <volume>`: creates a volume of the restore with the labels of the backup. For an older backup they are
 * read from the Compose file in it, when that declares the volume itself; otherwise the volume gets none.
 */
export function buildCreateVolumeScript(volumes: readonly RestoreVolume[]): string {
  const known = volumes.flatMap((volume) =>
    Object.entries(volume.labels ?? {})
      .filter(([name, value]) => BACKUP_VOLUME_LABELS[name]?.test(value))
      .map(([name, value]) => `${volume.name}|${name}=${value}`),
  );
  const origins = volumes.flatMap(({ name, labels, origin }) =>
    !labels && origin ? [`${name}|${origin.project}|${origin.key}|${origin.file}`] : [],
  );

  return `printf '%s\\n' ${quoteLines(known)} | grep -v '^$' > "$SEC/labels"
printf '%s\\n' ${quoteLines(origins)} | grep -v '^$' > "$SEC/origins"
declares() { # volume key; the Compose file on stdin: declared there and not taken from elsewhere
  awk -v key="$1" '/^[^ #]/ { section = ($0 ~ /^volumes:[ \\t\\r]*$/); next } !section || /^ *(#|\\r?$)/ { next }
    { match($0, /^ */); if (!base) base = RLENGTH
      if (RLENGTH == base) { name = substr($0, base + 1); sub(/:.*/, "", name); gsub(/["\\047]/, "", name); mine = (name == key); if (mine) found = 1 }
      if (mine && /(external|name)["\\047]? *:/) other = 1 }
    END { exit !(found && !other) }'
}
one_label() { # name; the Compose file on stdin: its value when it is the same everywhere
  awk -v name="$1" '{ gsub(/["\\047\\r]/, ""); sub(/^ +/, ""); if (index($0, name ": ") == 1) { value = substr($0, length(name) + 3); sub(/ +$/, "", value); if (!(value in seen)) { seen[value] = 1; n++ } } }
    END { if (n == 1) print value }'
}
origin_labels() { # volume
  local v p key file owner ref
  while IFS='|' read -r v p key file; do
    [ "$v" = "$1" ] || continue
    r dump "$SNAP" "$file" 2> /dev/null | head -c 1048576 > "$SEC/compose"
    declares "$key" < "$SEC/compose" || return 0
    printf '%s\\n' "com.docker.compose.project=$p" "com.docker.compose.volume=$key"
    owner="$(one_label io.decabill.owner < "$SEC/compose")"; ref="$(one_label io.decabill.owner-ref < "$SEC/compose")"
    if [ "$owner" = application-store ] && [[ "$ref" =~ ^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$ ]]; then printf '%s\\n' "io.decabill.owner=$owner" "io.decabill.owner-ref=$ref"; fi
    return 0
  done < "$SEC/origins"
}
create_volume() {
  local name label args=()
  while IFS='|' read -r name label; do [ "$name" != "$1" ] || args+=(--label "$label"); done < "$SEC/labels"
  if [ "\${#args[@]}" = 0 ]; then while IFS= read -r label; do args+=(--label "$label"); done < <(origin_labels "$1"); fi
  docker volume create "\${args[@]}" "$1" > /dev/null 2> "$SEC/err"
}`;
}
