import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import WordTab from "../word-tab";

beforeEach(() => {
  window.localStorage.clear();
});

describe("WordTab", () => {
  it("통계와 오늘의 학습 미리보기를 보여준다", async () => {
    render(<WordTab />);
    expect(screen.getByText("3000")).toBeInTheDocument();
    expect(await screen.findByText(/복습 0개 · 패턴 3개 · 신규 47개 · 총 50개/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "오늘의 학습 시작" })).toBeInTheDocument();
  });

  it("세션 플래시카드: 뒤집고 '알고 있어요'를 누르면 기록이 저장되고 다음 카드로 넘어간다", async () => {
    const user = userEvent.setup();
    render(<WordTab />);
    await user.click(screen.getByRole("tab", { name: "세션 시작" }));
    const firstCard = await screen.findByText("연속 정답 0/3");
    expect(firstCard).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "알고 있어요" }));
    const saved = JSON.parse(window.localStorage.getItem("enlearn.words.progress-v1") ?? "{}");
    expect(Object.keys(saved)).toHaveLength(1);
    expect(Object.values(saved)[0]).toMatchObject({ box: 1, correct: 1 });
    expect(screen.getByText(/1 \/ 3000|2 \/ 3000/)).toBeInTheDocument();
  });

  it("단어장 검색은 영어·한국어 모두 찾고, 처음 200개만 표시한다", async () => {
    const user = userEvent.setup();
    render(<WordTab />);
    await user.click(screen.getByRole("tab", { name: "단어장" }));
    const search = screen.getByLabelText("단어 검색");
    await user.type(search, "abandon");
    expect(await screen.findByText("버리다")).toBeInTheDocument();
    await user.clear(search);
    expect(await screen.findByText(/검색 결과 3000개 중 처음 200개만/)).toBeInTheDocument();
  });

  it("내 단어를 추가하면 단어장에 나타나고, 중복은 거부한다", async () => {
    const user = userEvent.setup();
    render(<WordTab />);
    await user.click(screen.getByRole("tab", { name: "단어장" }));
    await user.type(screen.getByLabelText(/^영어/), "myword");
    await user.type(screen.getByLabelText(/^한국어/), "내 단어 뜻");
    await user.click(screen.getByRole("button", { name: "단어 추가" }));
    // 단어장은 처음 200개만 보여 주므로 추가한 단어는 검색으로 찾는다.
    await user.type(screen.getByLabelText("단어 검색"), "myword");
    expect(await screen.findByText("내 단어 뜻")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("단어 검색"));
    await user.type(screen.getByLabelText(/^영어/), "myword");
    await user.type(screen.getByLabelText(/^한국어/), "또");
    await user.click(screen.getByRole("button", { name: "단어 추가" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("이미 있는 단어입니다.");
  });

  it("오늘의 학습 시작하면 50개 덱이 만들어지고 첫 항목이 보인다", async () => {
    const user = userEvent.setup();
    render(<WordTab />);
    await user.click(await screen.findByRole("button", { name: "오늘의 학습 시작" }));
    expect(await screen.findByText("1 / 50")).toBeInTheDocument();
  });
});

describe("WordTab 패턴 세션", () => {
  it("패턴 카드 뒤집으면 뜻·예문이 보인다", async () => {
    const user = userEvent.setup();
    render(<WordTab />);
    await user.click(screen.getByRole("tab", { name: "영어 패턴" }));
    const card = await screen.findByLabelText("카드 뒤집기");
    const inner = card.firstElementChild as HTMLElement;
    expect(inner.style.transform).toBe("");
    await user.click(card);
    expect(inner.style.transform).toBe("rotateY(180deg)");
  });
});
