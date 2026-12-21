"use client";

import type { ReactNode } from "react";

/**
 * 추가 질문 답변(마크다운)을 안전하게 렌더링한다.
 * dangerouslySetInnerHTML을 쓰지 않고 React 노드로 만들므로 LLM 응답의 HTML·스크립트가 실행되지 않는다.
 * 지원: 제목(#), 굵은 글씨(**), 기울임(*), 인라인 코드(`), 코드 펜스, 목록, 인용 블록, 표, 링크, 수평선.
 * 알 수 없는 마크업은 평문으로 그대로 보여준다.
 */

const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

function isSafeUrl(url: string): boolean {
  try {
    return SAFE_LINK_PROTOCOLS.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

/** 인라인 마크다운(**굵게**, *기울임*, `코드`, [링크](url))을 파싱한다. */
function parseInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let i = 0;
  let plain = "";
  const flush = () => {
    if (plain) {
      nodes.push(plain);
      plain = "";
    }
  };

  while (i < text.length) {
    const ch = text[i];
    if (ch === "`" && text.indexOf("`", i + 1) > i + 1) {
      const end = text.indexOf("`", i + 1);
      flush();
      nodes.push(
        <code key={`${keyPrefix}-code-${nodes.length}`} className="rounded bg-slate-100 px-1 font-mono text-[0.9em] text-slate-800">
          {text.slice(i + 1, end)}
        </code>,
      );
      i = end + 1;
      continue;
    }
    if ((ch === "*" || ch === "_") && text[i + 1] === ch) {
      const end = text.indexOf(ch + ch, i + 2);
      if (end > i + 2) {
        flush();
        nodes.push(
          <strong key={`${keyPrefix}-bold-${nodes.length}`} className="font-semibold text-slate-800">
            {parseInline(text.slice(i + 2, end), `${keyPrefix}-bold-${nodes.length}`)}
          </strong>,
        );
        i = end + 2;
        continue;
      }
    }
    if (ch === "*" || ch === "_") {
      const end = text.indexOf(ch, i + 1);
      // 단어 안의 밑줄(_a_)은 마크다운에서도 기울임이 아니다. 밑줄만 앞뒤 공백/구두점 경계를 요구하고, *는 한국어 문장 중간(*과거형*이며)에서도 허용한다.
      const prev = i === 0 ? " " : text[i - 1];
      const next = end > i + 1 ? text[end + 1] ?? " " : " ";
      if (end > i + 1 && (ch === "*" || (/[\s\p{P}]/u.test(prev) && /[\s\p{P}]/u.test(next)))) {
        flush();
        nodes.push(
          <em key={`${keyPrefix}-em-${nodes.length}`}>
            {parseInline(text.slice(i + 1, end), `${keyPrefix}-em-${nodes.length}`)}
          </em>,
        );
        i = end + 1;
        continue;
      }
    }
    if (ch === "[" && text.indexOf("]", i + 1) > i + 1) {
      const close = text.indexOf("]", i + 1);
      const paren = text.indexOf("(", close + 1);
      const endParen = paren === close + 1 ? text.indexOf(")", paren + 1) : -1;
      if (paren === close + 1 && endParen > paren + 1) {
        const label = text.slice(i + 1, close);
        const url = text.slice(paren + 1, endParen).trim();
        flush();
        nodes.push(
          isSafeUrl(url) ? (
            <a key={`${keyPrefix}-link-${nodes.length}`} href={url} target="_blank" rel="noreferrer" className="font-medium text-indigo-600 underline decoration-indigo-300 underline-offset-2">
              {parseInline(label, `${keyPrefix}-link-${nodes.length}`)}
            </a>
          ) : (
            <span key={`${keyPrefix}-link-${nodes.length}`}>{label}</span>
          ),
        );
        i = endParen + 1;
        continue;
      }
    }
    plain += ch;
    i += 1;
  }
  flush();
  return nodes;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\||\|$/g, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c));
}

