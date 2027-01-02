export interface WakeUp {
  wait(): Promise<void>;
  wake(): void;
}

/** One side waits until the other one has something new. Waking up nobody has no effect. */
export function createWakeUp(): WakeUp {
  let resolve: (() => void) | null = null;

  return {
    wait: () =>
      new Promise<void>((resume) => {
        resolve = resume;
      }),
    wake: () => {
      resolve?.();
      resolve = null;
    },
  };
}
