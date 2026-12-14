import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'
import { MobileGate } from './mobile-gate'
import { ActivityApiBoundary } from '@/components/miaobi/activity-api-boundary'

const sansSC = localFont({
  src: [
    {
      path: './fonts/noto-sans-sc-chinese-simplified-400-normal.woff2',
      weight: '400',
      style: 'normal',
    },
    { path: './fonts/noto-sans-sc-latin-400-normal.woff2', weight: '400', style: 'normal' },
    {
      path: './fonts/noto-sans-sc-chinese-simplified-500-normal.woff2',
      weight: '500',
      style: 'normal',
    },
    { path: './fonts/noto-sans-sc-latin-500-normal.woff2', weight: '500', style: 'normal' },
    {
      path: './fonts/noto-sans-sc-chinese-simplified-700-normal.woff2',
      weight: '700',
      style: 'normal',
    },
    { path: './fonts/noto-sans-sc-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-sans-sc',
  display: 'swap',
})

const brandSC = localFont({
  src: [
    {
      path: './fonts/zcool-kuaile-chinese-simplified-400-normal.woff2',
      weight: '400',
      style: 'normal',
    },
    { path: './fonts/zcool-kuaile-latin-400-normal.woff2', weight: '400', style: 'normal' },
  ],
  variable: '--font-brand-sc',
  display: 'swap',
})

export const metadata: Metadata = {
  title: '稿主任 · 工作台',
  description: '为文秘而作的写稿工作台——稳、有分寸、值得托付。',
  icons: {icon:'/govwriter-icon.png'},
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#ece5d4',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="zh-CN"
      className={`${sansSC.variable} ${brandSC.variable} bg-background`}
    >
      <body className="antialiased">
        <MobileGate><ActivityApiBoundary>{children}</ActivityApiBoundary></MobileGate>
      </body>
    </html>
  )
}
