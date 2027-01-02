import type { RecordedCalls } from './docker-recorder.testing';

export const RECORDED_COMMANDS: RecordedCalls = {
  'command: text': {
    calls: [
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].exec({"Cmd": ["git","clone","https://x y","a \\"b","c d"],"AttachStdin": true,"AttachStdout": true,"AttachStderr": true,"Tty": false})',
      'exec.start({"hijack": true,"stdin": true})',
      'exec.stdin([])',
    ],
    answer: 'done',
    logs: ['debug: Sending command to container c1: git (7 args)'],
  },
  'command: list, input, user and variables': {
    calls: [
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].getArchive({"path": "/etc/agenstra/environment/environment"})',
      'container[c1].inspect()',
      'container[c1].exec({"Env": ["HOME_PAGE=a=b","TOKEN=first","PATH=/safe"],"Cmd": ["sh","-c","cat"],"AttachStdin": true,"AttachStdout": true,"AttachStderr": true,"Tty": false,"User": "agenstra"})',
      'exec.start({"hijack": true,"stdin": true})',
      'exec.stdin(["one\\n","two\\n","three\\n"])',
    ],
    answer: ' x warning',
    logs: ['debug: Sending command to container c1: sh (2 args)'],
  },
  'command: fails': {
    calls: [
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].exec({"Cmd": ["false"],"AttachStdin": true,"AttachStdout": true,"AttachStderr": true,"Tty": false,"User": "0"})',
      'exec.start({"hijack": true,"stdin": true})',
      'exec.stdin([])',
    ],
    answer: 'Error: bad',
    logs: [
      'debug: Sending command to container c1: false (0 args)',
      'error: Command failed with exit code 3: bad',
      'error: Error sending command to container: bad',
    ],
  },
  'command: in a virtual machine': {
    calls: [
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].getArchive({"path": "/guest/etc/agenstra/environment/environment"})',
      'container[c1].inspect()',
      'container[c1].exec({"Env": ["HOME_PAGE=a=b","TOKEN=first"],"Cmd": ["/usr/lib/agenstra-microvm/vm-exec","--user","agenstra","--pass-env","HOME_PAGE","--pass-env","TOKEN","--","id","-u"],"AttachStdin": true,"AttachStdout": true,"AttachStderr": true,"Tty": false,"User": "agenstra-vmm"})',
      'exec.start({"hijack": true,"stdin": true})',
      'exec.stdin([])',
    ],
    answer: '',
    logs: ['debug: Sending command to container c1: id (1 args)'],
  },
  'command: output in pieces': {
    calls: [
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].getArchive({"path": "/etc/agenstra/environment/environment"})',
      'container[c1].inspect()',
      'container[c1].exec({"Env": ["HOME_PAGE=a=b","TOKEN=first"],"Cmd": ["agent","run","--json"],"AttachStdin": true,"AttachStdout": true,"AttachStderr": true,"Tty": false,"User": "agenstra"})',
      'exec.start({"hijack": true,"stdin": true})',
      'exec.stdin(["hello\\n","world\\n"])',
    ],
    answer: [
      {
        stream: 'stdout',
        chunk: '{"a":1}',
      },
      {
        stream: 'stderr',
        chunk: 'e',
      },
    ],
    logs: ['debug: Streaming command from container c1: agent (2 args)'],
  },
  'command: watches': {
    calls: [
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].getArchive({"path": "/etc/agenstra/environment/environment"})',
      'container[c1].inspect()',
      'container[c1].exec({"Env": ["HOME_PAGE=a=b","TOKEN=first"],"Cmd": ["inotifywait","-m","/app"],"AttachStdin": false,"AttachStdout": true,"AttachStderr": true,"Tty": false,"User": "agenstra"})',
      'exec.start({"hijack": true,"stdin": false})',
    ],
    answer: '<undefined>',
    logs: [],
  },
  'command: collects its output': {
    calls: [
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].getArchive({"path": "/etc/agenstra/environment/environment"})',
      'container[c1].inspect()',
      'container[c1].exec({"Env": ["HOME_PAGE=a=b","TOKEN=first"],"Cmd": ["find","/app"],"AttachStdin": false,"AttachStdout": true,"AttachStderr": true,"Tty": false,"User": "agenstra"})',
      'exec.start({"hijack": true,"stdin": false})',
      'container[c1].inspect()',
      'container[c1].exec({"Env": ["HOME_PAGE=a=b","TOKEN=first"],"Cmd": ["find","/app"],"AttachStdin": false,"AttachStdout": true,"AttachStderr": true,"Tty": false,"User": "agenstra"})',
      'exec.start({"hijack": true,"stdin": false})',
    ],
    answer: [
      {
        stdout: '0123456789',
        truncated: false,
        exitCode: 1,
      },
      {
        stdout: '0123',
        truncated: true,
        exitCode: null,
      },
    ],
    logs: [],
  },
  'file: text': {
    calls: [
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].getArchive({"path": "/etc/agenstra/environment/environment"})',
      'container[c1].inspect()',
      'container[c1].exec({"Env": ["HOME_PAGE=a=b","TOKEN=first"],"Cmd": ["sh","-c","cat \'/app/it\'\\\\\'\'s.txt\'"],"AttachStdin": false,"AttachStdout": true,"AttachStderr": true,"Tty": false,"User": "agenstra"})',
      'exec.start({"hijack": true,"stdin": false})',
    ],
    answer: 'text',
    logs: [],
  },
  'file: bytes': {
    calls: [
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].getArchive({"path": "/etc/agenstra/environment/environment"})',
      'container[c1].inspect()',
      'container[c1].exec({"Env": ["HOME_PAGE=a=b","TOKEN=first"],"Cmd": ["sh","-c","if [ ! -e \\"$1\\" ]; then echo \\"cat: $1: No such file or directory\\" >&2; exit 1; fi; if [ ! -f \\"$1\\" ]; then echo \\"cat: $1: Not a regular file\\" >&2; exit 1; fi; exec cat -- \\"$1\\"","sh","/app/a b"],"AttachStdin": false,"AttachStdout": true,"AttachStderr": true,"Tty": false,"User": "agenstra"})',
      'exec.start({"hijack": true,"stdin": false})',
    ],
    answer: ' text \n',
    logs: [],
  },
  'file: missing': {
    calls: [
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].exec({"Cmd": ["sh","-c","if [ ! -e \\"$1\\" ]; then echo \\"cat: $1: No such file or directory\\" >&2; exit 1; fi; if [ ! -f \\"$1\\" ]; then echo \\"cat: $1: Not a regular file\\" >&2; exit 1; fi; exec cat -- \\"$1\\"","sh","/gone"],"AttachStdin": false,"AttachStdout": true,"AttachStderr": true,"Tty": false,"User": "0"})',
      'exec.start({"hijack": true,"stdin": false})',
    ],
    answer: 'NotFoundException: File not found: /gone',
    logs: [],
  },
  'file: upload': {
    calls: [
      'container[c1].putArchive("Buffer(3072) 03ebc1b00eb87de0002f7a056d03b61ecd75b6211953ad0cba420498e11e9e9a", {"path": "/etc/guard"})',
    ],
    answer: '<undefined>',
    logs: [],
  },
};
