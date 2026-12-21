import type { MetadataRoute } from "next";

/*
 * 홈 화면에 앱처럼 설치하기 위한 Web App Manifest.
 * 아이콘은 검은 배경에 흰 글씨 "EL9" — public/icons/, src/app/apple-icon.png.
 * 서비스 워커(오프라인)는 아직 없다.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EnLearn — 영어 문장 연습",
    short_name: "EnLearn",
    description:
      "영어 문장을 작성하면 점수를 매겨주고 더 좋은 표현을 제안하는 AI 영어 학습 앱",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // globals.css의 --background와 같은 색
    background_color: "#f8fafc",
    theme_color: "#f8fafc",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
