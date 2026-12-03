import './globals.css';
import React from 'react';
import { AuthProvider } from '@/context/AuthContext';

export const metadata = {
  title: 'Nền tảng cộng tác soạn thảo số',
  description: 'Nền tảng cộng tác số hỗ trợ xây dựng dự thảo văn bản',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body className="min-h-screen bg-stone-100 text-stone-900 antialiased font-sans">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