export default function MarkdownText({ text, className }: { text: string; className?: string }) {
  const lines = (text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  const pushParagraph = (paraLines: string[]) => {
    if (paraLines.length === 0) return;
    blocks.push(
      <p key={`p-${blocks.length}`} className="leading-relaxed text-slate-700">
        {paraLines.map((line, idx) => (
          <span key={idx}>
            {idx > 0 && <br />}
            {parseInline(line, `p-${blocks.length}-${idx}`)}
          </span>
        ))}
      </p>,
    );
  };

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }

    // 코드 펜스
    if (/^```/.test(line.trim())) {
      const buf: string[] = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i += 1; }
      i += 1; // 닫는 펜스(없으면 EOF)
      blocks.push(
        <pre key={`pre-${blocks.length}`} className="overflow-x-auto rounded-lg bg-slate-800 p-3 font-mono text-xs leading-relaxed text-slate-100">
          <code>{buf.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const cls = level <= 2 ? "text-base font-bold text-slate-800" : "text-sm font-bold text-slate-800";
      blocks.push(<p key={`h-${blocks.length}`} className={`${cls} mt-1`}>{parseInline(heading[2].trim(), `h-${blocks.length}`)}</p>);
      i += 1;
      continue;
    }

    if (/^(\*{3,}|-{3,}|_{3,})$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${blocks.length}`} className="border-slate-200" />);
      i += 1;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^\s*>\s?/, "")); i += 1; }
      blocks.push(
        <blockquote key={`q-${blocks.length}`} className="border-l-4 border-indigo-200 bg-indigo-50/50 px-3 py-2 text-slate-700">
          {buf.map((l, idx) => (<p key={idx} className="leading-relaxed">{idx > 0 && <br />}{parseInline(l, `q-${blocks.length}-${idx}`)}</p>))}
        </blockquote>,
      );
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*+]\s+/, "")); i += 1; }
      blocks.push(
        <ul key={`ul-${blocks.length}`} className="list-disc space-y-1 pl-5 leading-relaxed text-slate-700">
          {items.map((item, idx) => (<li key={idx}>{parseInline(item, `ul-${blocks.length}-${idx}`)}</li>))}
        </ul>,
      );
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+[.)]\s+/, "")); i += 1; }
      blocks.push(
        <ol key={`ol-${blocks.length}`} className="list-decimal space-y-1 pl-5 leading-relaxed text-slate-700">
          {items.map((item, idx) => (<li key={idx}>{parseInline(item, `ol-${blocks.length}-${idx}`)}</li>))}
        </ol>,
      );
      continue;
    }

    // 표: 헤더 행 다음이 구분선(|---|---|)일 때만
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|")) { rows.push(splitTableRow(lines[i])); i += 1; }
      blocks.push(
        <div key={`table-${blocks.length}`} className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-sm text-slate-700">
            <thead><tr className="bg-slate-50">{header.map((h, idx) => (<th key={idx} className="border-b border-slate-200 px-3 py-2 text-left font-semibold text-slate-800">{parseInline(h, `th-${blocks.length}-${idx}`)}</th>))}</tr></thead>
            <tbody>{rows.map((row, rIdx) => (<tr key={rIdx} className="odd:bg-white even:bg-slate-50/60">{header.map((_, cIdx) => (<td key={cIdx} className="border-b border-slate-100 px-3 py-2">{row[cIdx] ? parseInline(row[cIdx], `td-${blocks.length}-${rIdx}-${cIdx}`) : null}</td>))}</tr>))}</tbody>
          </table>
        </div>,
      );
      continue;
    }

    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^```/.test(lines[i].trim()) && !/^(#{1,6})\s+/.test(lines[i]) && !/^\s*(>|[-*+]\s+|\d+[.)]\s+)/.test(lines[i]) && !/^(\*{3,}|-{3,}|_{3,})$/.test(lines[i].trim())) {
      // 표 시작인지 확인
      if (lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) break;
      para.push(lines[i]);
      i += 1;
    }
    pushParagraph(para);
  }

  return <div className={className ?? "space-y-2 text-sm"}>{blocks}</div>;
}
