/**
 * 단어 학습 탭의 데이터·순수 로직·localStorage 스토어.
 *
 * 단일 파일 HTML(english-word-trainer.html)에서 옮겨 온 기능이다.
 * 화면(src/components/word-tab.tsx)은 이 모듈만 보고 그린다.
 * 데이터는 scripts/extract-words.mts로 만든 src/lib/data/*.json이다.
 *
 * 저장 키는 EnLearn 전용으로 바꿨다(standalone HTML의
 * english-word-trainer-* 키와 분리). API 키와 무관한 순수 클라이언트 학습이다.
 */
import wordsJson from "./data/words.json";
import patternsJson from "./data/patterns.json";
import { safeSetItem } from "./storage";

export type WordCategory =
  | "basic" | "business" | "tech" | "academic" | "custom"
  | "a1" | "a2" | "b1" | "b2" | "c1";

export interface WordEntry {
  w: string;
  k: string;
  pos: string;
  cat: WordCategory;
  ex?: string;
  exk?: string;
  ipa?: string;
}

export type PatternCategory = "daily" | "business" | "prompt";

export interface PatternEntry {
  cat: PatternCategory;
  p: string;
  ko: string;
  ex: string;
  exk: string;
  note: string;
  fill: string;
  ans: string;
}

export const CAT_LABEL: Record<WordCategory, string> = {
  basic: "기본",
  business: "비즈니스",
  tech: "IT / 기술",
  academic: "학술",
  custom: "내 단어",
  a1: "A1",
  a2: "A2",
  b1: "B1",
  b2: "B2",
  c1: "C1+",
};

export const PATTERN_LABEL: Record<PatternCategory, string> = {
  daily: "일상 회화",
  business: "비즈니스",
  prompt: "프롬프트",
};

export const WORDS: WordEntry[] = wordsJson as WordEntry[];
export const PATTERNS: PatternEntry[] = patternsJson as PatternEntry[];

/** 세션 모드: 단어 세션 / 패턴 세션 / 오늘의 학습 항목(단어+모드 또는 패턴) */
export type WordMode = "flash" | "choice" | "spelling";
export type ChoiceDirection = "en-ko" | "ko-en";
export type PatternMode = "card" | "choice" | "fill";

export type WordStatus = "new" | "learning" | "mastered" | "review";

export interface WordProgress {
  box: number;
  correct: number;
  wrong: number;
  /** 연속 정답 단계 (REVIEW_INTERVALS 인덱스). 오답이면 0으로 초기화. */
  stage?: number;
  /** 다음 복습일 (YYYY-MM-DD). */
  due?: string;
  last?: string;
}

export type WordProgressMap = Record<string, WordProgress>;

/** 복습 간격(일): 정답이면 stage가 올라가며 다음 due를 잡는다. */
export const REVIEW_INTERVALS = [1, 3, 7, 14, 30] as const;

/** 오늘의 학습 구성: 복습 최대 50 + 패턴 3 + 신규 최대 47 */
export const DAILY_REVIEW_MAX = 50;
export const DAILY_PATTERN_COUNT = 3;
export const DAILY_NEW_MAX = 47;

export const PROGRESS_KEY = "enlearn.words.progress-v1";
export const CUSTOM_KEY = "enlearn.words.custom-v1";
export const PATTERN_HISTORY_KEY = "enlearn.words.pattern-history-v1";

export function allWords(custom: WordEntry[] = []): WordEntry[] {
  return [...WORDS, ...custom];
}

export function keyOf(word: string): string {
  return word.toLowerCase();
}

export function getProgress(progress: WordProgressMap, word: string): WordProgress {
  return progress[keyOf(word)] ?? { box: 0, correct: 0, wrong: 0 };
}

