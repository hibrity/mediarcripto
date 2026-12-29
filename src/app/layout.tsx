import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'MediarCripto PontePay',
  description: 'Gateway non-custodial Pix para stablecoins',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
