import type { RestoreScriptInput } from '../../types/backup-scripts.types';
import { backupExitCode } from '../backup-exit-codes.utils';

import { quoteLines } from './backup-quote.utils';

export function buildExportRoomScript(): string {
  return `# Space that exports may take: a container decides how much it sends, and a full disk would stop the entire server.
export_room() { # folder
  local total free reserve; read -r total free < <(df -B1 --output=size,avail "$1" 2> /dev/null | tail -n 1)
  reserve=$((\${total:-0} / 20)); [ $reserve -le 1073741824 ] || reserve=1073741824
  free=$((\${free:-0} - reserve)); [ $free -gt 0 ] || free=0
  echo $free
}`;
}

export function buildExportsScript(input: RestoreScriptInput): string {
  const rows = input.dumps.map((dump) =>
    [
      dump.snapshotId,
      dump.engine,
      dump.container ?? '',
      dump.project ?? '',
      dump.file,
      dump.service ?? '',
      dump.volume ?? '',
      dump.size ?? '',
    ].join('|'),
  );

  return `EXPORTS="$STATE/tmp/$RUN"; mkdir -p "$EXPORTS"
printf '%s\\n' ${quoteLines(rows)} | grep -v '^$' > "$EXPORTS/list"
fetch_exports() { # folder, the same as "writing" shows it
  local id engine container project file service volume size limit code to="\${2:-$1}"
  while IFS='|' read -r id engine container project file service volume size; do
    log "Fetching the export $file"
    limit="$(export_room "$1")"
    guarded rm -f -- "$to/$file"
    r dump "$id" "/$file" 2> "$SEC/err" | head -c $((limit + 1)) | guarded tee -- "$to/$file" > /dev/null
    code=("\${PIPESTATUS[@]}")
    if [ "$(guarded stat -c %s -- "$to/$file" 2> /dev/null || echo 0)" -gt "$limit" ]; then guarded rm -f -- "$to/$file"; die ${backupExitCode('no_space')} "there is too little disk space for the export $file"; fi
    piped "\${code[@]}" || target_error "$SEC/err" ${backupExitCode('restore_failed')} "a database export could not be read"
  done < "$EXPORTS/list"
}`;
}
