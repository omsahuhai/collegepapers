import '../styles/globals.css';
import { ThemeProvider } from '../components/ThemeProvider';
import { LanguageProvider } from '../components/LanguageProvider';
import { SITE_ORIGIN } from '../lib/seo/shared.mjs';

export const metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: 'Previous Year Question Papers – Free PDFs | CollegePapers',
  description: 'Browse previous year question papers by college, course, semester and subject. Free PDF downloads.',
  icons: {
    icon: [{ url: '/brand/icon-192.png', type: 'image/png', sizes: '192x192' }],
    apple: '/brand/apple-touch-icon.png',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#10141a' },
  ],
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="data-theme" defaultTheme="system" enableSystem>
          <LanguageProvider>
            {children}
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
