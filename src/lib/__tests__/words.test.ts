import { describe, expect, it } from "vitest";
import {
  PATTERNS,
  WORDS,
  buildChoiceOptions,
  buildDailyDeck,
  computeDailyPlan,
  filterWords,
  migrateProgress,
  patternFillPattern,
  recordAnswer,
  spellingPattern,
  statusOf,
  wordStats,
  type WordEntry,
  type WordProgressMap,
} from "../words";

const sample: WordEntry = { w: "abandon", k: "버리다", pos: "동사", cat: "basic", ipa: "/ʌbˈændʌn/" };
const rng = () => 0.42;

describe("내장 데이터", () => {
  it("단어 3000개·패턴 120개, 단어는 소문자로 중복이 없다", () => {
    expect(WORDS).toHaveLength(3000);
    expect(PATTERNS).toHaveLength(120);
    expect(new Set(WORDS.map((x) => x.w.toLowerCase())).size).toBe(3000);
    for (const word of WORDS) {
      expect(word.w.trim()).toBeTruthy();
      expect(word.k.trim()).toBeTruthy();
      expect(word.cat).toBeTruthy();
    }
    for (const pattern of PATTERNS) {
      expect(pattern.p.trim()).toBeTruthy();
      expect(pattern.ans).toBeTruthy();
      expect(pattern.fill).toContain("____");
    }
  });
});

describe("recordAnswer", () => {
  it("정답이면 box가 올라가고 stage에 맞는 due가 잡힌다", () => {
    const first = recordAnswer({}, "abandon", true, "2026-12-21");
    expect(first.abandon).toMatchObject({ box: 1, correct: 1, wrong: 0, stage: 1, due: "2026-12-22", last: "2026-12-21" });
    const second = recordAnswer(first, "Abandon", true, "2026-12-22");
    expect(second.abandon).toMatchObject({ box: 2, stage: 2, due: "2026-12-25" }); // 3일 간격
  });

  it("box는 3에서 멈추고 stage도 4에서 멈춘다", () => {
    let progress: WordProgressMap = {};
    for (let i = 0; i < 6; i++) progress = recordAnswer(progress, "abandon", true, "2026-12-21");
    expect(progress.abandon).toMatchObject({ box: 3, stage: 4 });
  });

  it("오답이면 box가 내려가고 stage가 초기화돼 내일 복습한다", () => {
    const started = recordAnswer({}, "abandon", true, "2026-12-21");
    const failed = recordAnswer(started, "abandon", false, "2026-12-22");
    expect(failed.abandon).toMatchObject({ box: 0, wrong: 1, stage: 0, due: "2026-12-23" });
  });

  it("원본 맵은 바꾸지 않는다", () => {
    const before = {};
    recordAnswer(before, "abandon", true, "2026-12-21");
    expect(before).toEqual({});
  });
});

describe("statusOf", () => {
  it("box·오답 이력으로 새 단어/학습 중/마스터/복습 필요를 나눈다", () => {
    expect(statusOf({}, "abandon")).toBe("new");
    expect(statusOf({ abandon: { box: 1, correct: 1, wrong: 0 } }, "abandon")).toBe("learning");
    expect(statusOf({ abandon: { box: 3, correct: 3, wrong: 0 } }, "abandon")).toBe("mastered");
    expect(statusOf({ abandon: { box: 1, correct: 1, wrong: 1 } }, "abandon")).toBe("review");
  });
});

describe("buildChoiceOptions", () => {
  it("정답 포함 4개, 오답은 정답 단어와 다르다", () => {
    const options = buildChoiceOptions(sample, WORDS, "en-ko", rng);
    expect(options).toHaveLength(4);
    expect(options).toContain("버리다");
    expect(new Set(options).size).toBe(4);
  });

  it("ko-en 방향이면 정답이 영어 단어다", () => {
    expect(buildChoiceOptions(sample, WORDS, "ko-en", rng)).toContain("abandon");
  });
});

describe("패턴 표시 헬퍼", () => {
  it("공개한 글자 수만큼만 보인다", () => {
    expect(spellingPattern("abandon", 2)).toBe("a b _ _ _ _ _");
    expect(patternFillPattern("open the door", 6)).toBe("o p e n   t _ _   _ _ _ _");
  });
});

describe("computeDailyPlan", () => {
  const words: WordEntry[] = [
    { w: "due", k: "due", pos: "", cat: "basic" },
    { w: "future", k: "future", pos: "", cat: "basic" },
    { w: "fresh", k: "fresh", pos: "", cat: "basic" },
  ];
  it("due가 된 복습만 고르고, 본 적 없는 단어를 신규로 잡는다", () => {
    const plan = computeDailyPlan(words, {
      due: { box: 1, correct: 1, wrong: 0, last: "2026-12-20", due: "2026-12-21", stage: 1 },
      future: { box: 1, correct: 1, wrong: 0, last: "2026-12-20", due: "2026-12-30", stage: 1 },
    }, {}, "2026-12-21");
    expect(plan.reviewPool.map((x) => x.w)).toEqual(["due"]);
    expect(plan.newWords.map((x) => x.w)).toEqual(["fresh"]);
    expect(plan.patternItems).toHaveLength(3);
  });

  it("덱은 단어 뒤에 패턴을 1/4·1/2·3/4 지점에 넣는다", () => {
    const plan = computeDailyPlan(words, {}, {}, "2026-12-21");
    const deck = buildDailyDeck(plan, () => 0);
    expect(deck).toHaveLength(3 + 3);
    expect(deck.filter((d) => d.type === "pattern")).toHaveLength(3);
    expect(deck[0].type).toBe("pattern");
  });
});

describe("filterWords / wordStats / migrateProgress", () => {
  it("freq 카테고리는 A1~C1만, 상태 필터는 statusOf를 따른다", () => {
    const words: WordEntry[] = [
      { w: "basic", k: "기본", pos: "", cat: "basic" },
      { w: "freq", k: "빈도", pos: "", cat: "a1" },
    ];
    expect(filterWords(words, "freq", "all", {}).map((x) => x.w)).toEqual(["freq"]);
    expect(filterWords(words, "all", "new", { basic: { box: 1, correct: 1, wrong: 0 } }).map((x) => x.w)).toEqual(["freq"]);
  });

  it("통계는 마스터·학습 중·정답률을 센다", () => {
    const stats = wordStats(
      [{ w: "a", k: "a", pos: "", cat: "basic" }, { w: "b", k: "b", pos: "", cat: "basic" }],
      { a: { box: 3, correct: 3, wrong: 1 }, b: { box: 1, correct: 1, wrong: 0 } },
    );
    expect(stats).toEqual({ total: 2, mastered: 1, learning: 1, accuracy: 80 });
  });

  it("last가 없는 옛 기록은 오늘 복습 대상으로 옮긴다", () => {
    const migrated = migrateProgress({ a: { box: 1, correct: 2, wrong: 0 } }, "2026-12-21");
    expect(migrated.a).toMatchObject({ last: "2026-12-21", due: "2026-12-21", stage: 0 });
  });
});
