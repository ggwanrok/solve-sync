import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
// 한글 글꼴. 공식 v1.3.9 조각 파일을 유니코드 범위별로 나눠 두어, 화면에 쓰인 글자의 조각만 받는다.
import '@fontsource-variable/pretendard/dynamic-subset.css'
import './globals.css'

const SITE_DESCRIPTION = '프로그래머스와 백준 풀이를 자동으로 모아 진행도를 보고, 친구들과 스터디룸에서 함께 목표를 채우는 알고리즘 스터디'

export const metadata: Metadata = {
  // 스터디룸 초대 링크를 메신저에 보내면 미리보기(제목, 설명, 아이콘)가 보이게 한다.
  // 로그인 전 링크는 로그인 화면으로 가므로 이 기본 값이 미리보기에 쓰인다.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://solve-sync.vercel.app'),
  title: 'SolveSync',
  description: SITE_DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: 'SolveSync',
    locale: 'ko_KR',
    title: 'SolveSync',
    description: SITE_DESCRIPTION,
    images: [{ url: '/icon-512.png', width: 512, height: 512, alt: 'SolveSync' }],
  },
  twitter: { card: 'summary', title: 'SolveSync', description: SITE_DESCRIPTION },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0d0d0d' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ko" suppressHydrationWarning className="bg-background">
      <body className="font-sans antialiased">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          {children}
          <Toaster />
        </ThemeProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
