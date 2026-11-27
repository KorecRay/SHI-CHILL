import { ENROLL_PHASES, type EnrollPhase } from '../domain/enroll';

export const isEnrollPhase = (v: unknown): v is EnrollPhase => ENROLL_PHASES.some((p) => p === v);

/** Admin-facing names; students see PHASE_VIEW's wording instead. */
export const PHASE_NAME: Record<EnrollPhase, string> = {
  closed: '非選課期間',
  phase1: '第一階段',
  lottery: '抽籤期間',
  phase2: '第二階段',
};

export const PHASE_HINT: Record<EnrollPhase, string> = {
  closed: '學生不能送出',
  phase1: '先搶先贏＋通識、體育登記抽籤',
  lottery: '暫停送出，學生畫面顯示抽籤作業中',
  phase2: '全部課程先搶先贏，可加退選',
};
