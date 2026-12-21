"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  CAT_LABEL,
  DAILY_PATTERN_COUNT,
  PATTERN_LABEL,
  shuffle,
  PATTERNS,
  WORDS,
  STATUS_LABEL,
  allWords,
  buildChoiceOptions,
  buildDailyDeck,
  buildPatternChoiceOptions,
  computeDailyPlan,
  filterWords,
  getProgress,
  patternFillPattern,
  recordAnswer,
  saveCustomWords,
  savePatternHistory,
  saveWordProgress,
  spellingPattern,
  statusOf,
  todayStr,
  wordStats,
  type ChoiceDirection,
  type DailyItem,
  type DailyPlan,
  type PatternCategory,
  type PatternEntry,
  type PatternMode,
  type WordCategory,
  type WordEntry,
  type WordMode,
  type WordProgressMap,
  getWordsServerSnapshot,
  getWordsSnapshot,
  subscribeToWords,
  type WordStatus,
} from "@/lib/words";

type SectionId = "daily" | "session" | "patterns" | "words";

const SECTIONS: { id: SectionId; label: string }[] = [
  { id: "daily", label: "오늘의 학습" },
  { id: "session", label: "세션 시작" },
  { id: "patterns", label: "영어 패턴" },
  { id: "words", label: "단어장" },
];

const STATUS_BADGE: Record<WordStatus, string> = {
  new: "bg-slate-100 text-slate-600",
  learning: "bg-amber-100 text-amber-800",
  mastered: "bg-emerald-100 text-emerald-800",
  review: "bg-rose-100 text-rose-700",
};

const inputClass =
  "w-full rounded-xl border border-slate-300 p-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
const selectClass =
  "rounded-xl border border-slate-300 bg-white p-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";