export function todayStr(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDaysStr(base: string, days: number): string {
  const d = new Date(`${base}T12:00:00`);
  d.setDate(d.getDate() + days);
  return todayStr(d);
}

/**
 * 정답/오답을 반영해 새 progress 맵을 돌려준다(원본 불변).
 * 정답: box+1(최대 3), stage를 올려 간격에 맞는 due 설정.
 * 오답: box-1(최소 0), stage 초기화, 내일 복습.
 */
export function recordAnswer(
  progress: WordProgressMap,
  word: string,
  ok: boolean,
  today = todayStr(),
): WordProgressMap {
  const k = keyOf(word);
  const prev = progress[k] ?? { box: 0, correct: 0, wrong: 0 };
  const next: WordProgress = { ...prev, last: today };
  if (ok) {
    next.box = Math.min(3, prev.box + 1);
    next.correct = prev.correct + 1;
    next.due = addDaysStr(today, REVIEW_INTERVALS[Math.min(4, prev.stage ?? 0)]);
    next.stage = Math.min(4, (prev.stage ?? 0) + 1);
  } else {
    next.box = Math.max(0, prev.box - 1);
    next.wrong = prev.wrong + 1;
    next.stage = 0;
    next.due = addDaysStr(today, 1);
  }
  return { ...progress, [k]: next };
}

export function statusOf(progress: WordProgressMap, word: string): WordStatus {
  const p = getProgress(progress, word);
  if (p.box >= 3) return "mastered";
  if (p.wrong > 0 && p.box < 3) return "review";
  if (p.box >= 1) return "learning";
  return "new";
}

export const STATUS_LABEL: Record<WordStatus, string> = {
  new: "새 단어",
  learning: "학습 중",
  mastered: "마스터",
  review: "복습 필요",
};

export function shuffle<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function filterWords(
  words: WordEntry[],
  category: "all" | "freq" | WordCategory,
  status: "all" | WordStatus,
  progress: WordProgressMap,
): WordEntry[] {
  return words.filter(
    (x) =>
      (category === "all" ||
        (category === "freq" && ["a1", "a2", "b1", "b2", "c1"].includes(x.cat)) ||
        x.cat === category) &&
      (status === "all" || statusOf(progress, x.w) === status),
  );
}

/** 4지선다 선택지: 정답 + 같은 카테고리 우선으로 3개의 오답. */
export function buildChoiceOptions(
  target: WordEntry,
  words: WordEntry[],
  direction: ChoiceDirection,
  rng: () => number = Math.random,
): string[] {
  const value = (x: WordEntry) => (direction === "en-ko" ? x.k : x.w);
  const pool = words.filter((x) => x.w.toLowerCase() !== target.w.toLowerCase());
  const sameCat = shuffle(pool.filter((x) => x.cat === target.cat), rng);
  const others = shuffle(pool.filter((x) => x.cat !== target.cat), rng);
  const distractors = shuffle([...sameCat, ...others], rng).slice(0, 3).map(value);
  return shuffle([value(target), ...distractors], rng);
}

export function buildPatternChoiceOptions(
  target: PatternEntry,
  rng: () => number = Math.random,
): string[] {
  const pool = PATTERNS.filter((x) => x.p !== target.p);
  const sameCat = shuffle(pool.filter((x) => x.cat === target.cat), rng);
  const others = shuffle(pool.filter((x) => x.cat !== target.cat), rng);
  return shuffle([target.p, ...shuffle([...sameCat, ...others], rng).slice(0, 3).map((x) => x.p)], rng);
}

/** 스펠링 패턴: 공개한 글자 수만큼만 보이고 나머지는 _. */
export function spellingPattern(word: string, revealed: number): string {
  return word.split("").map((ch, i) => (i < revealed ? ch : "_")).join(" ");
}

/** 빈칸 채우기 패턴: 공백은 공백으로, 나머지는 공개 전 _. */
export function patternFillPattern(ans: string, revealed: number): string {
  return ans.split("").map((ch, i) => (i < revealed ? ch : ch === " " ? " " : "_")).join(" ");
}

export interface DailyPlan {
  reviewPool: WordEntry[];
  newWords: WordEntry[];
  patternItems: PatternEntry[];
}

/**
 * 오늘의 학습 구성: due가 오늘 이전/오늘인 복습(최대 50, due·stage 순)
 * + 아직 한 번도 본 적 없는 신규(최대 47) + 가장 오래 전 본 패턴 3개.
 */
export function computeDailyPlan(
  words: WordEntry[],
  progress: WordProgressMap,
  patternHistory: Record<string, string>,
  today = todayStr(),
): DailyPlan {
  const reviewPool = words
    .filter((x) => {
      const p = getProgress(progress, x.w);
      return Boolean(p.last && p.due && p.due <= today) && (p.correct ?? 0) + (p.wrong ?? 0) > 0;
    })
    .sort((a, b) => {
      const pa = getProgress(progress, a.w);
      const pb = getProgress(progress, b.w);
      return (pa.due ?? "").localeCompare(pb.due ?? "") || (pa.stage ?? 0) - (pb.stage ?? 0);
    })
    .slice(0, DAILY_REVIEW_MAX);
  const studied = new Set(
    words
      .filter((x) => {
        const p = getProgress(progress, x.w);
        return (p.correct ?? 0) + (p.wrong ?? 0) > 0;
      })
      .map((x) => x.w.toLowerCase()),
  );
  const newWords = words.filter((x) => !studied.has(x.w.toLowerCase())).slice(0, DAILY_NEW_MAX);
  const patternItems = [...PATTERNS]
    .sort((a, b) => String(patternHistory[a.p] ?? "").localeCompare(String(patternHistory[b.p] ?? "")))
    .slice(0, DAILY_PATTERN_COUNT);
  return { reviewPool, newWords, patternItems };
}

export type DailyItem =
  | { type: "word"; word: WordEntry; mode: WordMode; dir: ChoiceDirection }
  | { type: "pattern"; pattern: PatternEntry };

/** 오늘의 학습 덱: 단어는 복습+신규, 패턴은 1/4·1/2·3/4 지점에 삽입. */
export function buildDailyDeck(plan: DailyPlan, rng: () => number = Math.random): DailyItem[] {
  const pickMode = (): WordMode => ["flash", "spelling", "choice"][Math.floor(rng() * 3)] as WordMode;
  const deck: DailyItem[] = [...plan.reviewPool, ...plan.newWords].map((word) => ({
    type: "word" as const,
    word,
    mode: pickMode(),
    dir: rng() < 0.5 ? ("en-ko" as const) : ("ko-en" as const),
  }));
  const positions = [Math.floor(deck.length / 4), Math.floor(deck.length / 2), Math.floor((deck.length * 3) / 4)];
  plan.patternItems.forEach((pattern, i) => {
    deck.splice(Math.min(positions[i], deck.length), 0, { type: "pattern", pattern });
  });
  return deck;
}

export interface WordStats {
  total: number;
  mastered: number;
  learning: number;
  accuracy: number | null;
}

export function wordStats(words: WordEntry[], progress: WordProgressMap): WordStats {
  let mastered = 0;
  let learning = 0;
  let correct = 0;
  let wrong = 0;
  for (const word of words) {
    const s = statusOf(progress, word.w);
    if (s === "mastered") mastered++;
    if (s === "learning" || s === "review") learning++;
    const p = getProgress(progress, word.w);
    correct += p.correct ?? 0;
    wrong += p.wrong ?? 0;
  }
  return {
    total: words.length,
    mastered,
    learning,
    accuracy: correct + wrong > 0 ? Math.round((correct / (correct + wrong)) * 100) : null,
  };
}

/** 옛 형식(정답 기록은 있는데 last/due가 없는) 항목을 오늘 복습 대상으로 옮긴다. */
export function migrateProgress(progress: WordProgressMap, today = todayStr()): WordProgressMap {
  let changed = false;
  const next: WordProgressMap = {};
  for (const [key, p] of Object.entries(progress)) {
    if ((p.correct ?? 0) + (p.wrong ?? 0) > 0 && !p.last) {
      next[key] = { ...p, last: today, stage: 0, due: today };
      changed = true;
    } else {
      next[key] = p;
    }
  }
  return changed ? next : progress;
}

// ---------------------------------------------------------------------------
// localStorage 스토어 (읽기 실패·형식 오류는 기본값으로 떨어진다)
// ---------------------------------------------------------------------------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function parseProgress(raw: string | null): WordProgressMap {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const out: WordProgressMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!isRecord(value)) continue;
      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
      out[key] = {
        box: Math.max(0, Math.min(3, num(value.box))),
        correct: Math.max(0, num(value.correct)),
        wrong: Math.max(0, num(value.wrong)),
        ...(typeof value.stage === "number" && Number.isFinite(value.stage) ? { stage: Math.max(0, Math.min(4, value.stage)) } : {}),
        ...(typeof value.due === "string" && value.due ? { due: value.due } : {}),
        ...(typeof value.last === "string" && value.last ? { last: value.last } : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

function parseCustom(raw: string | null): WordEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: WordEntry[] = [];
    for (const item of parsed) {
      if (!isRecord(item) || typeof item.w !== "string" || !item.w.trim() || typeof item.k !== "string" || !item.k.trim()) continue;
      if (typeof item.cat !== "string" || !(item.cat in CAT_LABEL)) continue;
      out.push({
        w: item.w.trim(),
        k: item.k.trim(),
        pos: typeof item.pos === "string" ? item.pos : "",
        cat: item.cat as WordCategory,
        ...(typeof item.ex === "string" && item.ex ? { ex: item.ex, exk: typeof item.exk === "string" ? item.exk : "" } : {}),
        ...(typeof item.ipa === "string" && item.ipa ? { ipa: item.ipa } : {}),
      });
    }
    return out;
  } catch {
    return [];
  }
}

function parsePatternHistory(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
    );
  } catch {
    return {};
  }
}

