import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Archlabs — Virtual Staging & Virtual Tour AI",
  description: "Automação de renderização AAA e tour virtual para lajes corporativas e mercado imobiliário.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
