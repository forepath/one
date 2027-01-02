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
