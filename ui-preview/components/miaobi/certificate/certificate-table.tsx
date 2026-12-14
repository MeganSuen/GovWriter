'use client'

import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import {
  formatCertificateTime,
  type Certificate,
  type TimeSortOrder,
} from '@/lib/certificate'
import {
  CERT_TABLE_COLUMN_TEMPLATE,
  CERT_TABLE_SCROLL_WIDTH,
  REMOVE_BTN_CLASS,
  TABLE_HEADER_FONT_CLASS,
} from './constants'

type CertificateTableProps = {
  certificates: Certificate[]
  issuedAtSortOrder: TimeSortOrder
  actionLoadingId?: string | null
  onIssuedAtSortToggle: () => void
  onRevoke: (id: string) => void
}

export function CertificateTable({
  certificates,
  issuedAtSortOrder,
  actionLoadingId = null,
  onIssuedAtSortToggle,
  onRevoke,
}: CertificateTableProps) {
  return (
    <div className="min-w-0 w-full overflow-x-auto">
      <div
        className="grid min-w-full"
        style={{
          width: CERT_TABLE_SCROLL_WIDTH,
          gridTemplateColumns: CERT_TABLE_COLUMN_TEMPLATE,
        }}
      >
        <HeaderCell>证书昵称</HeaderCell>
        <HeaderCell>邮箱地址</HeaderCell>
        <HeaderCell>是否管理员</HeaderCell>
        <HeaderCell>证书状态</HeaderCell>
        <HeaderCell>可读证书编号</HeaderCell>
        <SortableTimeHeaderCell
          label="签发时间"
          sortOrder={issuedAtSortOrder}
          onClick={onIssuedAtSortToggle}
        />
        <HeaderCell>最近使用</HeaderCell>
        <HeaderCell>注销操作</HeaderCell>

        {certificates.length === 0 ? (
          <p className="col-span-8 whitespace-nowrap py-10 text-center text-[14px] text-ink-faint">
            暂无证书
          </p>
        ) : (
          certificates.map((certificate) => (
            <CertificateRow
              key={certificate.id}
              certificate={certificate}
              loading={actionLoadingId === certificate.id}
              onRevoke={onRevoke}
            />
          ))
        )}
      </div>
    </div>
  )
}

function HeaderCell({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <div
      className={`flex items-center justify-center border-b border-hairline-strong px-1.5 py-3 text-center text-[14px] font-medium text-ink ${TABLE_HEADER_FONT_CLASS}`}
    >
      <span className="min-w-0 truncate whitespace-nowrap" title={title}>
        {children}
      </span>
    </div>
  )
}

function SortableTimeHeaderCell({
  label,
  sortOrder,
  onClick,
}: {
  label: string
  sortOrder: TimeSortOrder
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-w-0 items-center justify-center gap-1 border-b border-hairline-strong px-1.5 py-3 text-[14px] font-medium text-ink transition-colors hover:text-brand ${TABLE_HEADER_FONT_CLASS}`}
      aria-label={`${label}排序`}
    >
      <span className="truncate whitespace-nowrap">{label}</span>
      <SortIndicator sortOrder={sortOrder} />
    </button>
  )
}

function SortIndicator({ sortOrder }: { sortOrder: TimeSortOrder }) {
  if (sortOrder === 'asc') {
    return <ArrowUp className="size-3.5 shrink-0 text-brand" aria-hidden />
  }
  if (sortOrder === 'desc') {
    return <ArrowDown className="size-3.5 shrink-0 text-brand" aria-hidden />
  }
  return <ArrowUpDown className="size-3.5 shrink-0 text-ink-faint" aria-hidden />
}

function StatusBadge({ status }: { status: Certificate['status'] }) {
  if (status === 'active') {
    return (
      <span className="inline-block rounded bg-brand-wash px-1.5 py-0.5 text-[11px] font-medium leading-tight text-brand">
        有效
      </span>
    )
  }
  return (
    <span className="inline-block rounded bg-paper-sink px-1.5 py-0.5 text-[11px] font-medium leading-tight text-ink-faint">
      已注销
    </span>
  )
}

function AdminBadge({ isAdmin }: { isAdmin: boolean }) {
  if (isAdmin) {
    return (
      <span className="inline-block rounded bg-brand-wash/70 px-1.5 py-0.5 text-[11px] font-medium leading-tight text-brand">
        是
      </span>
    )
  }
  return <span className="text-[14px] text-ink-soft">否</span>
}

function CertificateRow({
  certificate,
  loading,
  onRevoke,
}: {
  certificate: Certificate
  loading: boolean
  onRevoke: (id: string) => void
}) {
  const isActive = certificate.status === 'active'

  return (
    <>
      <BodyCell title={certificate.nickname}>{certificate.nickname}</BodyCell>
      <BodyCell title={certificate.email}>{certificate.email}</BodyCell>
      <BodyCell>
        <AdminBadge isAdmin={certificate.isAdmin} />
      </BodyCell>
      <BodyCell>
        <StatusBadge status={certificate.status} />
      </BodyCell>
      <BodyCell title={certificate.readableCertNumber}>
        {certificate.readableCertNumber}
      </BodyCell>
      <BodyCell title={formatCertificateTime(certificate.issuedAt)}>
        {formatCertificateTime(certificate.issuedAt)}
      </BodyCell>
      <BodyCell title={formatCertificateTime(certificate.lastUsedAt)}>
        {formatCertificateTime(certificate.lastUsedAt)}
      </BodyCell>
      <ActionCell>
        {isActive ? (
          <button
            type="button"
            className={REMOVE_BTN_CLASS}
            disabled={loading}
            onClick={() => onRevoke(certificate.id)}
          >
            注销
          </button>
        ) : (
          <span className="text-[13px] text-ink-faint">—</span>
        )}
      </ActionCell>
    </>
  )
}

function BodyCell({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <div className="flex min-w-0 items-center justify-center border-b border-hairline px-1.5 py-3.5 text-center text-[14px] text-ink">
      <span className="min-w-0 truncate whitespace-nowrap" title={title}>
        {children}
      </span>
    </div>
  )
}

function ActionCell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center justify-center border-b border-hairline px-1.5 py-3.5 text-center text-[14px] text-ink">
      <div className="flex min-w-0 flex-nowrap items-center justify-center overflow-hidden">
        {children}
      </div>
    </div>
  )
}
