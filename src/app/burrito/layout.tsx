import type { Metadata, Viewport } from "next";
import { Instrument_Serif, Inter_Tight } from "next/font/google";
import "./burrito.css";

const tight = Inter_Tight({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-tight",
  display: "swap",
});

const serif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["italic"],
  variable: "--font-serif-italic",
  display: "swap",
});

export const metadata: Metadata = {
  title: "BURRITO — set up your Grok Bot Email Manager",
  description:
    "A free, open build-along. Connect one inbox to Grok Bot, turn on real email jobs, and keep every reply as a draft until you press Send.",
};

export const viewport: Viewport = {
  themeColor: "#F9EFD7",
  width: "device-width",
  initialScale: 1,
};

export default function BurritoLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${tight.variable} ${serif.variable}`}>{children}</div>;
}
