import type { Metadata } from "next";
import "./tailwind.css";

export const metadata: Metadata = {
  title: "Proctord | Developer control plane",
  description: "Observe and govern AI coding agents from one developer control plane.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
