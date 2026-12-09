/**
 * Per-key concurrency limit (audit plan C1.3). At most `maxConcurrent` jobs of
 * the same key (a shop) run at once; up to `maxQueue` more wait, each at most
 * `waitMs`. Past that the job is refused at once with GateBusyError, so a
 * flood on one shop queues behind that shop's own slots instead of taking the
 * database connections other shops need. Pure apart from timers.
 */
export class GateBusyError extends Error {
  constructor() {
    super("gate busy");
    this.name = "GateBusyError";
  }
}

/**
 * True for a refusal by any gate. Checks the name, not the class: Next.js may
 * load this module more than once in the same process (src/lib/process-singleton.ts),
 * and the shared gate may throw an instance of another copy of the class.
 */
export function isGateBusy(error: unknown): boolean {
  return error instanceof Error && (error.name === "GateBusyError" || error.name === "PasswordHashBusyError");
}

export type KeyGate = {
  run<T>(key: string, job: () => Promise<T>): Promise<T>;
  /** Running + waiting jobs of a key (tests and diagnostics). */
  load(key: string): { running: number; waiting: number };
};

type Waiter = { resolve: () => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };

export function createKeyGate(options: { maxConcurrent: number; maxQueue: number; waitMs: number }): KeyGate {
  const running = new Map<string, number>();
  const queues = new Map<string, Waiter[]>();

  function release(key: string): void {
    const queue = queues.get(key);
    const next = queue?.shift();
    if (queue && queue.length === 0) queues.delete(key);
    if (next) {
      clearTimeout(next.timer);
      next.resolve(); // the slot passes straight to the next waiter
      return;
    }
    const count = (running.get(key) ?? 1) - 1;
    if (count <= 0) running.delete(key);
    else running.set(key, count);
  }

  function acquire(key: string): Promise<void> {
    const count = running.get(key) ?? 0;
    if (count < options.maxConcurrent) {
      running.set(key, count + 1);
      return Promise.resolve();
    }
    const queue = queues.get(key) ?? [];
    if (queue.length >= options.maxQueue) return Promise.reject(new GateBusyError());
    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        resolve,
        reject,
        timer: setTimeout(() => {
          const current = queues.get(key);
          const index = current?.indexOf(waiter) ?? -1;
          if (current && index >= 0) current.splice(index, 1);
          if (current && current.length === 0) queues.delete(key);
          reject(new GateBusyError());
        }, options.waitMs),
      };
      queue.push(waiter);
      queues.set(key, queue);
    });
  }

  return {
    async run(key, job) {
      await acquire(key);
      try {
        return await job();
      } finally {
        release(key);
      }
    },
    load(key) {
      return { running: running.get(key) ?? 0, waiting: queues.get(key)?.length ?? 0 };
    },
  };
}
