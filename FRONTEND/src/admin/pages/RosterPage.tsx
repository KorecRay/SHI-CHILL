import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { DownloadIcon, SearchIcon } from '../../components/ui/icons';
import { adminApi, courseLabel, LIST_SIZE, type AdminCourse, type RosterKind, type RosterRow } from '../api';
import { LotteryDrawPanel } from './LotteryDrawPanel';
import { downloadCsv, formatTime, toCsv } from '../csv';
import { useAdminStore } from '../store';
import { ErrorNote, FIELD, Loading, MUTED, PageTitle, Table } from '../ui';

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
  const [rows, setRows] = useState<RosterRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const columns = rosterColumns(kind);
  const seq = useRef(0);

  /** First batch when `after` is null; otherwise appends the next one. */
  const load = useCallback(
    async (after: string | null) => {
      const mine = ++seq.current;
      setLoading(true);
      setError(null);
      try {
        const p = await adminApi.roster(semester, course.courseId, kind, after);
        if (mine !== seq.current) return;
        setRows((prev) => (after && prev ? [...prev, ...p.items] : p.items));
        setTotal(p.total);
        setNext(p.next);
      } catch (e) {
        if (mine === seq.current) setError(handleError(e));
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    },
    [semester, course.courseId, kind, handleError],
  );

  useEffect(() => {
    setRows(null);
    void load(null);
    return () => {
      seq.current++;
    };
  }, [load]);

  // The whole roster, fetched in batches of 50 by cursor; only on request, since it reads every holder.
  const exportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      const rows: RosterRow[] = [];
      for (let after: string | null = null; ; ) {
        const p = await adminApi.roster(semester, course.courseId, kind, after);
        rows.push(...p.items);
        if (!p.next) break;
        after = p.next;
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
            <Button onClick={() => void exportCsv()} disabled={exporting || !rows || total === 0}>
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
      {!rows && loading && <Loading />}
      {rows && (
        <>
          <Table
            head={columns.head}
            empty="這門課還沒有人。"
            rows={rows.map((r) =>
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
          <LoadMore shown={rows.length} total={total} hasMore={next !== null} busy={loading} onMore={() => void load(next)} />
        </>
      )}
    </>
  );
}

/** "Showing N of M" plus a button for the next batch of 50, so nothing is read until it is asked for. */
function LoadMore({ shown, total, hasMore, busy, onMore }: { shown: number; total?: number; hasMore: boolean; busy: boolean; onMore: () => void }) {
  return (
    <div className="mt-3 flex items-center justify-between gap-2">
      <span className={`text-xs tabular-nums ${MUTED}`}>
        已顯示 {shown}
        {total !== undefined ? ` / ${total}` : ''} 筆
      </span>
      {hasMore && (
        <Button variant="ghost" disabled={busy} onClick={onMore}>
          {busy ? '載入中…' : `載入更多（${LIST_SIZE} 筆）`}
        </Button>
      )}
    </div>
  );
}

export function RosterPage({ kind }: { kind: RosterKind }) {
  const semester = useAdminStore((s) => s.semester);
  const handleError = useAdminStore((s) => s.handleError);
  const [courses, setCourses] = useState<AdminCourse[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<AdminCourse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  /** Offset 0 replaces the list; a larger offset appends the next batch of 50. */
  const load = useCallback(
    async (offset: number) => {
      const mine = ++seq.current;
      setLoading(true);
      setError(null);
      try {
        const p = await adminApi.courses(semester, kind, offset);
        if (mine !== seq.current) return;
        setCourses((prev) => (offset > 0 && prev ? [...prev, ...p.items] : p.items));
        setHasMore(p.hasMore);
      } catch (e) {
        if (mine === seq.current) setError(handleError(e));
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    },
    [semester, kind, handleError],
  );

  useEffect(() => {
    setSelected(null);
    setQuery('');
    setCourses(null);
    void load(0);
    return () => {
      seq.current++;
    };
  }, [load]);

  // The courses API has no search, so this filters the courses loaded so far.
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = courses ?? [];
    return q ? items.filter((c) => [c.code, c.serial, c.courseId, c.name].some((x) => x.toLowerCase().includes(q))) : items;
  }, [courses, query]);

  if (selected) return <Roster kind={kind} course={selected} onBack={() => setSelected(null)} />;

  return (
    <>
      <PageTitle title={TITLE[kind]} aside={<span className={`text-xs ${MUTED}`}>{semester}</span>} />
      {kind === 'lottery' && <LotteryDrawPanel onChange={() => void load(0)} />}
      <div className="mb-3">
        <label className="relative block max-w-sm">
          <SearchIcon className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${MUTED}`} />
          <input className={`${FIELD} w-full pl-9`} placeholder="搜尋課號、開課序號、課名" aria-label="搜尋課程" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <p className={`mt-1 px-1 text-[11px] ${MUTED}`}>只搜尋已載入的課程（每次載入 {LIST_SIZE} 門）。</p>
      </div>
      <ErrorNote message={error} />
      {!courses && loading && <Loading />}
      {courses && (
        <>
          <Table
            head={['課程', '系所', kind === 'fcfs' ? '已選 / 容量' : '登記人數']}
            empty={query ? '已載入的課程裡沒有符合的。' : '還沒有人選這類課程。'}
            rows={shown.map((c) => [courseLabel(c), c.dept || '—', kind === 'fcfs' ? `${c.count} / ${c.capacity || '—'}` : c.count])}
            onRow={(i) => {
              const c = shown[i];
              if (c) setSelected(c);
            }}
          />
          <LoadMore shown={courses.length} hasMore={hasMore} busy={loading} onMore={() => void load(courses.length)} />
        </>
      )}
    </>
  );
}
