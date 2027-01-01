/**
 * Stacks another add-on owns. Docker's stack files have no place for two things their compose files use: configs with
 * their content in the file, and `no-new-privileges`. Both are carried over here. Stacks of customers never pass
 * through this file: they are deployed exactly as they are written (pure; exported for tests).
 */
import { createHash } from 'node:crypto';

import { parse, stringify } from 'yaml';

import { CONTAINER_OWNER_LABEL, CONTAINER_OWNER_REF_LABEL } from '../constants/container-manager.constants';
import { SWARM_MODULE_NETWORK_PATTERN } from '../constants/container-swarm.constants';

import { resolveVariables } from './container-compose-variables.utils';
import { shellQuote } from './container-manager-compose.utils';
import {
  stackDeployScript,
  type StackServiceVolumes,
  stackName,
  stackOwnerLines,
  SWARM_MTU_OPTION,
  SWARM_STACK_WAITING_EXIT_CODE,
} from './container-swarm-scripts.utils';
import { ComposeDocumentError } from './container-yaml.utils';

export interface OwnedStackFile {
  composeYaml: string;
  /** Contents of the configs; the file refers to them as `./c0`, `./c1`, ... */
  configs: Array<{ name: string; content: string }>;
  /** Services (as Docker names them) that must not gain privileges. */
  noNewPrivileges: string[];
  /** Networks that exist outside of the stack. */
  networks: string[];
}

export interface OwnedStackOptions extends Pick<OwnedStackFile, 'noNewPrivileges' | 'networks'> {
  configs: string[];
  /** Add-on the stack belongs to; its networks carry it as well. */
  owner?: { module: string; ref: string } | null;
  /** Packet size of the overlay networks. */
  mtu: number | null;
}

type Json = Record<string, unknown>;

const NO_NEW_PRIVILEGES = /^no-new-privileges(?:[:=]true)?$/;
/** Docker refuses larger configs. */
const MAX_CONFIG_BYTES = 500 * 1024;
const CONFIG_NAME_LENGTH = 64;
/** First version of Docker that has the setting for services, and the one of its API. */
const MIN_DOCKER_MAJOR = 25;
const MIN_API_MINOR = 44;
/** Below the time the whole deploy has. */
const HELPER_TIMEOUT_SECONDS = 240;

function record(value: unknown): Json {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
}

/**
 * Configs become files with a name that holds their content: Docker refuses to change a config, and a service only
 * gets new content through another one.
 */
export function ownedStackFile(
  text: string,
  env: ReadonlyArray<readonly [string, string]>,
  stack: string,
  maxBytes: number,
): OwnedStackFile {
  if (Buffer.byteLength(text) > maxBytes) throw new ComposeDocumentError('The stack file is too large');

  const root = record(parse(text, { schema: 'core', merge: true, maxAliasCount: 100 }));
  const variables = new Map(env);
  const definitions = record(root['configs']);
  const configs: OwnedStackFile['configs'] = [];
  const noNewPrivileges: string[] = [];

  for (const [key, raw] of Object.entries(definitions)) {
    const { content, ...definition } = record(raw);

    if (typeof content !== 'string') throw new ComposeDocumentError(`The config ${key.slice(0, 60)} has no content`);

    const resolved = resolveVariables(content, variables, 0, MAX_CONFIG_BYTES);

    if (Buffer.byteLength(resolved) > MAX_CONFIG_BYTES) {
      throw new ComposeDocumentError(`The config ${key.slice(0, 60)} is too large`);
    }

    const hash = createHash('sha256').update(resolved).digest('hex').slice(0, 16);
    const name = `${`${stackName(stack)}_${key}`.slice(0, CONFIG_NAME_LENGTH - hash.length - 1)}_${hash}`;

    definitions[key] = { ...definition, name, file: `./c${configs.length}` };
    configs.push({ name, content: resolved });
  }

  for (const [name, raw] of Object.entries(record(root['services']))) {
    const service = record(raw);
    const options = [service['security_opt'] ?? []].flat().map(String);

    if (options.length === 0) continue;

    const lost = options.find((option) => !NO_NEW_PRIVILEGES.test(option));

    // Docker would drop it with nothing but a warning.
    if (lost) throw new ComposeDocumentError(`security_opt ${lost.slice(0, 60)} does not exist in a swarm`);

    delete service['security_opt'];
    noNewPrivileges.push(`${stackName(stack)}_${name}`);
  }

  return {
    composeYaml: stringify(root, { aliasDuplicateObjects: false, lineWidth: 0 }),
    configs,
    noNewPrivileges,
    networks: Object.entries(record(root['networks'])).flatMap(([key, raw]) => {
      const network = record(raw);

      return network['external'] === true ? [String(network['name'] ?? key)] : [];
    }),
  };
}

