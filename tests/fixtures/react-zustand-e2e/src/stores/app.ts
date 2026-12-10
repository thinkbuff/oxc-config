type StoreHook<T> = {
  <U>(selector: (state: T) => U): U;
  getState: () => T;
  persist: {
    rehydrate: () => void;
    getOptions: () => { version?: number; partialize?: (state: T) => unknown };
  };
};

declare function create<T>(): (initializer: unknown) => StoreHook<T>;
declare function persist<T>(
  initializer: (set: unknown, get: () => T) => T,
  options: {
    name: string;
    version: number;
    merge: (persistedState: unknown, currentState: T) => T;
  },
): unknown;
declare function useShallow<T, U>(selector: (state: T) => U): (state: T) => U;
declare const persistenceAdapter: {
  registerRehydrator: (name: string, fn: () => void) => void;
  registerSaver: (name: string, fn: () => string) => void;
};

export interface Settings {
  /** Layout settings */
  layout: {
    direction: 'vertical' | 'horizontal';
    spacing: number;
  };
  /** Asset settings */
  assets: {
    baseUrls: string[];
    allowProxy: boolean;
  };
  /** Interface settings */
  ui: {
    /** Preview panel settings */
    preview: {
      rows: {
        mode: 'list' | 'list-details';
      };
    };
  };
}

export interface AppState {
  settings: Settings;
  showDialog: boolean;
  actions: {
    toggleDialog: (visible?: boolean) => void;
  };
}

export const useAppStore = create<AppState>()(
  persist(
    () => ({
      settings: {
        layout: { direction: 'vertical', spacing: 8 },
        assets: { baseUrls: [], allowProxy: true },
        ui: { preview: { rows: { mode: 'list' } } },
      },
      showDialog: false,
      actions: {
        toggleDialog: () => undefined,
      },
    }),
    {
      name: 'app',
      version: 1,
      merge(persistedState, currentState) {
        const persisted = (persistedState as Partial<AppState> | undefined)?.settings;

        if (!persisted) {
          return currentState;
        }

        const mergedBaseUrls = [
          ...new Set([...(currentState.settings.assets?.baseUrls ?? []), ...(persisted.assets?.baseUrls ?? [])]),
        ];

        return {
          ...currentState,
          settings: {
            ...currentState.settings,
            ...persisted,
            assets: {
              ...currentState.settings.assets,
              ...(persisted.assets ?? {}),
              baseUrls: mergedBaseUrls,
            },
          },
        };
      },
    },
  ),
);

export function useDialogState() {
  return useAppStore(
    useShallow((state) => ({
      visible: state.showDialog,
      toggle: state.actions.toggleDialog,
    })),
  );
}

persistenceAdapter.registerRehydrator('app', () => {
  useAppStore.persist.rehydrate();
});

persistenceAdapter.registerSaver('app', () => {
  const opts = useAppStore.persist.getOptions();
  const partialized = opts.partialize ? opts.partialize(useAppStore.getState()) : useAppStore.getState();

  return JSON.stringify({ state: partialized, version: opts.version });
});
