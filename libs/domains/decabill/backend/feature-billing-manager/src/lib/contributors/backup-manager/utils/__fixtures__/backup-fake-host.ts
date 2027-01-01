import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import {
  BACKUP_CACHE_DIR,
  BACKUP_SECRETS_DIR,
  BACKUP_STATE_DIR,
  BACKUP_TMPFILES_PATH,
  BACKUP_TOOLS_DIR,
  BACKUP_VOLUMES_DIR,
} from '../../constants/backup-manager.constants';

/** One container of the fake Docker: `mounts` are `type|rw|name|source|destination`. */
export interface FakeContainer {
  id: string;
  name: string;
  running?: boolean;
  /** Paused by somebody else. */
  paused?: boolean;
  /** Seconds since it was created or ended (default: long ago). */
  age?: number;
  labels?: Record<string, string>;
  mounts?: string[];
  /** Process names, for example `postgres`. */
  top?: string;
  /** Why it did not start the last time. */
  error?: string;
}

const DOCKER = `#!/bin/bash
D="$FAKE/docker"; echo "docker $(printf '%s ' "$@" | head -c 200 | tr '\\n' ' ')" >> "$FAKE/calls"
get() { sed -n "s#^$2=##p" "$D/c/$1" 2> /dev/null; }
# Does not answer for this many calls.
n="$(cat "$FAKE/docker-hangs" 2> /dev/null || echo 0)"; if [ "$n" -gt 0 ]; then echo $((n - 1)) > "$FAKE/docker-hangs"; exit 1; fi
case "$1" in
  info) case "$*" in *DockerRootDir*) echo "$FAKE/data" ;; *LocalNodeState*) cat "$FAKE/swarm" ;; esac ;;
  ps)
    asked="$*"; all=0; filters=()
    while [ $# -gt 0 ]; do case "$1" in -aq) all=1 ;; --filter) filters+=("$2"); shift ;; esac; shift; done
    [ ! -x "$FAKE/on-ps" ] || "$FAKE/on-ps" "$asked"
    for f in "$D"/c/*; do
      [ -e "$f" ] || continue
      id="\${f##*/}"; [ $all = 1 ] || [ "$(get "$id" running)" = true ] || continue
      ok=1
      for q in "\${filters[@]}"; do
        case "$q" in
          label=*=*) grep -qxF "label:\${q#label=}" "$f" || ok=0 ;;
          label=*) grep -qF "label:\${q#label=}=" "$f" || ok=0 ;;
          volume=*) grep -qF "|\${q#volume=}|" "$f" || ok=0 ;;
          name=*) printf '/%s\\n' "$(get "$id" name)" | grep -qE "\${q#name=}" || ok=0 ;;
        esac
      done
      [ $ok = 0 ] || echo "$id"
    done ;;
  inspect)
    id="\${4:-$2}"; [ -e "$D/c/$id" ] || exit 1
    case "$3" in
      *.RW*) [ ! -e "$FAKE/stuck" ] || exit 1; for id in "\${@:4}"; do sed -n 's/^mount://p' "$D/c/$id" | cut -d'|' -f1-4; done ;;
      *.State.Status*) at="@$(($(date +%s) - $(get "$id" age)))"; at="$(date -u -d "$at" +%FT%TZ)"
        if [ "$(get "$id" running)" = true ]; then echo "running|$at|0001-01-01T00:00:00Z"; else echo "exited|$at|$at"; fi ;;
      *.State.Running*.State.Paused*) echo "$(get "$id" running) $(get "$id" paused)" ;;
      *.State.Paused*) get "$id" paused ;;
      *.FailingStreak*) cat "$FAKE/streak" 2> /dev/null ;;
      *.Healthcheck*) cat "$FAKE/health" 2> /dev/null ;;
      *.State.Error*) get "$id" error ;;
      *.State.Pid*) if [ "$(get "$id" running)" = true ]; then echo "9$(echo "$id" | tr -dc 0-9)"; else echo 0; fi ;;
      *.State.Running*) get "$id" running ;;
      *.Mounts*) sed -n 's/^mount://p' "$D/c/$id" | cut -d'|' -f1,3- ;;
      *Labels*) k="\${3#*\\"}"; k="\${k%%\\"*}"; grep -F "label:$k=" "$D/c/$id" | cut -d= -f2- | grep . || echo '<no value>' ;;
      *.Name*) echo "/$(get "$id" name)" ;;
    esac ;;
  volume)
    case "$2" in
      inspect) n="\${@: -1}"; [ -d "$FAKE/data/volumes/$n" ] || { echo; exit 1; }
        device="$(cat "$FAKE/device-$n" 2> /dev/null)"
        case "$*" in
          *'range $k'*) cat "$FAKE/labels-$n" 2> /dev/null; true ;;
          *Mountpoint*device*) for n in "\${@:5}"; do echo "$FAKE/data/volumes/$n/_data"; cat "$FAKE/device-$n" 2> /dev/null; done ;;
          *Mountpoint*) echo "$FAKE/data/volumes/$n/_data" ;;
          *volume.dir*) echo "$(cat "$FAKE/label-$n" 2> /dev/null)|$device" ;;
          *Driver*) echo "local|\${device:+bind}|$device" ;;
          *device*) echo "$device" ;;
        esac ;;
      ls) ls "$FAKE/data/volumes" 2> /dev/null; true ;;
      create) mkdir -p "$FAKE/data/volumes/\${@: -1}/_data"; printf '%s\\n' "\${@:3}" > "$FAKE/created" ;;
    esac ;;
  stop) id="\${@: -1}"; echo "stop $(get "$id" name)" >> "$FAKE/actions"; sed -i 's/^running=.*/running=false/' "$D/c/$id" ;;
  start) n="$(cat "$FAKE/not-yet" 2> /dev/null || echo 0)"; if [ "$n" -gt 0 ]; then echo $((n - 1)) > "$FAKE/not-yet"; exit 1; fi
    echo "start $(get "$2" name)" >> "$FAKE/actions"; sed -i 's/^running=.*/running=true/' "$D/c/$2" ;;
  pause) echo "pause $(get "$2" name)" >> "$FAKE/actions"; sed -i 's/^paused=.*/paused=true/' "$D/c/$2" ;;
  unpause) echo "unpause $(get "$2" name)" >> "$FAKE/actions"; sed -i 's/^paused=.*/paused=false/' "$D/c/$2" ;;
  top) printf 'PID COMMAND\\n1 %s\\n' "$(get "$2" top)" ;;
  exec)
    shift; in=0
    while true; do case "$1" in -i) in=1; shift ;; -e) shift 2 ;; *) break ;; esac; done
    name="$(get "$1" name)"
    case "$4" in
      check-login) echo check >> "$FAKE/actions"; [ ! -e "$FAKE/check-fails" ] ;;
      *"CREATE ROLE decabill_restore"*) echo lock >> "$FAKE/actions"; cat "$FAKE/close-output" 2> /dev/null || echo "/hba /pgdata"; [ ! -e "$FAKE/no-lock" ] ;;
      *"SET GLOBAL read_only = 1"*) echo lock >> "$FAKE/actions"; cat "$FAKE"/var/lib/decabill/backup-manager/runs/*.closed >> "$FAKE/noted"; echo 1 > "$FAKE/read-only" ;;
      *"SET GLOBAL read_only = 0"*) echo "unlock $6" >> "$FAKE/actions"; [ "$6" != 0 ] || echo 0 > "$FAKE/read-only" ;;
      *"SELECT @@GLOBAL.read_only"*) cat "$FAKE/read-only" ;;
      *pg_reload_conf*) echo seal >> "$FAKE/actions" ;;
      *"FROM pg_roles"*) echo "clean $name" >> "$FAKE/actions"; exit "$(cat "$FAKE/clean-code" 2> /dev/null || echo 0)" ;;
      *"DROP ROLE IF EXISTS decabill_restore'"*) echo "unlock $6 $7" >> "$FAKE/actions"; exit "$(cat "$FAKE/open-code" 2> /dev/null || echo 0)" ;;
      *"-d template1"*) echo "clear $(cat | tr '\\n' ' ')" >> "$FAKE/actions"
        if [ -e "$FAKE/clear-error" ]; then cat "$FAKE/clear-error" >&2; exit 3; fi ;;
      *"pg_isready -q -h"*) [ ! -e "$FAKE/not-ready" ] ;;
      *) if [ $in = 1 ]; then
          text="$(cat | tr '\\n' ' ')"; echo "import $name: $text" >> "$FAKE/actions"
          case "$text" in "data of "*) error=again-error ;; *) error=import-error ;; esac
          [ ! -x "$FAKE/on-import" ] || "$FAKE/on-import"
          if [ -e "$FAKE/$error" ]; then cat "$FAKE/$error" >&2; fi
        elif printf '%s' "$4" | grep -qE 'pg_dumpall|mysqldump|mongodump'; then
          [ ! -x "$FAKE/on-dump" ] || "$FAKE/on-dump"
          [ -e "$D/c/$1" ] || exit 1
          cat "$FAKE/dump" 2> /dev/null || printf '%s\\n' "data of $name" '-- PostgreSQL database cluster dump complete'
        fi ;;
    esac ;;
  network) case "$2" in inspect) [ -e "$FAKE/network-$3" ] ;; create) echo "network \${*:3}" >> "$FAKE/actions"; : > "$FAKE/network-\${@: -1}" ;; esac ;;
  compose) all="$*"; echo "compose up\${all##* up}" >> "$FAKE/actions"
    # "compose-error": why "up -d" fails, until the service in "wrong-mount" gets a new container.
    # "missing-network": an external network of the project.
    case "$*" in *--no-start) n="$(cat "$FAKE/missing-network" 2> /dev/null)"; [ -z "$n" ] || [ -e "$FAKE/network-$n" ] || { echo "network $n declared as external, but could not be found" >&2; exit 1; } ;; *--force-recreate*) [ "\${@: -1}" != "$(cat "$FAKE/wrong-mount" 2> /dev/null)" ] || rm "$FAKE/compose-error" ;; *) ! cat "$FAKE/compose-error" 2> /dev/null ;; esac ;;
esac
`;
const RESTIC = `#!/bin/bash
while [ $# -gt 0 ]; do case "$1" in -o|--retry-lock) shift 2 ;; *) break ;; esac; done
summary() { printf '{"message_type":"summary","snapshot_id":"%s"}\\n' "$(printf 'a%.0s' $(seq 64))"; }
case "$1" in
  backup)
    case "$*" in
      *--stdin-from-command*) while [ "$1" != -- ]; do shift; done; shift; "$@" > /dev/null || exit 1 ;;
      *) echo 'copy files' >> "$FAKE/actions"; while [ "$1" != --files-from-verbatim ]; do shift; done; cp "$2" "$FAKE/uploaded" ;;
    esac
    summary ;;
  restore)
    while [ $# -gt 0 ]; do case "$1" in --target) target="$2" ;; --exclude-file) sed 's/^/without /' "$2" >> "$FAKE/actions" ;; esac; shift; done
    echo "write \${target#"$FAKE"}" >> "$FAKE/actions"
    [ ! -e "$FAKE/restore-fails" ] || exit 1
    [ ! -d "$target" ] || [ -e "$FAKE/restores-nothing" ] || echo restored > "$target/restored"
    [ ! -x "$FAKE/on-write" ] || "$FAKE/on-write"
    cat "$FAKE/summary" 2> /dev/null || echo '{"message_type":"summary","total_files":1}' ;;
  dump) case "$3" in */count) echo 5 ;; */meta.json) echo '{"id":"'"$(basename "$(dirname "$3")")"'"}' ;; */daemon.json) exit 1 ;; */compose.yaml) cat "$FAKE/compose.yaml" 2> /dev/null ;; *) cat "$FAKE/export" ;; esac ;;
  snapshots) echo '[{"time":"2026-12-30T03:04:05.123456789+01:00","id":"a"}]' ;;
  ls) [ ! -e "$FAKE/unreadable" ] || exit 1; [ ! -e "$FAKE/many" ] || { seq 100000 | sed 's/.*/{"type":"file"}/' || exit 1; }; printf '{"type":"dir","mode":448,"uid":%s,"gid":%s}\\n' "$(id -u)" "$(id -g)" ;;
esac
exit 0
`;
/** Copies like rsync does with a list of files. */
const RSYNC = `#!/bin/bash
for a in "$@"; do case "$a" in --files-from=*) list="\${a#*=}" ;; esac; done
conf="\${RSYNC_CONNECT_PROG##*--config=}"; from="$(readlink -f "$(sed -n 's/^path = //p' "$conf")")"
n=0; while IFS= read -r -d '' f; do n=$((n + 1)); if [ -d "$from/$f" ]; then mkdir -p "\${@: -1}/$f"; else (cd "$from" && cp -a --parents -- "$f" "\${@: -1}"); fi; done < "$list"
echo "rsync $n" >> "$FAKE/actions"
[ ! -x "$FAKE/on-rsync" ] || "$FAKE/on-rsync"
exit "$(cat "$FAKE/rsync-code" 2> /dev/null || echo 0)"
`;
const SYSTEMD_RUN = `#!/bin/bash
case "$*" in
  *--on-active=*) for a in "$@"; do case "$a" in --on-active=*) echo "timer \${a#*=}" >> "$FAKE/actions" ;; esac; done; printf '%s\\n' "\${@: -2}" > "$FAKE/timer" ;;
  *backup-watch*) echo watch >> "$FAKE/actions" ;;
esac
[ ! -e "$FAKE/no-systemd" ]
`;

