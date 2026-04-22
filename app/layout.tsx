import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";

const themeScript = `
  (() => {
    try {
      const stored = window.localStorage.getItem("content-mixer:theme");
      const theme =
        stored === "dark" || stored === "light"
          ? stored
          : window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light";
      document.documentElement.dataset.theme = theme;
    } catch {
      document.documentElement.dataset.theme = window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }
  })();
`;

export const metadata: Metadata = {
  title: "ContentMixer",
  description:
    "Turn one brief into publishable drafts for X, LinkedIn, Instagram, and YouTube.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full">
      <body className="min-h-full">
        <Script id="content-mixer-theme" strategy="beforeInteractive">
          {themeScript}
        </Script>
        {children}
      </body>
    </html>
  );
}
