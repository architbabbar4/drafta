import { useSyncExternalStore } from 'react';
import type { AppState, Store } from './store';
/** Re-render when the store changes. */
export const useStore = (store: Store): AppState => useSyncExternalStore(store.subscribe, store.get, store.get);
