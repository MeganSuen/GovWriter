'use client'

import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { PenTool } from 'lucide-react'
import { CloudLayer } from './login/clouds'

/*
  全局移动设备访问拦截。
  - 仅依据设备特征判定（UA / userAgentData / iPadOS 触点），绝不使用窗口宽度、
    screen.width、CSS 媒体查询或 resize 事件。
  - 判定为手机 / 平板时，仅渲染提示页；否则渲染原桌面页面。
  - 判定完成前渲染中性占位（纯背景），避免移动端先闪出桌面业务界面，
    也避免桌面端出现内容跳变。
*/

type GateStatus = 'pending' | 'mobile' | 'desktop'

function detectMobileOrTablet(): boolean {
  if (typeof navigator === 'undefined') return false

  // 1) UA-CH：高熵位可能不可用，但 mobile 布尔可直接读取
  const uaData = (navigator as Navigator & {
    userAgentData?: { mobile?: boolean }
  }).userAgentData
  if (uaData?.mobile === true) return true

  const ua = navigator.userAgent || ''

  // 2) 经典 UA 关键字（手机与平板）
  if (/Android|iPhone|iPad|iPod|IEMobile/i.test(ua)) return true

  // 3) iPadOS 13+ 会伪装成 MacIntel 桌面 UA，用触点数区分真实 iPad
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
    return true
  }

  return false
}

export function MobileGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  // 初始为 pending：服务端与首次客户端渲染保持一致，避免 hydration 不匹配
  const [status, setStatus] = useState<GateStatus>('pending')

  useEffect(() => {
    setStatus(detectMobileOrTablet() ? 'mobile' : 'desktop')
  }, [])

  // Access selection is already complete before Next renders. Do not insert a
  // client-only blank frame between the browser and its final access page.
  if (pathname === '/' || pathname.startsWith('/access/')) return <>{children}</>

  // 判定完成前：中性占位，既不显示桌面业务页，也不闪现提示页
  if (status === 'pending') {
    return <div aria-hidden className="min-h-screen bg-background" />
  }

  if (status === 'mobile') {
    return <MobileNotice />
  }

  return <>{children}</>
}

/* ────────────────────────────────────────────────
   移动设备提示页 —— 复用登录页天空蓝背景、白云与整体 Logo
   ──────────────────────────────────────────────── */
function MobileNotice() {
  return (
    <div className="login-page relative min-h-screen overflow-hidden">
      {/* 天空光晕 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[-10%] top-[-10%] h-[58%]"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(255,255,255,0.72), transparent 62%)',
        }}
      />

      {/* 云朵层 */}
      <CloudLayer />

      <main className="relative z-10 flex min-h-screen items-center justify-center px-5 py-10">
        <section
          className="
            w-full max-w-[420px]
            rounded-[28px] border border-white/90
            bg-white/92 backdrop-blur-xl
            px-8 py-10
            shadow-[0_28px_80px_rgba(38,92,148,0.17),0_10px_28px_rgba(50,76,105,0.08)]
          "
          aria-label="暂只支持电脑访问"
        >
          {/* ── 整体 Logo（图标圆盘 + 品牌字 + 副标） ── */}
          <div className="flex justify-center mb-8">
            <div className="flex items-center gap-4" aria-label="稿主任品牌标识">
              <div
                className="relative flex-shrink-0 flex items-center justify-center rounded-full"
                style={{
                  width: 66,
                  height: 66,
                  background:
                    'radial-gradient(circle at 38% 32%, rgba(255,255,255,0.92) 0%, rgba(190,220,255,0.55) 55%, rgba(140,190,240,0.18) 100%)',
                  boxShadow:
                    'inset 0 1px 2px rgba(255,255,255,0.95), 0 8px 24px rgba(19,82,162,0.22)',
                }}
              >
                <PenTool
                  aria-hidden
                  strokeWidth={1.6}
                  style={{
                    width: 34,
                    height: 34,
                    color: '#1352a2',
                    filter:
                      'drop-shadow(0 2px 8px rgba(19,82,162,0.38)) drop-shadow(0 0 1px rgba(255,255,255,0.9))',
                  }}
                />
              </div>

              <div className="flex flex-col items-center justify-center">
                <span
                  className="brand-wordmark leading-none self-start"
                  style={{ fontSize: 40, letterSpacing: '0.08em' }}
                >
                  稿主任
                </span>
                <span
                  className="text-sm leading-none"
                  style={{ marginTop: 11, letterSpacing: '0.16em', color: '#68809a' }}
                >
                  牛马同事的写稿助手
                </span>
              </div>
            </div>
          </div>

          {/* ── 文案 ── */}
          <h1
            className="text-center font-bold text-balance"
            style={{ fontSize: 22, color: '#21384f', letterSpacing: '0.02em' }}
          >
            暂只支持电脑访问
          </h1>

          <p
            className="mt-4 text-center text-pretty"
            style={{ fontSize: 14, lineHeight: 1.7, color: '#5b6e82' }}
          >
            写稿是个细致活，
            <br />
            稿主任觉得在电脑上看会更舒服一些
          </p>

          <p
            className="mt-6 text-center"
            style={{ fontSize: 13, color: '#6d7d8f' }}
          >
            请用桌面浏览器打开：
          </p>

          {/* 网址：浅灰圆角框，以白色卡片为参照 margin-inline:auto 水平居中，框内 flex 居中 */}
          <div
            className="mt-2 rounded-xl py-3"
            style={{
              background: '#f1f5f9',
              border: '1px solid #e2e8f0',
              paddingLeft: 24,
              paddingRight: 24,
              width: 'fit-content',
              maxWidth: '100%',
              marginInline: 'auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span
              style={{
                fontSize: 14,
                color: '#1557ad',
                letterSpacing: '0.01em',
                whiteSpace: 'nowrap',
                textAlign: 'center',
              }}
            >
              本机预览地址
            </span>
          </div>
        </section>
      </main>
    </div>
  )
}
