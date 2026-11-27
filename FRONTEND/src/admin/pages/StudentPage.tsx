import { useState, type FormEvent } from 'react';
import { isStudentId, normalizeStudentId } from '../../api/auth';
import { Button } from '../../components/ui/Button';
import { adminApi, courseLabel, type StudentLookup } from '../api';
import { formatTime } from '../csv';
import { useAdminStore } from '../store';
import { CARD, ErrorNote, FIELD, MUTED, PageTitle, Table } from '../ui';

export function StudentPage() {
  const semester = useAdminStore((s) => s.semester);
  const handleError = useAdminStore((s) => s.handleError);
  const [input, setInput] = useState('');
  const [result, setResult] = useState<StudentLookup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (!isStudentId(input)) {
      setError('學號格式錯誤，例如 41547002S');
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await adminApi.student(semester, normalizeStudentId(input)));
    } catch (e) {
      setError(handleError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageTitle title="學生查詢" aside={<span className={`text-xs ${MUTED}`}>{semester}</span>} />
      <form onSubmit={search} className="mb-4 flex max-w-md gap-2">
        <input
          className={`${FIELD} min-w-0 flex-1 uppercase placeholder:normal-case`}
          placeholder="學號，例 41547002S"
          aria-label="學號"
          maxLength={9}
          spellCheck={false}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={busy || input.trim() === ''}>
          {busy ? '查詢中…' : '查詢'}
        </Button>
      </form>
      <ErrorNote message={error} />
      {result && (
        <div className="space-y-4">
          <dl className={`${CARD} grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3 px-4 py-3 text-sm`}>
            {[
              ['學號', result.student.studentId],
              ['姓名', result.student.name],
              ['系所', result.student.majorDept],
              ['Email', result.student.email],
              ['最後送出', formatTime(result.lastSubmitAt) || '還沒送出過'],
            ].map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className={`text-xs ${MUTED}`}>{k}</dt>
                <dd className="mt-0.5 truncate font-medium tabular-nums">{v || '—'}</dd>
              </div>
            ))}
          </dl>
          <div>
            <h2 className="mb-2 text-sm font-semibold">持有的課（{result.holdings.length}）</h2>
            <Table
              head={['課程', '系所', '類型']}
              empty="目前沒有持有任何課。"
              rows={result.holdings.map((h) => [
                courseLabel({ code: h.code, serial: h.courseId, name: h.name }),
                h.department || '—',
                h.kind === 'seat' ? '先搶座位' : '抽籤登記',
              ])}
            />
          </div>
        </div>
      )}
    </>
  );
}