export function loadWordProgress(): WordProgressMap {
  if (typeof window === "undefined") return {};
  return migrateProgress(parseProgress(window.localStorage.getItem(PROGRESS_KEY)));
}

const CHANGE_EVENT = "enlearn:words-changed";

export function saveWordProgress(progress: WordProgressMap): void {
  if (typeof window === "undefined") return;
  safeSetItem(PROGRESS_KEY, JSON.stringify(progress));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function loadCustomWords(): WordEntry[] {
  if (typeof window === "undefined") return [];
  return parseCustom(window.localStorage.getItem(CUSTOM_KEY));
}

export function saveCustomWords(words: WordEntry[]): void {
  if (typeof window === "undefined") return;
  safeSetItem(CUSTOM_KEY, JSON.stringify(words));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function loadPatternHistory(): Record<string, string> {
  if (typeof window === "undefined") return {};
  return parsePatternHistory(window.localStorage.getItem(PATTERN_HISTORY_KEY));
}

export function savePatternHistory(history: Record<string, string>): void {
  if (typeof window === "undefined") return;
  safeSetItem(PATTERN_HISTORY_KEY, JSON.stringify(history));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

// ---------------------------------------------------------------------------
// useSyncExternalStore용 외부 스토어 (설정 화면과 같은 패턴)
// ---------------------------------------------------------------------------

export interface WordStoreSnapshot {
  progress: WordProgressMap;
  custom: WordEntry[];
  patternHistory: Record<string, string>;
}

const EMPTY_SNAPSHOT: WordStoreSnapshot = { progress: {}, custom: [], patternHistory: {} };

let cacheRaw: string | null = null;
let cacheValue: WordStoreSnapshot | null = null;

export function subscribeToWords(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

/** 스냅샷은 값이 바뀔 때만 새 참조를 반환해야 한다 (무한 재렌더 방지). */
export function getWordsSnapshot(): WordStoreSnapshot {
  const raw = [
    window.localStorage.getItem(PROGRESS_KEY),
    window.localStorage.getItem(CUSTOM_KEY),
    window.localStorage.getItem(PATTERN_HISTORY_KEY),
  ].join("\n---\n");
  if (raw !== cacheRaw || cacheValue === null) {
    cacheRaw = raw;
    cacheValue = {
      progress: migrateProgress(parseProgress(window.localStorage.getItem(PROGRESS_KEY))),
      custom: parseCustom(window.localStorage.getItem(CUSTOM_KEY)),
      patternHistory: parsePatternHistory(window.localStorage.getItem(PATTERN_HISTORY_KEY)),
    };
  }
  return cacheValue;
}

/** SSR/하이드레이션 시 사용: 항상 참조가 안정된 빈 스냅샷 */
export function getWordsServerSnapshot(): WordStoreSnapshot {
  return EMPTY_SNAPSHOT;
}
