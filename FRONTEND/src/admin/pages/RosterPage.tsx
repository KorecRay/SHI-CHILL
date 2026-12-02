import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { DownloadIcon, SearchIcon } from '../../components/ui/icons';
import { adminApi, courseLabel, PAGE_SIZE, type AdminCourse, type Page, type RosterKind, type RosterRow } from '../api';
import { LotteryDrawPanel } from './LotteryDrawPanel';
import { downloadCsv, formatTime, toCsv } from '../csv';
import { useAdminStore } from '../store';
import { ErrorNote, FIELD, Loading, MUTED, PageTitle, Pager, Table } from '../ui';

const POOL_LABEL = { reserved: '保留名額', general: '一般名額' } as const;
const TITLE: Record<RosterKind, string> = { fcfs: '先搶名單', lottery: '抽籤池' };

/** Header and cells shared by the table and the CSV, so the export matches what is on screen. */
export function rosterColumns(kind: RosterKind) {
  const head = kind === 'fcfs' ? ['學號', '姓名', '系所', '名額類型', '搶到時間'] : ['學號', '姓名', '系所', '登記時間', '抽籤結果'];
  const cells = (r: RosterRow): string[] =>
    kind === 'fcfs'
      ? [r.studentId, r.name, r.majorDept, r.pool ? POOL_LABEL[r.pool] : '', formatTime(r.ts)]
      : [r.studentId, r.name, r.majorDept, formatTime(r.ts), drawLabel(r)];
  return { head, cells };
}

/** Empty before the draw, so the column stays blank rather than claiming a result. */
export const drawLabel = (r: Pick<RosterRow, 'won' | 'reason'>) =>
  r.reason === 'conflict' ? '衝堂讓出' : r.won === null ? '' : r.won ? '中籤' : '未中籤';

function Roster({ kind, course, onBack }: { kind: RosterKind; course: AdminCourse; onBack: () => void }) {
  const semester = useAdminStore((s) => s.semester);
  const handleError = useAdminStore((s) => s.handleError);
  const [page, setPage] = useState<Page<RosterRow> | null>(null);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const columns = rosterColumns(kind);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    adminApi
      .roster(semester, course.courseId, kind, offset)
      .then((p) => live && setPage(p))
      .catch((e: unknown) => live && setError(handleError(e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [semester, course.courseId, kind, offset, handleError]);

  // The whole roster, fetched 10 rows at a time to keep each request small.
  const exportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      const rows: RosterRow[] = [];
      for (let at = 0; ; at += PAGE_SIZE) {
        const p = await adminApi.roster(semester, course.courseId, kind, at);
        rows.push(...p.items);
        if (p.items.length === 0 || at + PAGE_SIZE >= p.total) break;
      }
      downloadCsv(`${TITLE[kind]}_${course.courseId}_${course.name || 'course'}.csv`, toCsv(columns.head, rows.map(columns.cells)));
    } catch (e) {
      setError(handleError(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageTitle
        title={courseLabel(course)}
        aside={
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onBack}>
              返回列表
            </Button>
            <Button onClick={() => void exportCsv()} disabled={exporting || !page || page.total === 0}>
              <DownloadIcon />
              {exporting ? '匯出中…' : '匯出 CSV'}
            </Button>
          </div>
        }
      />
      <p className={`-mt-3 mb-3 text-xs tabular-nums ${MUTED}`}>
        {course.dept || '—'} · {kind === 'fcfs' ? `${course.count} / ${course.capacity || '—'} 人` : `登記 ${course.count} 人`}
      </p>
      <ErrorNote message={error} />
      {!page && loading && <Loading />}
      {page && (
        <>
          <Table
            head={columns.head}
            empty="這門課還沒有人。"
            rows={page.items.map((r) =>
              columns.cells(r).map((c, i) =>
                kind === 'lottery' && i === columns.head.length - 1 && (r.won !== null || r.reason !== null) ? (
                  <span
                    className={
                      r.reason === 'conflict' ? 'text-amber-700 dark:text-amber-400' : r.won ? 'font-medium text-emerald-700 dark:text-emerald-400' : MUTED
                    }
                  >
                    {c}
                  </span>
                ) : (
                  c || '—'
                ),
              ),
            )}
          />
          <Pager offset={page.offset} limit={page.limit || PAGE_SIZE} total={page.total} busy={loading} onPage={setOffset} />
        </>
      )}
    </>
  );
}

export function RosterPage({ kind }: { kind: RosterKind }) {
  const semester = useAdminStore((s) => s.semester);
  const handleError = useAdminStore((s) => s.handleError);
  const [page, setPage] = useState<Page<AdminCourse> | null>(null);
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<AdminCourse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPage(await adminApi.courses(semester, kind, offset));
    } catch (e) {
      setError(handleError(e));
    } finally {
      setLoading(false);
    }
  }, [semester, kind, offset, handleError]);

  useEffect(() => void load(), [load]);
  useEffect(() => {
    setSelected(null);
    setOffset(0);
    setQuery('');
  }, [kind]);

  // The courses API has no search, so this filters the page on screen only.
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = page?.items ?? [];
    return q ? items.filter((c) => [c.code, c.serial, c.courseId, c.name].some((x) => x.toLowerCase().includes(q))) : items;
  }, [page, query]);

  if (selected) return <Roster kind={kind} course={selected} onBack={() => setSelected(null)} />;

  return (
    <>
      <PageTitle title={TITLE[kind]} aside={<span className={`text-xs ${MUTED}`}>{semester}</span>} />
      {kind === 'lottery' && <LotteryDrawPanel onChange={() => void load()} />}
      <div className="mb-3">
        <label className="relative block max-w-sm">
          <SearchIcon className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${MUTED}`} />
          <input className={`${FIELD} w-full pl-9`} placeholder="搜尋課號、開課序號、課名" aria-label="搜尋課程" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <p className={`mt-1 px-1 text-[11px] ${MUTED}`}>只搜尋目前這一頁（每頁 {PAGE_SIZE} 門）。</p>
      </div>
      <ErrorNote message={error} />
      {!page && loading && <Loading />}
      {page && (
        <>
          <Table
            head={['課程', '系所', kind === 'fcfs' ? '已選 / 容量' : '登記人數']}
            empty={query ? '這一頁沒有符合的課。' : '還沒有人選這類課程。'}
            rows={shown.map((c) => [courseLabel(c), c.dept || '—', kind === 'fcfs' ? `${c.count} / ${c.capacity || '—'}` : c.count])}
            onRow={(i) => {
              const c = shown[i];
              if (c) setSelected(c);
            }}
          />
          <Pager offset={page.offset} limit={page.limit || PAGE_SIZE} total={page.total} busy={loading} onPage={setOffset} />
        </>
      )}
    </>
  );
}
