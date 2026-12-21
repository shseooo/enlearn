import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import MarkdownText from "../markdown-text";

describe("MarkdownText", () => {
  it("굵은 글씨·기울임·인라인 코드를 평문이 아닌 요소로 렌더링한다", () => {
    const { container } = render(<MarkdownText text={"**went**는 *과거형*이며 `go`에서 온다."} />);
    expect(screen.getByText("went").tagName).toBe("STRONG");
    expect(screen.getByText("과거형").tagName).toBe("EM");
    expect(screen.getByText("go").tagName).toBe("CODE");
    expect(container.textContent).not.toContain("**");
  });

  it("제목·목록·인용·수평선을 렌더링한다", () => {
    const { container } = render(
      <MarkdownText text={"## 핵심 포인트\n\n- 첫째 **문법**\n- 둘째\n\n> 인용 문장\n\n---\n\n마지막 단락"} />,
    );
    expect(screen.getByText("핵심 포인트")).toBeInTheDocument();
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector("blockquote")).toHaveTextContent("인용 문장");
    expect(container.querySelector("hr")).toBeInTheDocument();
  });

  it("순서 목록과 코드 펜스를 렌더링한다", () => {
    const { container } = render(<MarkdownText text={"1. 먼저\n2. 다음\n\n```js\nconst x = 1;\n```"} />);
    expect(container.querySelector("ol")).toHaveTextContent("먼저");
    expect(container.querySelector("pre")).toHaveTextContent("const x = 1;");
  });

  it("표는 표 요소로 렌더링하고, 위험한 링크는 링크로 만들지 않는다", () => {
    const { container } = render(
      <MarkdownText text={"| 표현 | 뜻 |\n|---|---|\n| went | 갔다 |\n\n[악성](javascript:alert(1)) [정상](https://example.com)"} />,
    );
    expect(container.querySelector("table")).toBeInTheDocument();
    expect(screen.getByText("갔다")).toBeInTheDocument();
    expect(container.querySelector('a[href^="javascript:"]')).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "정상" })).toHaveAttribute("href", "https://example.com");
  });

  it("닫히지 않은 마크업은 평문으로 보여주고 HTML을 실행하지 않는다", () => {
    const { container } = render(<MarkdownText text={"**닫히지 않음 <script>alert(1)</script>"} />);
    expect(container.querySelector("script")).not.toBeInTheDocument();
    expect(container.textContent).toContain("<script>alert(1)</script>");
  });
});