/** A folder that stands for a server: the host scripts run for real, with Docker, restic and systemd faked. */
export class BackupFakeHost {
  readonly root = mkdtempSync(join(tmpdir(), 'decabill-backup-spec-'));

  constructor(containers: readonly FakeContainer[] = [], volumes: readonly string[] = []) {
    for (const folder of ['bin', 'docker/c', 'data', 'etc', this.tools('bin')]) this.folder(folder);

    for (const volume of volumes) this.folder(`data/volumes/${volume}/_data`);

    this.write('bin/docker', DOCKER, 0o755);
    this.write(`${this.tools('bin')}/restic`, RESTIC, 0o755);
    this.write('bin/rsync', RSYNC, 0o755);
    this.write('bin/systemd-run', SYSTEMD_RUN, 0o755);
    this.write('df', '100000000000 90000000000\n');

    for (const [name, body] of [
      ['bin/sleep', ''],
      // `later`: seconds that have passed meanwhile.
      [
        'bin/date',
        'if [ "$*" = +%s ] && [ -e "$FAKE/later" ]; then echo $(($(/usr/bin/date +%s) + $(cat "$FAKE/later"))); else exec /usr/bin/date "$@"; fi',
      ],
      ['bin/systemctl', 'echo "systemctl $*" >> "$FAKE/calls"'],
      ['bin/df', 'cat "$FAKE/df"'],
      ['bin/nft', ''],
      // Network namespaces: the server has number 1, a container the one of its process unless it uses the server's.
      [
        'bin/readlink',
        'case "$*" in /proc/1/ns/net) echo "net:[1]" ;; /proc/*/ns/net) if [ -e "$FAKE/host-network" ]; then echo "net:[1]"; else echo "net:[2]"; fi ;; "-m "*) real="$(/usr/bin/readlink "$@")"; if grep -q "^$FAKE/nas" <<< "$real"; then case "$(/usr/bin/ps -o comm= -p $PPID)" in timeout|xargs) ;; *) echo "readlink $*" >> "$FAKE/hangs" ;; esac; kill -KILL $$; fi; echo "$real" ;; *) exec /usr/bin/readlink "$@" ;; esac',
      ],
      [
        'bin/nsenter',
        'case "$*" in *"nft table"*) echo close >> "$FAKE/actions"; [ ! -e "$FAKE/no-firewall" ] ;; *"nft delete"*) echo open >> "$FAKE/actions" ;; *) exit 1 ;; esac',
      ],
      // Mounts in the namespace of a container.
      [
        'bin/mount',
        '[ "$4" = -- ] || exit 1; case "$3" in --bind) echo "$(cat "$FAKE/shm" 2> /dev/null)${5#/dev/shm} $6" >> "$FAKE/mounts"; echo "cover $6" >> "$FAKE/actions" ;; --move) sed -i "\\# $5\\$#d" "$FAKE/mounts"; echo "uncover $5" >> "$FAKE/actions" ;; esac',
      ],
      [
        'bin/umount',
        'at="${@: -1}"; echo "umount $at" >> "$FAKE/actions"; grep -vF -- " ${at// /\\\\x20}" "$FAKE/server-mounts" > "$FAKE/server-mounts.new"; mv "$FAKE/server-mounts.new" "$FAKE/server-mounts"',
      ],
      [
        'bin/findmnt',
        'case "$*" in "-N "*FSROOT*) cat "$FAKE/mounts" 2> /dev/null ;; *FSROOT*) cat "$FAKE/server-mounts" 2> /dev/null ;; "-rno TARGET,FSTYPE") cat "$FAKE/drives" 2> /dev/null ;; *) exec /usr/bin/findmnt "$@" ;; esac',
      ],
      // Without root there is no mount namespace: the folders and what would be shown to restic are noted instead, and
      // what is written below the view of the server goes to the server itself.
      [
        'bin/unshare',
        'case "$5" in shield) sed "s#$FAKE##" "$6" > "$FAKE/shielded"; sed "s/^/shown /; s#$FAKE##" "$7" >> "$FAKE/actions" ;; rooted) sed "s#$FAKE##" "$7" > "$FAKE/rooted" ;; esac; view="$6"; name="$5"; echo "$name ${*:8}" >> "$FAKE/guarded"; shift 7; args=(); for a in "$@"; do [ "$name" != rooted ] || a="${a//"$view"/}"; args+=("$a"); done; exec "${args[@]}"',
      ],
      // A network drive whose server is gone: whoever asks waits until the end. Without a time limit that is noted.
      [
        'bin/stat',
        'for a in "$@"; do case "$a" in "$FAKE/nas"|"$FAKE/nas/"*) [ "$(/usr/bin/ps -o comm= -p $PPID)" = timeout ] || echo "stat $a" >> "$FAKE/hangs"; kill -KILL $$ ;; esac; done; exec /usr/bin/stat "$@"',
      ],
      ['bin/pkill', 'echo "pkill $*" >> "$FAKE/calls"'],
      [`${this.tools('bin')}/rclone`, ''],
    ]) {
      this.write(name, `#!/bin/bash\n${body}\n`, 0o755);
    }

    this.write('swarm', 'inactive\n');
    this.write(
      'export',
      'DROP DATABASE IF EXISTS shop;\nCREATE ROLE app;\n\\connect shop\nDROP DATABASE IF EXISTS evil;\n-- PostgreSQL database cluster dump complete\n',
    );
    this.write('actions', '');
    containers.forEach((container) => this.set(container));
  }

