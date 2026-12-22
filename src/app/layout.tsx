import type { Metadata, Viewport } from "next";
import { Alexandria, IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";

// Both families cover Latin and Arabic, so notes look right in either language.
const display = Alexandria({ subsets: ["latin", "arabic"], variable: "--font-alexandria" });
const body = IBM_Plex_Sans_Arabic({
  subsets: ["latin", "arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
});

export const metadata: Metadata = {
  title: { default: "Team Review", template: "%s · Team Review" },
  description: "Quick daily feedback notes for team leads.",
  robots: { index: false },
};

export const viewport: Viewport = { themeColor: "#14213d" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
