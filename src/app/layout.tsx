import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "EnLearn — 영어 문장 연습",
  description:
    "영어 문장을 작성하면 점수를 매겨주고 더 좋은 표현을 제안하는 AI 영어 학습 앱",
  // iOS 홈 화면에 추가했을 때 주소창 없이 열리게 한다 (manifest는 src/app/manifest.ts)
  appleWebApp: { capable: true, title: "EnLearn", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#f8fafc",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