  private tools(path: string): string {
    return `${BACKUP_TOOLS_DIR.slice(1)}/${path}`;
  }

  private folder(path: string): void {
    mkdirSync(join(this.root, path), { recursive: true });
  }

  write(path: string, content: string, mode = 0o644): void {
    writeFileSync(join(this.root, path), content, { mode });
  }

  set(container: FakeContainer): void {
    this.write(
      `docker/c/${container.id}`,
      [
        `name=${container.name}`,
        `running=${container.running !== false}`,
        `paused=${container.paused === true}`,
        `age=${container.age ?? 86_400}`,
        `top=${container.top ?? 'sh'}`,
        `error=${container.error ?? ''}`,
        ...Object.entries(container.labels ?? {}).map(([key, value]) => `label:${key}=${value}`),
        ...(container.mounts ?? []).map((mount) => `mount:${this.local(mount)}`),
        '',
      ].join('\n'),
    );
  }

  /** Folder of a locked volume with its files; the Docker volume points to it. */
  lock(id: string, volume: string, files: Record<string, string>): string {
    const home = `${BACKUP_VOLUMES_DIR.slice(1)}/${id}`;

    this.folder(`${home}/data`);
    this.folder(`data/volumes/${volume}/_data`);
    this.write(`label-${volume}`, `${this.root}/${home}\n`);
    this.write(`device-${volume}`, `${this.root}/${home}/mount\n`);
    Object.entries(files).forEach(([name, content]) => this.write(`${home}/${name}`, content));

    return join(this.root, home);
  }

