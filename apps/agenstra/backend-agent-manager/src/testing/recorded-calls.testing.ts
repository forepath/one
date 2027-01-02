const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const DATE = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/g;
/** Differ in every run, although nothing has changed. */
const RANDOM_FIELD = /password/i;

/** Everything that reaches the outside, one line per call, in the order in which it happens. */
export class RecordedCalls {
  private readonly lines: string[] = [];
  private readonly ids = new Map<string, string>();

  record(name: string, ...values: unknown[]): void {
    this.lines.push([name, ...values.map((value) => this.describe(value))].join(' '));
  }

  /** The calls since the last time. */
  take(): string[] {
    return this.lines.splice(0);
  }

  describe(value: unknown): string {
    if (value === undefined) return '-';

    const text = JSON.stringify(value, (key, entry) =>
      entry === undefined ? '<undefined>' : RANDOM_FIELD.test(key) && typeof entry === 'string' ? '<random>' : entry,
    );

    return text
      .replaceAll(UUID, (id) => this.ids.get(id) ?? this.nameId(id))
      .replaceAll(DATE, '<date>')
      .replace(/("ASSISTANT_KEY":")[^"]*/g, '$1<random>');
  }

  private nameId(id: string): string {
    const name = `<id ${this.ids.size + 1}>`;

    this.ids.set(id, name);

    return name;
  }
}
