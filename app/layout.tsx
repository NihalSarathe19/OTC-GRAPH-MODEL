import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Graph Data Modeler - Order to Cash',
  description: 'Order-to-Cash graph data model and natural language query',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
