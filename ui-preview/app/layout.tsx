import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './globals.css'

export const metadata: Metadata = {
  title: '稿主任 · 主持稿交互预览',
  icons: { icon: '/govwriter-icon.png' },
  description: '使用模拟材料展示主持稿版本差异、称谓标注和选区依据。',
}

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="zh-CN"><body>{children}</body></html>
}