/**
 * Stands between `docker stack deploy` and Docker, on a socket in a folder only the caller can open, and adds
 * `NoNewPrivileges` to the services in the request itself: a change afterwards would start every service twice, the
 * first time without it. Knows nothing else, prints nothing of what passes, ends with the command. Whatever it cannot
 * read is refused, so a service is never created without the setting.
 */
export const NO_NEW_PRIVILEGES_HELPER = `import http.client, http.server, json, os, re, socket, socketserver, subprocess, sys, threading
path, names, command = sys.argv[1], set(sys.argv[2].split()), sys.argv[3:]
class Docker(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.settimeout(120)
        self.sock.connect('/var/run/docker.sock')
class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 150
    def log_message(self, *args):
        pass
    def answer(self, status, headers, data):
        self.send_response(status)
        for key, value in headers:
            if key.lower() not in ('content-length', 'transfer-encoding', 'connection', 'date', 'server'):
                self.send_header(key, value)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)
    def handle_request(self):
        docker = Docker('docker')
        try:
            if self.headers.get('Transfer-Encoding'):
                raise ValueError()
            body = self.rfile.read(int(self.headers.get('Content-Length') or 0))
            if self.command == 'POST' and re.search(r'/services/(create|[^/?]+/update)([?]|$)', self.path):
                spec = json.loads(body)
                if spec['Name'] in names:
                    container = spec['TaskTemplate']['ContainerSpec']
                    container['Privileges'] = dict(container.get('Privileges') or {}, NoNewPrivileges=True)
                    body = json.dumps(spec).encode()
            headers = {k: v for k, v in self.headers.items() if k.lower() not in ('content-length', 'connection')}
            docker.request(self.command, self.path, body or None, headers)
            reply = docker.getresponse()
            status, replied, data = reply.status, reply.getheaders(), reply.read()
        except Exception:
            self.close_connection = True
            status, replied = 502, [('Content-Type', 'application/json')]
            data = b'{"message":"The request could not be passed on to Docker"}'
        finally:
            docker.close()
        self.answer(status, replied, data)
    do_GET = do_POST = do_HEAD = do_DELETE = do_PUT = handle_request
class Server(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True
    def handle_error(self, *args):
        pass
server = Server(path, Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
sys.exit(subprocess.call(command, env=dict(os.environ, DOCKER_HOST='unix://' + path)))
`;

