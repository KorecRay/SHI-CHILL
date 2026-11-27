import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { adminApi } from '../api';
import { useAdminStore } from '../store';
import { CARD, ConfirmDialog, ErrorNote, FIELD, Loading, MUTED, PageTitle } from '../ui';

const MAX_MINUTES = 120;

export function SettingsPage() {
  const semester = useAdminStore((s) => s.semester);
  const handleError = useAdminStore((s) => s.handleError);
  const [current, setCurrent] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adminApi
      .overview(semester)
      .then((o) => {
        setCurrent(o.cooldownMinutes);
        setInput(String(o.cooldownMinutes));
      })
      .catch((e: unknown) => setError(handleError(e)));
  }, [semester, handleError]);

  const minutes = Number(input);
  const valid = input.trim() !== '' && Number.isInteger(minutes) && minutes >= 0 && minutes <= MAX_MINUTES;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    if (valid && minutes !== current) setConfirming(true);
  };

  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await adminApi.setCooldown(semester, minutes);
      setCurrent(next);
      setInput(String(next));
      setSaved(true);
    } catch (e) {
      setError(handleError(e));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <>
      <PageTitle title="設定" aside={<span className={`text-xs ${MUTED}`}>{semester}</span>} />
      <ErrorNote message={error} />
      {current === null && !error && <Loading />}
      {current !== null && (
        <form onSubmit={submit} className={`${CARD} max-w-md space-y-3 px-4 py-4`}>
          <div>
            <h2 className="text-sm font-semibold">送出冷卻時間</h2>
            <p className={`mt-0.5 text-xs ${MUTED}`}>每個帳號送出選課後，要等這段時間才能再送出。0 代表不限制。</p>
          </div>
          <label className="flex items-center gap-2">
            <input
              className={`${FIELD} w-24 tabular-nums`}
              type="number"
              min={0}
              max={MAX_MINUTES}
              step={1}
              aria-label="冷卻分鐘"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setSaved(false);
              }}
            />
            <span className="text-sm">分鐘</span>
            <span className={`ml-auto text-xs ${MUTED}`}>目前：{current === 0 ? '不限' : `${current} 分`}</span>
          </label>
          {!valid && <p className="text-xs text-rose-600 dark:text-rose-400">請輸入 0–{MAX_MINUTES} 的整數。</p>}
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" disabled={!valid || minutes === current || busy}>
              儲存
            </Button>
            {saved && <span className="text-xs text-emerald-700 dark:text-emerald-400">已更新</span>}
          </div>
        </form>
      )}
      {confirming && (
        <ConfirmDialog
          title="更改冷卻時間"
          message={`確定把冷卻時間改成${minutes === 0 ? '不限' : ` ${minutes} 分鐘`}？所有學生立即生效。`}
          confirmLabel="確定更改"
          busy={busy}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void apply()}
        />
      )}
    </>
  );
}
