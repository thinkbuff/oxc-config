type CollectionItem = { id: string; title: string };
type CollectionOptions = { cacheEnabled: boolean };
type ConnectionStatus = 'none' | 'pending' | 'session' | 'remembered';

type CollectionState = {
  items: Record<string, CollectionItem[]>;
  options: Record<string, CollectionOptions>;
};

type SessionState = {
  activeCollection: { id: string; tokenState?: string } | null;
  connectionStatus: Record<string, ConnectionStatus>;
};

declare function useCollectionStore<T>(selector: (state: CollectionState) => T): T;
declare function useSessionStore<T>(selector: (state: SessionState) => T): T;

const EMPTY_ITEMS: CollectionItem[] = [];
const DEFAULT_OPTIONS: CollectionOptions = { cacheEnabled: false };

export function useCurrentItems() {
  const collectionId = useSessionStore((state) => state.activeCollection?.id);

  return useCollectionStore((state) => (collectionId ? (state.items?.[collectionId] ?? EMPTY_ITEMS) : EMPTY_ITEMS));
}

export function useCurrentCollectionOptions() {
  const collectionId = useSessionStore((state) => state.activeCollection?.id);

  return useCollectionStore(
    (state) =>
      (collectionId
        ? (state.options?.[collectionId] ?? DEFAULT_OPTIONS)
        : DEFAULT_OPTIONS) as CollectionOptions,
  );
}

/** Reactive connection status derived from session store or stored marker. */
export function useConnectionStatus(collection: { id: string; tokenState?: string } | null | undefined) {
  return useSessionStore((state): ConnectionStatus => {
    if (!collection) {
      return 'none';
    }

    const status = state.connectionStatus[collection.id];

    if (status !== undefined) {
      return status;
    }

    return collection.tokenState === 'pending' ? 'pending' : 'none';
  });
}