  /** `@/` stands for the root of the fake server. */
  local(text: string): string {
    return text.replaceAll('@/', `${this.root}/`);
  }

  run(script: string, runId: string): { code: number | null; output: string; actions: string[]; result: string } {
    const secrets = `${BACKUP_SECRETS_DIR.slice(1)}/${runId}`;
    const state = BACKUP_STATE_DIR.slice(1);

    this.folder(secrets);
    this.folder(`${state}/runs`);
    this.folder(`${state}/tmp`);
    this.write(`${secrets}/env`, 'T_NOTHING=1\n');
    this.write('actions', '');
    rmSync(join(this.root, state, 'runs', `${runId}.result`), { force: true });

    const local = [
      BACKUP_STATE_DIR,
      BACKUP_SECRETS_DIR,
      BACKUP_TOOLS_DIR,
      BACKUP_CACHE_DIR,
      BACKUP_VOLUMES_DIR,
      dirname(BACKUP_TMPFILES_PATH),
      '/etc/systemd/system',
    ].reduce((text, path) => text.replaceAll(path, `${this.root}${path}`), this.local(script));
    // As on a real server, see `buildDetachedRunStartScript`.
    const done = spawnSync('bash', ['-o', 'pipefail', '-c', local], {
      encoding: 'utf-8',
      env: { ...process.env, FAKE: this.root, PATH: `${this.root}/bin:${process.env['PATH']}` },
    });
    const report = join(this.root, state, 'runs', `${runId}.result`);

    return {
      code: done.status,
      output: `${done.stdout}${done.stderr}`,
      actions: readFileSync(join(this.root, 'actions'), 'utf-8').split('\n').filter(Boolean),
      result: existsSync(report) ? readFileSync(report, 'utf-8') : '',
    };
  }

  /** A result as a real server reports it: without the folder that stands for its root. */
  report(result: string): string {
    return result.replace(/:([A-Za-z0-9+/=]+)/g, (_field, value: string) => {
      const text = Buffer.from(value, 'base64').toString('utf-8').replaceAll(this.root, '');

      return `:${Buffer.from(text, 'utf-8').toString('base64')}`;
    });
  }

  /** Exports a restore left behind; the time and the run in the name of an own copy are left out. */
  exports(): string[] {
    const folder = join(this.root, BACKUP_STATE_DIR, 'exports');

    return existsSync(folder)
      ? readdirSync(folder)
          .map((name) => name.replace(/^(before-restore|put-back)-\d{8}T\d{6}Z-[a-f0-9]{8}-/, '$1-'))
          .sort()
      : [];
  }

  remove(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}
