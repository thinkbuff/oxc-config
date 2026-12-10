export type MessageEventObject<
  T extends Record<string, unknown>,
  K extends keyof T,
> = T[K] extends undefined
  ? {
      /** unique message id */
      key?: string;
      /** message event type */
      type: K;
    }
  : {
      /** unique message id */
      key?: string;
      /** message event type */
      type: K;
      /** message event data */
      data: T[K];
    };

function getEventNameWithKey(type: string, key = '') {
  return key ? `${type}::${key}` : type;
}

/** Creates an environment-aware channel between worker sandbox and browser UI. */
export function createMessageChannel() {
  // eslint-disable-next-line unicorn/prefer-global-this
  const isInWorkerSandbox = typeof window === 'undefined';

  return {
    isInWorkerSandbox,
    formatKey(type: string, key?: string) {
      return getEventNameWithKey(type, key);
    },
  };
}
