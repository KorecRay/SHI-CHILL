import { configureClient } from '../api/client';
import { useAuthStore } from './authStore';
import { useCatalogStore } from './catalogStore';
import { useScheduleStore } from './scheduleStore';
import { startSyncEngine } from './syncEngine';

export function initStores() {
  configureClient({
    isSignedIn: () => useAuthStore.getState().user !== null,
    onUnauthorized: () => useAuthStore.getState().clearSession(),
  });

  const catalog = useCatalogStore.getState();
  const semester = useScheduleStore.getState().semester;
  catalog.setFilters({ semester });
  void catalog.loadDepts();

  useScheduleStore.subscribe((s, prev) => {
    if (s.semester === prev.semester) return;
    useCatalogStore.setState({ depts: [] });
    useCatalogStore.getState().setFilters({ semester: s.semester, dept: '' });
    void useCatalogStore.getState().loadDepts();
  });

  startSyncEngine();
  void useAuthStore.getState().loadMe();
}
