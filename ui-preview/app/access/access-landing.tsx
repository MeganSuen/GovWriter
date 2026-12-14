import { SuccessMark } from '@/app/public-entry/success-mark'
import { EnterWorkspaceButton } from './enter-workspace-button'
import { VerifiedIdentity } from './verified-identity'

type AccessLandingProps = {
  variant: 'available' | 'unavailable'
}

function AccountMailIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.5" y="4.5" width="19" height="15" rx="2.6" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="m3.3 6 8.7 6.4L20.7 6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function AccessLanding({ variant }: AccessLandingProps) {
  if (variant === 'available') {
    return (
      <div className="auth-card">
        <div className="auth-cluster">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="brand"
            src="/govwriter-wordmark.png"
            width={340}
            height={260}
            alt="稿主任 — 政企文稿智能写作平台"
            fetchPriority="high"
            draggable={false}
          />

          <SuccessMark />
          <h1 className="success-title">证书身份示例</h1>

          <div className="account-control">
            <AccountMailIcon />
            <VerifiedIdentity />
          </div>

          <EnterWorkspaceButton />
        </div>


      </div>
    )
  }

  return (
    <div className="auth-card">
      <div className="auth-cluster">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="brand"
          src="/govwriter-wordmark.png"
          width={340}
          height={260}
          alt="稿主任 — 政企文稿智能写作平台"
          fetchPriority="high"
          draggable={false}
        />

        <h1 className="unavailable-title">证书访问</h1>
        <p className="unavailable-copy">
          当前页面演示无证书时的访问提示。
        </p>
      </div>
    </div>
  )
}