function encode(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

/** stdin of {@link ownedStackDeployScript}: the stack file, the configs, then one line per variable. */
export function ownedStackDeployInput(
  file: Pick<OwnedStackFile, 'composeYaml' | 'configs'>,
  env: ReadonlyArray<readonly [string, string]>,
): string {
  return [
    encode(file.composeYaml),
    ...file.configs.map(({ content }) => encode(content)),
    ...env.map(([key, value]) => `${key} ${encode(value)}`),
    '',
    '',
  ].join('\n');
}

/** Tells whether a stack has these files already (see `OwnedStackInfo.contentHash`). */
export function ownedStackHash(composeYaml: string, env: string | null): string {
  return createHash('sha256')
    .update(JSON.stringify([composeYaml, env ?? '']))
    .digest('hex');
}

/** Checks before anything changes, creates the networks, and removes configs of versions before the last one. */
function prepareLines(name: string, { configs, noNewPrivileges, networks, mtu, owner }: OwnedStackOptions): string[] {
  const label = shellQuote(`com.docker.stack.namespace=${stackName(name)}`);
  const ownerLabels = owner
    ? ` --label ${shellQuote(`${CONTAINER_OWNER_LABEL}=${owner.module}`)} --label ${shellQuote(`${CONTAINER_OWNER_REF_LABEL}=${owner.ref}`)}`
    : '';

  return [
    ...(owner ? stackOwnerLines(name, owner) : []),
    ...(noNewPrivileges.length > 0
      ? [
          `command -v python3 >/dev/null || { echo 'python3 is missing on the manager: it is needed to keep no-new-privileges of the services' >&2; exit 1; }`,
          // An older client leaves the setting out without a word, whatever the servers run.
          `docker version --format '{{.Client.APIVersion}}' | awk -F. '{ exit !($1 > 1 || ($1 == 1 && $2 >= ${MIN_API_MINOR})) }' || { echo 'no-new-privileges needs Docker ${MIN_DOCKER_MAJOR} or later: update the docker command on the manager' >&2; exit 1; }`,
          `_dcb_old=$(docker node ls --format '{{.Hostname}} {{.EngineVersion}}' | awk '$2 != "" && $2 + 0 < ${MIN_DOCKER_MAJOR} { print $1 " (" $2 ")" }' | paste -sd, -)`,
          `[ -z "$_dcb_old" ] || { echo "no-new-privileges needs Docker ${MIN_DOCKER_MAJOR} or later on every server of the swarm, update it on: $_dcb_old" >&2; exit 1; }`,
        ]
      : []),
    ...networks.map((network) => {
      const missing = SWARM_MODULE_NETWORK_PATTERN.test(network)
        ? `docker network create --driver overlay --attachable${mtu ? ` --opt ${SWARM_MTU_OPTION}=${mtu}` : ''}${ownerLabels} ${shellQuote(network)} >/dev/null`
        : `{ echo ${shellQuote(`It waits for the network ${network}`)} >&2; exit ${SWARM_STACK_WAITING_EXIT_CODE}; }`;

      return `docker network inspect ${shellQuote(network)} >/dev/null 2>&1 || ${missing}`;
    }),
    // Docker keeps those a service still uses.
    `for _dcb_c in $(docker config ls --filter label=${label} --format '{{.Name}}'); do case ${shellQuote(` ${configs.join(' ')} `)} in *" $_dcb_c "*) ;; *) docker config rm "$_dcb_c" >/dev/null 2>&1 || true;; esac; done`,
  ];
}

/**
 * `docker stack deploy` through the helper, and a look at what Docker has afterwards. A new stack does not keep running
 * without the setting.
 */
function deployLines(name: string, noNewPrivileges: readonly string[], deploy: string): string[] {
  if (noNewPrivileges.length === 0) return [deploy];

  const names = shellQuote(noNewPrivileges.join(' '));
  const stack = shellQuote(stackName(name));

  return [
    `printf %s ${encode(NO_NEW_PRIVILEGES_HELPER)} | base64 -d > "$_dcb_dir/helper"`,
    `_dcb_through() { _dcb_with timeout -k 5 ${HELPER_TIMEOUT_SECONDS} python3 -I "$_dcb_dir/helper" "$_dcb_dir/docker.sock" ${names} docker "$@"; }`,
    `_dcb_had=$(docker service ls -q --filter label=com.docker.stack.namespace=${stack} | head -n 1)`,
    '_dcb_code=0',
    `${deploy.replace('_dcb_docker ', '_dcb_through ')} || _dcb_code=$?`,
    `[ $_dcb_code -eq 0 ] || { [ $_dcb_code -lt 124 ] || echo 'The deployment was interrupted: some services may have the new version already' >&2; exit $_dcb_code; }`,
    `for _dcb_s in ${noNewPrivileges.map(shellQuote).join(' ')}; do docker service inspect --format '{{json .Spec.TaskTemplate.ContainerSpec.Privileges}}' "$_dcb_s" | grep -q '"NoNewPrivileges":true' || { echo "Docker did not take over no-new-privileges for the service $_dcb_s" >&2; [ -n "$_dcb_had" ] || docker stack rm ${stack} >/dev/null 2>&1 || true; exit 1; }; done`,
  ];
}

export function ownedStackDeployScript(
  name: string,
  services: readonly StackServiceVolumes[],
  options: OwnedStackOptions,
): string {
  return stackDeployScript(name, services, {
    files: options.configs.length,
    prepare: prepareLines(name, options),
    deploy: (command) => deployLines(name, options.noNewPrivileges, command),
  });
}

// ---- what runs ----

/** Service of a stack as Docker counts it. */
export interface SwarmServiceRuntime {
  service: string;
  /** Running tasks on servers that answer. Docker itself also counts those on a server that is lost. */
  running: number;
  /** Tasks Docker still takes for running, on servers it has lost, or has not heard of yet since its leader changed. */
  lost: { down: number; unknown: number };
  wanted: number;
  /** One-time service: it has completed. Null: a service that keeps running. */
  completed: boolean | null;
  /** Docker is still replacing containers. */
  updating: boolean;
  /** Ids of the running tasks. */
  tasks: string[];
  /** Last failure of a task. */
  error: string | null;
  /** Ids of the tasks that ended with an error of their own, as far as Docker remembers them. */
  failures: string[];
  /** It runs, but only just again: it ended with an error more than once in the last minutes. */
  unsteady: boolean;
}

const SEPARATOR = '|';

/** State of every stack service of the swarm, or of one stack. */
export function swarmRuntimeScript(stack?: string): string {
  const filter = stack ? ` --filter ${shellQuote(`label=com.docker.stack.namespace=${stackName(stack)}`)}` : '';

  return [
    'set -e',
    `S=$(docker service ls -q${filter})`,
    `echo '@@stacks'; [ -z "$S" ] || docker service inspect $S --format '{{.Spec.Name}}|{{index .Spec.Labels "com.docker.stack.namespace"}}|{{if .UpdateStatus}}{{.UpdateStatus.State}}{{end}}'`,
    `echo '@@services'; docker service ls${filter} --format '{{.Name}}|{{.Replicas}}'`,
    `echo '@@tasks'; [ -z "$S" ] || docker service ps $S --no-trunc --format '{{.ID}}|{{.Name}}|{{.DesiredState}}|{{.CurrentState}}|{{.Node}}|{{.Error}}'`,
    `echo '@@nodes'; docker node ls --format '{{.Hostname}}|{{.Status}}'`,
  ].join('\n');
}

/** By stack. */
export function parseSwarmRuntime(raw: string): Map<string, SwarmServiceRuntime[]> {
  const sections = new Map<string, string[][]>();
  let current: string[][] = [];

  for (const line of raw.split('\n')) {
    if (line.startsWith('@@')) sections.set(line.slice(2).trim(), (current = []));
    else if (line.trim()) current.push(line.trim().split(SEPARATOR));
  }

  const nodes = (sections.get('nodes') ?? []).map(([name = '', state = '']) => ({ name, state: state.toLowerCase() }));
  /** Tasks only have the host name: of several servers with the same one, one that answers is enough. */
  const stateOfNode = (name: string): 'ready' | 'down' | 'unknown' => {
    const states = nodes.filter((node) => node.name === name).map(({ state }) => state);

    return states.includes('ready') ? 'ready' : states.includes('unknown') ? 'unknown' : states[0] ? 'down' : 'ready';
  };
  const counts = new Map((sections.get('services') ?? []).map(([name = '', replicas = '']) => [name, replicas]));
  const stacks = new Map<string, SwarmServiceRuntime[]>();

  for (const [name = '', stack = '', update = ''] of sections.get('stacks') ?? []) {
    if (!stack) continue;

    const count = /^(\d+)\/(\d+)(?:.*\((\d+)\/(\d+) completed\))?/.exec(counts.get(name) ?? '');
    const tasks = (sections.get('tasks') ?? []).filter(
      ([, task = '']) => task.replace(/^\s*\\_\s*/, '').replace(/\.[^.]+$/, '') === name,
    );
    const counted = tasks.filter(
      ([, , desired = '', state = '']) => /^running$/i.test(desired) && /^running\b/i.test(state),
    );
    const on = (wanted: string) => counted.filter(([, , , , node = '']) => stateOfNode(node) === wanted);
    const running = on('ready');
    const failures = tasks.filter(
      ([, , , state = '', , ...error]) => /^failed\b/i.test(state) && endedByItself(error.join(SEPARATOR)),
    );

    stacks.set(stack, [
      ...(stacks.get(stack) ?? []),
      {
        service: name.startsWith(`${stack}_`) ? name.slice(stack.length + 1) : name,
        running: running.length,
        lost: { down: on('down').length, unknown: on('unknown').length },
        wanted: Number(count?.[2] ?? 0),
        completed: count?.[4] === undefined ? null : Number(count[3]) >= Number(count[4]),
        updating: update === 'updating' || update.startsWith('rollback'),
        tasks: running.map(([id = '']) => id).sort(),
        error: tasks.map((task) => task.slice(5).join(SEPARATOR).trim()).find(Boolean) ?? null,
        failures: failures.map(([id = '']) => id),
        unsteady:
          running.length > 0 &&
          running.every(([, , , state = '']) => /\bseconds? ago$/i.test(state)) &&
          failures.filter(([, , , state = '']) => /(\bseconds?|\babout a minute|\b[1-5] minutes?) ago$/i.test(state))
            .length > 1,
      },
    ]);
  }

  return stacks;
}

/** Not when Docker ended it, for example because its health check failed for too long. */
function endedByItself(error: string): boolean {
  return /non-zero exit/i.test(error) && !/unhealthy/i.test(error);
}

/** Exit code of {@link swarmNetworkRemoveScript}: something still uses the network. */
export const SWARM_NETWORK_IN_USE_EXIT_CODE = 47;

/** Removes a network of an add-on; fine when there is none. */
export function swarmNetworkRemoveScript(network: string): string {
  if (!SWARM_MODULE_NETWORK_PATTERN.test(network)) throw new Error('Not a network of an add-on');

  return [
    `_dcb_n=$(docker network ls -q --no-trunc --filter ${shellQuote(`name=^${network}$`)}) || exit 1`,
    '[ -n "$_dcb_n" ] || exit 0',
    // Only what an add-on created.
    `[ -n "$(docker network inspect --format '{{with .Labels}}{{index . "${CONTAINER_OWNER_LABEL}"}}{{end}}' "$_dcb_n")" ] || exit 0`,
    `docker network rm "$_dcb_n" >/dev/null 2>&1 || exit ${SWARM_NETWORK_IN_USE_EXIT_CODE}`,
  ].join('\n');
}

/** Node id and container id of a running task of the service. */
export function swarmTaskContainerScript(service: string): string {
  return [
    `T=$(docker service ps --filter desired-state=running --no-trunc --format '{{.ID}} {{.CurrentState}}' ${shellQuote(service)} | sed -n 's/ Running.*$//p' | head -n 1)`,
    '[ -n "$T" ] || exit 1',
    `docker inspect --type task --format '{{.NodeID}} {{.Status.ContainerStatus.ContainerID}}' "$T"`,
  ].join('\n');
}
