import type {
  ContainerCommandOptions,
  ContainerExecApi,
  ContainerOutputOptions,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { ContainerCommandService } from './container-command.service';
import { ContainerStreamsService } from './container-streams.service';

/** What other areas get as `CONTAINER_EXEC`. */
@Injectable()
export class ContainerExecApiService implements ContainerExecApi {
  constructor(
    private readonly commands: ContainerCommandService,
    private readonly streams: ContainerStreamsService,
  ) {}

  sendCommandToContainer(
    containerId: string,
    command: string | string[],
    input?: string | string[],
    checkExitCode = false,
    options?: ContainerCommandOptions,
  ): Promise<string> {
    return this.commands.sendCommandToContainer(containerId, command, input, checkExitCode, options);
  }

  startStreamingExec(
    containerId: string,
    command: string[],
    onLine: (line: string) => void,
  ): Promise<{ stop: () => Promise<void> }> {
    return this.streams.startStreamingExec(containerId, command, onLine);
  }

  execCommandStream(
    containerId: string,
    command: string,
    input?: string | string[],
  ): AsyncIterable<{ stream: 'stdout' | 'stderr'; chunk: string }> {
    return this.streams.execCommandStream(containerId, command, input);
  }

  collectExecStdout(
    containerId: string,
    command: string[],
    options: ContainerOutputOptions,
  ): Promise<{ stdout: Buffer; truncated: boolean; exitCode: number | null }> {
    return this.streams.collectExecStdout(containerId, command, options);
  }
}
