/** Thrown when a container exec produces more output than allowed (`AGENT_EXEC_MAX_OUTPUT_BYTES`). */
export class ExecOutputLimitError extends Error {
  constructor(readonly maxOutputBytes: number) {
    super(`Command output exceeded the limit of ${maxOutputBytes} bytes`);
    this.name = 'ExecOutputLimitError';
  }
}
