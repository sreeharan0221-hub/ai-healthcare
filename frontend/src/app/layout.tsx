import type { Metadata } from 'next';
import { AuthProvider } from '@/frontend/components/AuthProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI Health Guard — Next-Gen AI Health Intelligence',
  description: 'Understand medical reports, scan medicines, predict risks, and stay prepared for emergencies with AI. A world-class healthcare platform powered by 7 specialized AI agents.',
  keywords: ['healthcare', 'AI', 'AI Health Guard', 'medical', 'emergency', 'medicine scanner', 'drug interactions'],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="light">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=Outfit:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="antialiased">
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
