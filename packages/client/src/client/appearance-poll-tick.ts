const tickDelay = () => 1800 + Math.random() * 400;
const WORKER_TICK_MARGIN_MS = 2000;
const WORKER_MISS_LIMIT = 3;

export function createAppearancePollTick(signal: AbortSignal): {
  wait(delay?: number): Promise<void>;
} {
  let worker: Worker | undefined;
  let workerUnavailable = false;
  let consecutiveMisses = 0;
  let complete: (() => void) | undefined;

  const stopWorker = () => {
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      worker = undefined;
    }
  };
  const disableWorker = () => {
    workerUnavailable = true;
    stopWorker();
  };
  const abort = () => {
    stopWorker();
    complete?.();
  };
  signal.addEventListener('abort', abort, { once: true });

  return {
    async wait(delay = tickDelay()) {
      if (signal.aborted) return;
      if (!workerUnavailable && !worker) {
        try {
          const url = URL.createObjectURL(
            new Blob(['onmessage = ({data}) => setTimeout(() => postMessage(null), data);'], {
              type: 'text/javascript',
            }),
          );
          try {
            worker = new Worker(url);
          } finally {
            URL.revokeObjectURL(url);
          }
          const activeWorker = worker;
          worker.onerror = () => {
            if (worker !== activeWorker) return;
            disableWorker();
            complete?.();
          };
        } catch {
          disableWorker();
        }
      }
      return new Promise<void>((resolve) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const finish = () => {
          if (complete !== finish) return;
          complete = undefined;
          clearTimeout(timer);
          resolve();
        };
        complete = finish;
        try {
          if (worker) {
            worker.onmessage = () => {
              if (complete !== finish) return;
              consecutiveMisses = 0;
              finish();
            };
            timer = setTimeout(function allowQueuedWorkerTick() {
              timer = setTimeout(() => {
                if (complete !== finish) return;
                consecutiveMisses++;
                workerUnavailable = consecutiveMisses >= WORKER_MISS_LIMIT;
                stopWorker();
                finish();
              }, 0);
            }, delay + WORKER_TICK_MARGIN_MS);
            worker.postMessage(delay, []);
            return;
          }
        } catch {
          clearTimeout(timer);
          disableWorker();
        }
        timer = setTimeout(finish, delay);
      });
    },
  };
}