function MetaBar({ position, score, progress }: { position: string; score: string; progress: number }) {
  return (
    <>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${progress}%` }} />
      </div>
      <div className="mt-2 flex justify-between text-xs text-slate-500">
        <span>{position}</span>
        <span>{score}</span>
      </div>
    </>
  );
}

function ExampleBlock({ word }: { word: WordEntry }) {
  if (!word.ex) return null;
  return (
    <p className="mt-2 text-sm leading-relaxed text-slate-500">
      “{word.ex}”
      {word.exk && <span className="block text-slate-400">{word.exk}</span>}
    </p>
  );
}

function WordMeta({ word }: { word: WordEntry }) {
  return (
    <p className="mt-1 text-xs text-slate-400">
      {[word.pos, CAT_LABEL[word.cat]].filter(Boolean).join(" · ")}
      {word.ipa && <> · 발음: {word.ipa}</>}
    </p>
  );
}

// ---------------------------------------------------------------------------
// 플래시카드 (단어 · 패턴 공용 형태)
// ---------------------------------------------------------------------------
function FlashCard({
  front,
  back,
  hint,
  onMark,
}: {
  front: React.ReactNode;
  back: React.ReactNode;
  hint: string;
  onMark: (ok: boolean) => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const [marked, setMarked] = useState(false);
  const toggle = () => setFlipped((v) => !v);
  const mark = (ok: boolean) => {
    if (marked) return;
    setMarked(true);
    onMark(ok);
  };
  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-label="카드 뒤집기"
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        }}
        className="[perspective:1000px] cursor-pointer"
      >
        <div
          className="relative h-56 transition-transform duration-300 [transform-style:preserve-3d]"
          style={{ transform: flipped ? "rotateY(180deg)" : undefined }}
        >
          <div className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm [backface-visibility:hidden]">
            <span className="mb-2 text-xs text-slate-400">{hint}</span>
            {front}
          </div>
          <div className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 text-center shadow-sm [backface-visibility:hidden] [transform:rotateY(180deg)]">
            {back}
          </div>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={() => mark(false)} disabled={marked} className="flex-1 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50">
          모르겠어요
        </button>
        <button type="button" onClick={toggle} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50">
          뒤집기
        </button>
        <button type="button" onClick={() => mark(true)} disabled={marked} className="flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50">
          알고 있어요
        </button>
      </div>
    </div>
  );
}

function WordFlash({ word, progress, onAnswer }: { word: WordEntry; progress: WordProgressMap; onAnswer: (ok: boolean) => void }) {
  const p = getProgress(progress, word.w);
  return (
    <FlashCard
      hint="클릭하면 뜻 보기"
      front={
        <>
          <p className="text-3xl font-extrabold tracking-tight text-slate-900">{word.w}</p>
          <WordMeta word={word} />
          <p className="mt-2 text-xs text-slate-400">연속 정답 {p.box}/3</p>
        </>
      }
      back={
        <>
          <p className="text-2xl font-bold text-slate-800">{word.k}</p>
          <ExampleBlock word={word} />
          <p className="mt-3 text-xs text-slate-400">연속으로 3번 맞히면 마스터</p>
        </>
      }
      onMark={onAnswer}
    />
  );
}

// ---------------------------------------------------------------------------
// 4지선다 / 스펠링 (단어)
// ---------------------------------------------------------------------------
function ChoiceQuestion({
  word,
  direction,
  words,
  onAnswer,
  onNext,
}: {
  word: WordEntry;
  direction: ChoiceDirection;
  words: WordEntry[];
  onAnswer: (ok: boolean) => void;
  onNext: () => void;
}) {
  const prompt = direction === "en-ko" ? word.w : word.k;
  const answer = direction === "en-ko" ? word.k : word.w;
  const options = useMemo(() => buildChoiceOptions(word, words, direction), [word, words, direction]);
  const [picked, setPicked] = useState<string | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const pick = (option: string) => {
    if (picked !== null) return;
    setPicked(option);
    onAnswer(option === answer);
    requestAnimationFrame(() => nextRef.current?.focus());
  };
  return (
    <div>
      <p className="text-xl font-bold text-slate-900">{prompt}</p>
      <p className="mt-1 text-sm text-slate-500">{direction === "en-ko" ? "올바른 한국어 뜻을 고르세요." : "올바른 영어 단어를 고르세요."}</p>
      <div className="mt-4 space-y-2">
        {options.map((option) => {
          const isAnswer = option === answer;
          const cls =
            picked === null
              ? "border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/50"
              : isAnswer
                ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                : option === picked
                  ? "border-rose-400 bg-rose-50 text-rose-700"
                  : "border-slate-200 text-slate-400";
          return (
            <button key={option} type="button" disabled={picked !== null} onClick={() => pick(option)} className={`w-full rounded-xl border px-4 py-3 text-left text-sm font-medium transition disabled:cursor-default ${cls}`}>
              {option}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div role="status" className={`mt-4 rounded-xl p-3 text-sm leading-relaxed ${picked === answer ? "border border-emerald-200 bg-emerald-50 text-emerald-800" : "border border-rose-200 bg-rose-50 text-rose-700"}`}>
          {picked === answer ? "정답입니다. " : `아쉽습니다. 정답은 “${answer}” 입니다. `}
          <strong>{word.w}</strong> - {word.k}
          <ExampleBlock word={word} />
        </div>
      )}
      {picked !== null && (
        <button ref={nextRef} type="button" onClick={onNext} className="mt-4 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700">
          다음 문제
        </button>
      )}
    </div>
  );
}

function SpellingQuestion({ word, onAnswer, onNext }: { word: WordEntry; onAnswer: (ok: boolean) => void; onNext: () => void }) {
  const [input, setInput] = useState("");
  const [revealed, setRevealed] = useState(0);
  const [result, setResult] = useState<{ ok: boolean; submitted: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  const check = () => {
    const submitted = input.trim();
    if (!submitted || result) return;
    const ok = submitted.toLowerCase() === word.w.toLowerCase();
    setResult({ ok, submitted });
    onAnswer(ok);
  };
  return (
    <div>
      <p className="text-xl font-bold text-slate-900">{word.k}</p>
      <p className="mt-1 text-sm text-slate-500">
        뜻만 보고 영어 스펠링을 입력하세요. 품사: {word.pos || "-"} · 카테고리: {CAT_LABEL[word.cat]} · 글자 수: {word.w.length}
      </p>
      <p aria-label="스펠링 패턴" className="mt-4 font-mono text-lg tracking-widest text-slate-700">{spellingPattern(word.w, result ? word.w.length : revealed)}</p>
      <div className="mt-3 flex gap-2">
        <input
          ref={inputRef}
          value={input}
          disabled={Boolean(result)}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") check(); }}
          autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
          placeholder="영어 스펠링 입력"
          aria-label="영어 스펠링 입력"
          className={inputClass}
        />
        <button type="button" disabled={Boolean(result) || revealed >= word.w.length} onClick={() => setRevealed((v) => Math.min(word.w.length, v + 1))} className="shrink-0 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50">
          힌트 보기
        </button>
        <button type="button" disabled={Boolean(result)} onClick={check} className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50">
          확인
        </button>
      </div>
      {result && (
        <div role="status" className={`mt-4 rounded-xl p-3 text-sm leading-relaxed ${result.ok ? "border border-emerald-200 bg-emerald-50 text-emerald-800" : "border border-rose-200 bg-rose-50 text-rose-700"}`}>
          {result.ok ? `스펠링 정확합니다. (힌트 ${revealed}회 사용)` : `아쉽습니다. 정답은 “${word.w}” 입니다. 입력한 스펠링: “${result.submitted}” · 글자 수 ${word.w.length}`}
          <ExampleBlock word={word} />
        </div>
      )}
      {result && (
        <button type="button" onClick={onNext} className="mt-4 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700">
          다음 문제
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 패턴 세션
// ---------------------------------------------------------------------------
function PatternFlash({ pattern, onAnswer }: { pattern: PatternEntry; onAnswer: (ok: boolean) => void }) {
  return (
    <FlashCard
      hint="클릭하면 뜻 보기"
      front={
        <>
          <p className="text-2xl font-extrabold leading-snug text-slate-900">{pattern.p}</p>
          <p className="mt-2 text-xs text-slate-400">{PATTERN_LABEL[pattern.cat]}</p>
        </>
      }
      back={
        <>
          <p className="text-xl font-bold text-slate-800">{pattern.ko}</p>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">“{pattern.ex}”<span className="block text-slate-400">{pattern.exk}</span></p>
          <p className="mt-2 text-xs text-slate-400">{pattern.note}</p>
        </>
      }
      onMark={onAnswer}
    />
  );
}

function PatternChoice({ pattern, onAnswer, onNext }: { pattern: PatternEntry; onAnswer: (ok: boolean) => void; onNext: () => void }) {
  const options = useMemo(() => buildPatternChoiceOptions(pattern), [pattern]);
  const [picked, setPicked] = useState<string | null>(null);
  const pick = (option: string) => {
    if (picked !== null) return;
    setPicked(option);
    onAnswer(option === pattern.p);
  };
  return (
    <div>
      <p className="text-xl font-bold text-slate-900">{pattern.ko}</p>
      <p className="mt-1 text-sm text-slate-500">{PATTERN_LABEL[pattern.cat]} · 이 뜻에 맞는 영어 패턴을 고르세요.</p>
      <div className="mt-4 space-y-2">
        {options.map((option) => {
          const isAnswer = option === pattern.p;
          const cls = picked === null ? "border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/50" : isAnswer ? "border-emerald-500 bg-emerald-50 text-emerald-800" : option === picked ? "border-rose-400 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-400";
          return (
            <button key={option} type="button" disabled={picked !== null} onClick={() => pick(option)} className={`w-full rounded-xl border px-4 py-3 text-left text-sm font-medium transition disabled:cursor-default ${cls}`}>{option}</button>
          );
        })}
      </div>
      {picked !== null && (
        <div role="status" className={`mt-4 rounded-xl p-3 text-sm leading-relaxed ${picked === pattern.p ? "border border-emerald-200 bg-emerald-50 text-emerald-800" : "border border-rose-200 bg-rose-50 text-rose-700"}`}>
          {picked === pattern.p ? "정답입니다. " : `아쉽습니다. 정답은 “${pattern.p}” 입니다. `}
          <span className="block">“{pattern.ex}” — {pattern.exk}</span>
          <span className="mt-1 block text-slate-500">{pattern.note}</span>
        </div>
      )}
      {picked !== null && (
        <button type="button" onClick={onNext} className="mt-4 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700">
          다음 패턴
        </button>
      )}
    </div>
  );
}

function PatternFill({ pattern, onAnswer, onNext }: { pattern: PatternEntry; onAnswer: (ok: boolean) => void; onNext: () => void }) {
  const [input, setInput] = useState("");
  const [revealed, setRevealed] = useState(0);
  const [result, setResult] = useState<{ ok: boolean; submitted: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  const check = () => {
    const submitted = input.trim();
    if (!submitted || result) return;
    const ok = submitted.toLowerCase() === pattern.ans.toLowerCase();
    setResult({ ok, submitted });
    onAnswer(ok);
  };
  return (
    <div>
      <p className="text-xl font-bold text-slate-900">{pattern.fill}</p>
      <p className="mt-1 text-sm text-slate-500">{PATTERN_LABEL[pattern.cat]} · 빈칸에 들어갈 영어 단어 또는 표현을 입력하세요. (정답 글자 수: {pattern.ans.length})</p>
      <p aria-label="빈칸 정답 패턴" className="mt-4 font-mono text-lg tracking-widest text-slate-700">{patternFillPattern(pattern.ans, result ? pattern.ans.length : revealed)}</p>
      <div className="mt-3 flex gap-2">
        <input ref={inputRef} value={input} disabled={Boolean(result)} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") check(); }} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="빈칸에 들어갈 표현 입력" aria-label="빈칸에 들어갈 표현 입력" className={inputClass} />
        <button type="button" disabled={Boolean(result) || revealed >= pattern.ans.length} onClick={() => setRevealed((v) => Math.min(pattern.ans.length, v + 1))} className="shrink-0 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50">힌트 보기</button>
        <button type="button" disabled={Boolean(result)} onClick={check} className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50">확인</button>
      </div>
      {result && (
        <div role="status" className={`mt-4 rounded-xl p-3 text-sm leading-relaxed ${result.ok ? "border border-emerald-200 bg-emerald-50 text-emerald-800" : "border border-rose-200 bg-rose-50 text-rose-700"}`}>
          {result.ok ? `정답입니다. “${pattern.ans}” (힌트 ${revealed}회 사용)` : `아쉽습니다. 정답은 “${pattern.ans}” 입니다. 입력한 답: “${result.submitted}”`}
          <span className="mt-1 block">“{pattern.ex}” — {pattern.exk}</span>
          <span className="mt-1 block text-slate-500">{pattern.note}</span>
        </div>
      )}
      {result && (
        <button type="button" onClick={onNext} className="mt-4 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700">
          다음 패턴
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 탭 본체
// ---------------------------------------------------------------------------
export default function WordTab() {
  const [section, setSection] = useState<SectionId>("daily");
  const snapshot = useSyncExternalStore(subscribeToWords, getWordsSnapshot, getWordsServerSnapshot);
  const progress = snapshot.progress;
  const custom = snapshot.custom;
  const patternHistory = snapshot.patternHistory;

  const words = useMemo(() => allWords(custom), [custom]);
  const stats = useMemo(() => wordStats(words, progress), [words, progress]);
  const buildDeckFor = (spec: typeof deckSpec, all: WordEntry[], prog: WordProgressMap) =>
    spec.single ? [spec.single] : spec.shuffle ? shuffle(filterWords(all, spec.category, spec.status, prog)) : filterWords(all, spec.category, spec.status, prog);

  const applyRecord = (word: string, ok: boolean) => {
    saveWordProgress(recordAnswer(progress, word, ok));
  };

  // --- 단어 세션: 필터 변경은 이벤트 핸들러에서 덱을 직접 다시 만든다. ---
  const [deckSpec, setDeckSpec] = useState<{ category: "all" | "freq" | WordCategory; status: "all" | WordStatus; shuffle: boolean; single: WordEntry | null }>({ category: "all", status: "all", shuffle: true, single: null });
  const [deck, setDeck] = useState<WordEntry[]>(() => WORDS);
  const [idx, setIdx] = useState(0);
  const [sessionScore, setSessionScore] = useState({ correct: 0, total: 0 });
  const restartSession = (patch: Partial<typeof deckSpec> = {}) => {
    const next = { ...deckSpec, ...patch };
    setDeckSpec(next);
    setDeck(buildDeckFor(next, words, progress));
    setIdx(0);
    setSessionScore({ correct: 0, total: 0 });
  };
  // 첫 클라이언트 스냅샷이 오면(서버 빈 스냅샷이 아닐 때) 필터·진행도를 반영해 덱을 한 번 만든다.
  // 이후 덱 변경은 전부 이벤트 핸들러에서 직접 한다(효과 없음).
  const deckBuiltRef = useRef(false);
  useEffect(() => {
    if (deckBuiltRef.current || snapshot === getWordsServerSnapshot()) return;
    deckBuiltRef.current = true;
    setDeck(buildDeckFor(deckSpec, words, progress));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot]);

  const [mode, setMode] = useState<WordMode>("flash");
  const [direction, setDirection] = useState<ChoiceDirection>("en-ko");

  const answerSession = (word: WordEntry, ok: boolean) => {
    applyRecord(word.w, ok);
    setSessionScore((s) => ({ correct: s.correct + (ok ? 1 : 0), total: s.total + 1 }));
  };
  const nextSession = () => setIdx((i) => i + 1);

  // --- 패턴 세션 ---
  const [patternSpec, setPatternSpec] = useState<{ cat: "all" | PatternCategory; seed: number }>({ cat: "all", seed: 0 });
  const [pDeck, setPDeck] = useState<PatternEntry[]>(() => PATTERNS);
  const restartPattern = (cat: typeof patternSpec.cat = patternSpec.cat) => {
    setPatternSpec((s) => ({ ...s, cat, seed: s.seed + 1 }));
    setPDeck(shuffle(PATTERNS.filter((x) => cat === "all" || x.cat === cat)));
    setPIdx(0);
    setPScore({ correct: 0, total: 0 });
  };
  const [pIdx, setPIdx] = useState(0);
  const [pScore, setPScore] = useState({ correct: 0, total: 0 });
  const [patternMode, setPatternMode] = useState<PatternMode>("card");
  const answerPattern = (ok: boolean) => setPScore((s) => ({ correct: s.correct + (ok ? 1 : 0), total: s.total + 1 }));
  const nextPattern = () => setPIdx((i) => i + 1);

  // --- 오늘의 학습 ---
  // 오늘 날짜를 쓴다 — prerender에서는 Date를 읽을 수 없으므로 효과에서 계산한다.
  const [plan, setPlan] = useState<DailyPlan | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 오늘 날짜 기반 외부 계산 동기화
    setPlan(computeDailyPlan(words, progress, patternHistory));
  }, [words, progress, patternHistory]);
  const [dailyDeck, setDailyDeck] = useState<DailyItem[]>([]);
  const [dailyIdx, setDailyIdx] = useState(0);
  const [dailyScore, setDailyScore] = useState({ correct: 0, total: 0 });
  const [dailyStarted, setDailyStarted] = useState(false);
  const startDaily = () => {
    if (!plan) return;
    setDailyDeck(buildDailyDeck(plan));
    setDailyIdx(0);
    setDailyScore({ correct: 0, total: 0 });
    setDailyStarted(true);
  };
  const answerDaily = (ok: boolean, word?: WordEntry, pattern?: PatternEntry) => {
    if (word) applyRecord(word.w, ok);
    if (pattern) savePatternHistory({ ...patternHistory, [pattern.p]: todayStr() });
    setDailyScore((s) => ({ correct: s.correct + (ok ? 1 : 0), total: s.total + 1 }));
  };
  const nextDaily = () => setDailyIdx((i) => i + 1);

  // --- 단어장 ---
  const [query, setQuery] = useState("");
  const filteredWords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return words.filter((x) => !q || x.w.toLowerCase().includes(q) || x.k.toLowerCase().includes(q));
  }, [words, query]);
  const listed = filteredWords.slice(0, 200);
  const studySingle = (word: WordEntry) => {
    restartSession({ single: word });
    setMode("flash");
    setSection("session");
  };
  const deleteCustom = (word: string) => saveCustomWords(custom.filter((c) => c.w.toLowerCase() !== word.toLowerCase()));

  // --- 내 단어 추가 ---
  const [form, setForm] = useState({ w: "", k: "", pos: "", cat: "custom" as WordCategory, ex: "", exk: "" });
  const [formError, setFormError] = useState<string | null>(null);
  const addCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const w = form.w.trim();
    const k = form.k.trim();
    if (!w || !k) return;
    if (words.some((x) => x.w.toLowerCase() === w.toLowerCase())) {
      setFormError("이미 있는 단어입니다.");
      return;
    }
    setFormError(null);
    saveCustomWords([...custom, { w, k, pos: form.pos.trim(), cat: form.cat, ...(form.ex.trim() ? { ex: form.ex.trim(), exk: form.exk.trim() } : {}) }]);
    setForm({ w: "", k: "", pos: "", cat: "custom", ex: "", exk: "" });
  };

  const resetProgress = () => {
    if (!window.confirm("모든 학습 기록을 초기화할까요? 내 단어는 유지됩니다.")) return;
    saveWordProgress({});
    restartSession({ single: null });
  };

  const currentWord = deck[idx];
  const currentPattern = pDeck[pIdx];
  const currentDaily = dailyDeck[dailyIdx];
  const dailyTotal = plan ? plan.reviewPool.length + DAILY_PATTERN_COUNT + plan.newWords.length : 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { value: String(stats.total), label: "전체 단어" },
          { value: String(stats.mastered), label: "마스터한 단어" },
          { value: String(stats.learning), label: "학습 중" },
          { value: stats.accuracy === null ? "-" : `${stats.accuracy}%`, label: "전체 정답률" },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-sm">
            <p className="text-xl font-extrabold text-slate-900">{s.value}</p>
            <p className="mt-0.5 text-xs text-slate-500">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">내장 단어 3,000개와 영어 패턴 120개. 진행 상황은 이 브라우저에만 저장됩니다.</p>
        <button type="button" onClick={resetProgress} className="shrink-0 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">
          학습 기록 초기화
        </button>
      </div>

      <nav role="tablist" aria-label="단어 학습 영역" className="flex gap-1 rounded-xl bg-slate-100 p-1">
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={section === s.id} onClick={() => setSection(s.id)} className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${section === s.id ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
            {s.label}
          </button>
        ))}
      </nav>

      {section === "daily" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-1 text-base font-bold text-slate-800">오늘의 학습</h2>
          <p className="mb-4 text-xs leading-relaxed text-slate-500">
            하루 최대 100개: 복습 최대 50개(1일 → 3일 → 7일 → 14일 → 30일 주기) + 패턴 3개 + 신규 47개. 단어는 플래시카드, 뜻 보고 스펠링, 4지선다가 섞여 나옵니다. 처음 학습이면 복습이 없어 50개만 표시됩니다.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={startDaily} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700">
              오늘의 학습 시작
            </button>
            <p role="status" className="text-sm text-slate-500">{plan ? `복습 ${plan.reviewPool.length}개 · 패턴 ${DAILY_PATTERN_COUNT}개 · 신규 ${plan.newWords.length}개 · 총 ${dailyTotal}개` : "준비 중..."}</p>
          </div>
          {dailyStarted && (
            <div className="mt-4">
              <MetaBar position={dailyDeck.length ? `${Math.min(dailyIdx + 1, dailyDeck.length)} / ${dailyDeck.length}` : "0 / 0"} score={`세션 ${dailyScore.correct} 정답 / ${dailyScore.total} 문제`} progress={dailyDeck.length ? Math.round((dailyIdx / dailyDeck.length) * 100) : 0} />
              <div className="mt-4">
                {!dailyDeck.length ? (
                  <p className="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">오늘 학습할 항목이 없습니다.</p>
                ) : dailyIdx >= dailyDeck.length ? (
                  <div className="rounded-xl bg-slate-50 p-6 text-center">
                    <p className="text-2xl font-extrabold text-slate-900">{dailyScore.correct} / {dailyScore.total}</p>
                    <p className="mt-1 text-sm text-slate-500">오늘의 학습을 마쳤습니다. ({dailyScore.total ? Math.round((dailyScore.correct / dailyScore.total) * 100) : 0}% 정답)</p>
                    <button type="button" onClick={startDaily} className="mt-4 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700">오늘의 학습 다시 시작</button>
                  </div>
                ) : currentDaily?.type === "pattern" ? (
                  <PatternFlash key={dailyIdx} pattern={currentDaily.pattern} onAnswer={(ok) => { answerDaily(ok, undefined, currentDaily.pattern); nextDaily(); }} />
                ) : currentDaily?.mode === "choice" ? (
                  <ChoiceQuestion key={dailyIdx} word={currentDaily.word} direction={currentDaily.dir} words={words} onAnswer={(ok) => answerDaily(ok, currentDaily.word)} onNext={nextDaily} />
                ) : currentDaily?.mode === "spelling" ? (
                  <SpellingQuestion key={dailyIdx} word={currentDaily.word} onAnswer={(ok) => answerDaily(ok, currentDaily.word)} onNext={nextDaily} />
                ) : currentDaily ? (
                  <WordFlash key={dailyIdx} word={currentDaily.word} progress={progress} onAnswer={(ok) => { answerDaily(ok, currentDaily.word); nextDaily(); }} />
                ) : null}
              </div>
            </div>
          )}
        </section>
      )}

      {section === "session" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-base font-bold text-slate-800">학습하기</h2>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="카테고리" value={deckSpec.single ? "single" : deckSpec.category} onChange={(e) => restartSession({ single: null, category: e.target.value as typeof deckSpec.category })} className={selectClass}>
              <option value="all">모든 카테고리</option>
              <option value="basic">기본</option>
              <option value="business">비즈니스</option>
              <option value="tech">IT / 기술</option>
              <option value="academic">학술</option>
              <option value="custom">내 단어</option>
              <option value="freq">추천 단어 (A1-C1)</option>
              <option value="a1">A1</option>
              <option value="a2">A2</option>
              <option value="b1">B1</option>
              <option value="b2">B2</option>
              <option value="c1">C1+</option>
            </select>
            <select aria-label="상태" value={deckSpec.status} onChange={(e) => restartSession({ status: e.target.value as typeof deckSpec.status })} className={selectClass}>
              <option value="all">모든 상태</option>
              <option value="new">새 단어</option>
              <option value="learning">학습 중</option>
              <option value="mastered">마스터</option>
              <option value="review">복습 필요</option>
            </select>
            <label className="flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={deckSpec.shuffle} onChange={(e) => restartSession({ shuffle: e.target.checked })} /> 섞기</label>
            <button type="button" onClick={() => restartSession()} className="ml-auto rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700">새 세션 시작</button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 p-1">
            {(["flash", "choice", "spelling"] as WordMode[]).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${mode === m ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
                {m === "flash" ? "플래시카드" : m === "choice" ? "4지선다 퀴즈" : "뜻 보고 스펠링"}
              </button>
            ))}
            <label className="flex items-center gap-2 px-3 text-xs text-slate-500">
              퀴즈 방향:
              <select aria-label="퀴즈 방향" value={direction} onChange={(e) => setDirection(e.target.value as ChoiceDirection)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-indigo-500">
                <option value="en-ko">영어 → 한국어</option>
                <option value="ko-en">한국어 → 영어</option>
              </select>
            </label>
          </div>
          <div className="mt-4">
            <MetaBar position={deck.length ? `${Math.min(idx + 1, deck.length)} / ${deck.length}` : "0 / 0"} score={`세션 ${sessionScore.correct} 정답 / ${sessionScore.total} 문제`} progress={deck.length ? Math.round((idx / deck.length) * 100) : 0} />
          </div>
          <div className="mt-4">
            {!deck.length ? (
              <p className="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">조건에 맞는 단어가 없습니다.<br />필터를 바꾸거나 새 단어를 추가해 보세요.</p>
            ) : idx >= deck.length ? (
              <div className="rounded-xl bg-slate-50 p-6 text-center">
                <p className="text-2xl font-extrabold text-slate-900">{sessionScore.correct} / {sessionScore.total}</p>
                <p className="mt-1 text-sm text-slate-500">{sessionScore.total ? Math.round((sessionScore.correct / sessionScore.total) * 100) : 0}% 맞혔습니다. 수고했어요.</p>
                <button type="button" onClick={() => restartSession()} className="mt-4 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700">다시 학습하기</button>
              </div>
            ) : mode === "flash" ? (
              <WordFlash key={idx} word={currentWord!} progress={progress} onAnswer={(ok) => { answerSession(currentWord!, ok); nextSession(); }} />
            ) : mode === "choice" ? (
              <ChoiceQuestion key={idx} word={currentWord!} direction={direction} words={words} onAnswer={(ok) => answerSession(currentWord!, ok)} onNext={nextSession} />
            ) : (
              <SpellingQuestion key={idx} word={currentWord!} onAnswer={(ok) => answerSession(currentWord!, ok)} onNext={nextSession} />
            )}
          </div>
        </section>
      )}

      {section === "patterns" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-1 text-base font-bold text-slate-800">영어 패턴 학습</h2>
          <p className="mb-4 text-xs leading-relaxed text-slate-500">일상 회화, 비즈니스, 프롬프트에서 자주 쓰는 표현을 카드, 4지선다, 빈칸 채우기로 익히세요.</p>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="패턴 카테고리" value={patternSpec.cat} onChange={(e) => restartPattern(e.target.value as typeof patternSpec.cat)} className={selectClass}>
              <option value="all">모든 카테고리</option>
              <option value="daily">일상 회화</option>
              <option value="business">비즈니스</option>
              <option value="prompt">프롬프트</option>
            </select>
            <button type="button" onClick={() => restartPattern()} className="ml-auto rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700">새 세션 시작</button>
          </div>
          <div className="mt-4 flex gap-1 rounded-xl bg-slate-100 p-1">
            {(["card", "choice", "fill"] as PatternMode[]).map((m) => (
              <button key={m} type="button" onClick={() => setPatternMode(m)} aria-pressed={patternMode === m} className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${patternMode === m ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
                {m === "card" ? "패턴 카드" : m === "choice" ? "4지선다 퀴즈" : "빈칸 채우기"}
              </button>
            ))}
          </div>
          <div className="mt-4">
            <MetaBar position={pDeck.length ? `${Math.min(pIdx + 1, pDeck.length)} / ${pDeck.length}` : "0 / 0"} score={`세션 ${pScore.correct} 정답 / ${pScore.total} 문제`} progress={pDeck.length ? Math.round((pIdx / pDeck.length) * 100) : 0} />
          </div>
          <div className="mt-4">
            {!pDeck.length ? (
              <p className="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">조건에 맞는 패턴이 없습니다.</p>
            ) : pIdx >= pDeck.length ? (
              <div className="rounded-xl bg-slate-50 p-6 text-center">
                <p className="text-2xl font-extrabold text-slate-900">{pScore.correct} / {pScore.total}</p>
                <p className="mt-1 text-sm text-slate-500">{pScore.total ? Math.round((pScore.correct / pScore.total) * 100) : 0}% 맞혔습니다. 패턴은 예문을 소리 내어 읽어 보세요.</p>
              </div>
            ) : patternMode === "card" ? (
              <PatternFlash key={pIdx} pattern={currentPattern!} onAnswer={(ok) => { answerPattern(ok); nextPattern(); }} />
            ) : patternMode === "choice" ? (
              <PatternChoice key={pIdx} pattern={currentPattern!} onAnswer={answerPattern} onNext={nextPattern} />
            ) : (
              <PatternFill key={pIdx} pattern={currentPattern!} onAnswer={answerPattern} onNext={nextPattern} />
            )}
          </div>
        </section>
      )}

      {section === "words" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-base font-bold text-slate-800">단어장</h2>
          <input value={query} onChange={(e) => setQuery(e.target.value)} type="search" placeholder="영어 또는 한국어 검색" aria-label="단어 검색" className={inputClass} />
          <div className="mt-4 max-h-[560px] overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50">
                <tr className="text-left text-slate-500"><th className="px-3 py-2 font-medium">영어</th><th className="px-3 py-2 font-medium">한국어</th><th className="px-3 py-2 font-medium">상태</th><th className="px-3 py-2" /></tr>
              </thead>
              <tbody>
                {listed.map((x) => {
                  const s = statusOf(progress, x.w);
                  const isCustom = custom.some((c) => c.w.toLowerCase() === x.w.toLowerCase());
                  return (
                    <tr key={x.w.toLowerCase()} className="border-t border-slate-100">
                      <td className="px-3 py-2"><span className="font-semibold text-slate-800">{x.w}</span><span className="block text-xs text-slate-400">{[x.pos, CAT_LABEL[x.cat]].filter(Boolean).join(" · ")}</span></td>
                      <td className="px-3 py-2 text-slate-600">{x.k}</td>
                      <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[s]}`}>{STATUS_LABEL[s]}</span></td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        <button type="button" onClick={() => studySingle(x)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50">학습</button>
                        {isCustom && <button type="button" onClick={() => deleteCustom(x.w)} className="ml-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 transition hover:bg-rose-50">삭제</button>}
                      </td>
                    </tr>
                  );
                })}
                {!listed.length && <tr><td colSpan={4} className="px-3 py-6 text-center text-sm text-slate-400">검색 결과가 없습니다.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-400">검색 결과 {filteredWords.length}개 중 처음 200개만 표시합니다.</p>

          <h3 className="mt-6 mb-3 text-sm font-bold text-slate-800">내 단어 추가</h3>
          <form onSubmit={addCustom} className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">영어<input value={form.w} onChange={(e) => setForm({ ...form, w: e.target.value })} required placeholder="abandon" className={`mt-1 ${inputClass}`} /></label>
            <label className="block text-sm font-medium text-slate-700">한국어<input value={form.k} onChange={(e) => setForm({ ...form, k: e.target.value })} required placeholder="버리다" className={`mt-1 ${inputClass}`} /></label>
            <label className="block text-sm font-medium text-slate-700">품사<input value={form.pos} onChange={(e) => setForm({ ...form, pos: e.target.value })} placeholder="동사" className={`mt-1 ${inputClass}`} /></label>
            <label className="block text-sm font-medium text-slate-700">카테고리
              <select value={form.cat} onChange={(e) => setForm({ ...form, cat: e.target.value as WordCategory })} className={`mt-1 ${selectClass} w-full`}>
                <option value="basic">기본</option>
                <option value="business">비즈니스</option>
                <option value="tech">IT / 기술</option>
                <option value="academic">학술</option>
                <option value="custom">내 단어</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700 sm:col-span-2">예문 (영어)<input value={form.ex} onChange={(e) => setForm({ ...form, ex: e.target.value })} placeholder="He decided to abandon the project." className={`mt-1 ${inputClass}`} /></label>
            <label className="block text-sm font-medium text-slate-700 sm:col-span-2">예문 뜻 (한국어)<input value={form.exk} onChange={(e) => setForm({ ...form, exk: e.target.value })} placeholder="그는 프로젝트를 포기하기로 했다." className={`mt-1 ${inputClass}`} /></label>
            {formError && <p role="alert" className="text-sm text-rose-600 sm:col-span-2">{formError}</p>}
            <button type="submit" className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 sm:col-span-2">단어 추가</button>
          </form>
          <p className="mt-4 text-xs leading-relaxed text-slate-400">추천 단어는 Oxford 3000 목록과 open-english-korean-dict(CC-BY-SA 4.0)의 한국어 뜻을 사용했습니다. 내 단어를 추가하면 단어장에 함께 표시됩니다.</p>
        </section>
      )}
    </div>
  );
}
