/**
 * 단일 파일 HTML 단어 학습기(english-word-trainer.html)의 내장 데이터를
 * EnLearn이 번들링하는 JSON으로 변환한다.
 *
 * 사용: node scripts/extract-words.mts <english-word-trainer.html 경로>
 * 출력: src/lib/data/words.json, src/lib/data/patterns.json
 *
 * 원본 배열(BUILTIN·FREQ·PATTERNS)은 그대로 읽어 온다 — 뜻·IPA·예문은
 * open-english-korean-dict(CC-BY-SA 4.0) 기반이므로 출처 표기는
 * 단어 탭 화면 하단에 남겨 둔다.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("사용법: node scripts/extract-words.mts <english-word-trainer.html 경로>");
  process.exit(1);
}

function extractArray(html: string, name: string): unknown[] {
  const decl = html.indexOf(`const ${name} =`);
  if (decl === -1) throw new Error(`배열 ${name}을 찾을 수 없습니다.`);
  const start = html.indexOf("[", decl);
  let depth = 0;
  for (let i = start; i < html.length; i++) {
    if (html[i] === "[") depth++;
    else if (html[i] === "]") {
      depth--;
      if (depth === 0) {
        const result = vm.runInNewContext(html.slice(start, i + 1));
        if (!Array.isArray(result)) throw new Error(`배열 ${name}이 배열이 아닙니다.`);
        return result;
      }
    }
  }
  throw new Error(`배열 ${name}의 끝을 찾을 수 없습니다.`);
}

interface RawWord {
  w: string;
  k: string;
  pos?: string;
  cat: string;
  ex?: string;
  exk?: string;
  ipa?: string;
}

function normalizeWord(raw: RawWord) {
  if (!raw.w || !raw.k || !raw.cat) throw new Error(`단어 항목이 비어 있습니다: ${JSON.stringify(raw)}`);
  return {
    w: raw.w,
    k: raw.k,
    pos: raw.pos ?? "",
    cat: raw.cat,
    ...(raw.ex ? { ex: raw.ex, exk: raw.exk ?? "" } : {}),
    ...(raw.ipa ? { ipa: raw.ipa } : {}),
  };
}

const html = readFileSync(sourcePath, "utf8");
const words = [
  ...extractArray(html, "BUILTIN"),
  ...extractArray(html, "FREQ"),
].map((raw) => normalizeWord(raw as RawWord));
const seen = new Set<string>();
for (const word of words) {
  const key = word.w.toLowerCase();
  if (seen.has(key)) throw new Error(`중복 단어: ${word.w}`);
  seen.add(key);
}
const patterns = extractArray(html, "PATTERNS");
for (const pattern of patterns) {
  const p = pattern as Record<string, unknown>;
  if (!p.p || !p.ko || !p.fill || !p.ans || !p.cat) {
    throw new Error(`패턴 항목이 비어 있습니다: ${JSON.stringify(pattern)}`);
  }
}

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "lib", "data");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "words.json"), JSON.stringify(words, null, 2) + "\n");
writeFileSync(join(outDir, "patterns.json"), JSON.stringify(patterns, null, 2) + "\n");
console.log(`단어 ${words.length}개, 패턴 ${patterns.length}개를 ${outDir}에 썼습니다.`);
