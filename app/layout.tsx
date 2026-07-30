import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mailframe — Email Thread Editor",
  description: "Create email threads and export them as PDF documents.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
