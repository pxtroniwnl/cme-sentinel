import localFont from "next/font/local";

export const geistSans = localFont({
  src: "./assets/fonts/Geist-Variable.woff2",
  variable: "--font-geist-sans",
  display: "swap",
});

export const geistMono = localFont({
  src: "./assets/fonts/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  display: "swap",
});
