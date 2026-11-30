const tickDelay = () => 1800 + Math.random() * 400;

export function createAppearancePollTick(signal: AbortSignal): {
  wait(delay?: number): Promise<void>;
} {
  let worker: Worker | undefined;
  let workerUnavailable = false;
  let complete: (() => void) | undefined;

  const stopWorker = () => {
    workerUnavailable = true;
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      worker = undefined;
    }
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
          worker.onmessage = () => complete?.();
          worker.onerror = () => {
            stopWorker();
            complete?.();
          };
        } catch {
          stopWorker();
        }
      }
      await new Promise<void>((resolve) => {
        let timer: ReturnType<typeof setTimeout>;
        complete = () => {
          clearTimeout(timer);
          resolve();
        };
        try {
          if (worker) {
            worker.postMessage(delay, []);
            timer = setTimeout(function allowQueuedWorkerTick() {
              timer = setTimeout(() => {
                stopWorker();
                resolve();
              }, 0);
            }, delay * 2);
            return;
          }
        } catch {
          stopWorker();
        }
        timer = setTimeout(resolve, delay);
      });
      complete = undefined;
    },
  };
}
