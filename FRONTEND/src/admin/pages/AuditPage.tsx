import { useEffect, useState } from 'react';
import { adminApi, PAGE_SIZE, type AuditEntry, type Page } from '../api';
import { formatTime } from '../csv';
import { isEnrollPhase, PHASE_NAME } from '../phases';
import { useAdminStore } from '../store';
import { ErrorNote, Loading, PageTitle, Pager, Table } from '../ui';

const ACTION_LABEL: Record<string, string> = { set_phase: '切換階段', set_cooldown: '更改冷卻' };

const phaseName = (v: unknown) => (isEnrollPhase(v) ? PHASE_NAME[v] : String(v ?? '—'));
const minutes = (v: unknown) => (v === 0 ? '不限' : typeof v === 'number' ? `${v} 分` : '—');

/** Reads the known actions in words; anything else shows its raw detail. */
export function describeAudit(e: AuditEntry): string {
  const d = e.detail;
  const semester = typeof d.semester === 'string' ? `${d.semester} ` : '';
  if (e.action === 'set_phase') return `${semester}${phaseName(d.from)} → ${phaseName(d.to)}`;
  if (e.action === 'set_cooldown') return `${semester}${minutes(d.fromMinutes)} → ${minutes(d.toMinutes)}`;
  return JSON.stringify(d);
}

export function AuditPage() {
  const handleError = useAdminStore((s) => s.handleError);
  const [page, setPage] = useState<Page<AuditEntry> | null>(null);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setLoading(true);
    adminApi
      .audit(offset)
      .then((p) => live && setPage(p))
      .catch((e: unknown) => live && setError(handleError(e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [offset, handleError]);

  return (
    <>
      <PageTitle title="操作紀錄" />
      <ErrorNote message={error} />
      {!page && loading && <Loading />}
      {page && (
        <>
          <Table
            head={['時間', '管理員', '動作', '內容']}
            empty="還沒有操作紀錄。"
            rows={page.items.map((e) => [formatTime(e.createdAt), e.admin || '—', ACTION_LABEL[e.action] ?? e.action, describeAudit(e)])}
          />
          <Pager offset={page.offset} limit={page.limit || PAGE_SIZE} total={page.total} busy={loading} onPage={setOffset} />
        </>
      )}
    </>
  );
}
