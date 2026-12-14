'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Sidebar } from '@/components/miaobi/sidebar'
import { useWorkContainerSidebar } from '@/components/miaobi/use-work-container'
import { AdminAccessGuard } from '@/components/miaobi/admin/admin-access-guard'
import { AddCertificateForm } from '@/components/miaobi/certificate/add-certificate-form'
import { CertificateTable } from '@/components/miaobi/certificate/certificate-table'
import { CertificateSearchToolbar } from '@/components/miaobi/certificate/search-toolbar'
import { RevokeConfirmModal } from '@/components/miaobi/certificate/revoke-confirm-modal'
import {
  ACTIVE_TAB_SHADOW_CLASS,
  INACTIVE_TAB_SHADOW_CLASS,
} from '@/components/miaobi/certificate/constants'
import { GrayToast } from '@/components/miaobi/whitelist/gray-toast'
import { TablePagination } from '@/components/miaobi/whitelist/table-pagination'
import {
  addCertificateMock,
  buildMockCertificateList,
  CERTIFICATE_PAGE_SIZE,
  filterCertificates,
  getPageCount,
  paginateItems,
  revokeCertificateMock,
  sortCertificatesByIssuedAt,
  toggleTimeSortOrder,
  type AddCertificatePayload,
  type Certificate,
  type CertificateSearchField,
  type TimeSortOrder,
} from '@/lib/certificate'

const DEFAULT_SIDEBAR_WIDTH = 240

type MainTab = 'list' | 'add'

const TAB_ITEMS: { id: MainTab; label: string }[] = [
  { id: 'list', label: '证书列表' },
  { id: 'add', label: '登记证书' },
]

function PenWatermark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <defs>
        <linearGradient id="cert-pen-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--brand-strong)" />
          <stop offset="45%" stopColor="var(--brand)" />
          <stop offset="100%" stopColor="var(--brand-soft)" />
        </linearGradient>
      </defs>
      <path
        d="M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z"
        stroke="url(#cert-pen-gradient)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18"
        stroke="url(#cert-pen-gradient)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m2.3 2.3 7.286 7.286"
        stroke="url(#cert-pen-gradient)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="11"
        cy="11"
        r="2"
        stroke="url(#cert-pen-gradient)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function MainTabs({
  activeTab,
  onChange,
}: {
  activeTab: MainTab
  onChange: (tab: MainTab) => void
}) {
  return (
    <div className="flex w-full items-end">
      {TAB_ITEMS.map((tab) => {
        const isActive = activeTab === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={[
              'min-w-0 flex-1 border px-4 py-2.5 text-[17px] font-medium transition-colors',
              'rounded-t-xl',
              isActive
                ? `relative z-[1] border-hairline-strong border-b-transparent bg-sheet text-ink ${ACTIVE_TAB_SHADOW_CLASS}`
                : `border-hairline border-b-hairline-strong bg-white/45 text-ink-faint hover:bg-white/55 hover:text-ink-soft ${INACTIVE_TAB_SHADOW_CLASS}`,
            ].join(' ')}
            aria-selected={isActive}
            role="tab"
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

export default function CertificateManagementPage() {
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH)
  const [activeId] = useState('')
  const [activeTab, setActiveTab] = useState<MainTab>('list')
  const { sidebarItems, handlers } = useWorkContainerSidebar()
  const [certificates, setCertificates] = useState<Certificate[]>([])
  const [listInitialized, setListInitialized] = useState(false)
  const [searchField, setSearchField] = useState<CertificateSearchField>('nickname')
  const [keyword, setKeyword] = useState('')
  const [appliedKeyword, setAppliedKeyword] = useState('')
  const [issuedAtSort, setIssuedAtSort] = useState<TimeSortOrder>('original')
  const [currentPage, setCurrentPage] = useState(1)
  const [addLoading, setAddLoading] = useState(false)
  const [formResetKey, setFormResetKey] = useState(0)
  const [revokeTarget, setRevokeTarget] = useState<Certificate | null>(null)
  const [revokeLoading, setRevokeLoading] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToastMessage(message)
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2500)
  }, [])

  useEffect(() => {
    setCertificates(buildMockCertificateList())
    setListInitialized(true)
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const filteredCertificates = useMemo(
    () => filterCertificates(certificates, searchField, appliedKeyword),
    [certificates, searchField, appliedKeyword],
  )

  const displayedCertificates = useMemo(
    () => sortCertificatesByIssuedAt(filteredCertificates, issuedAtSort),
    [filteredCertificates, issuedAtSort],
  )

  const totalPages = useMemo(
    () => getPageCount(displayedCertificates.length, CERTIFICATE_PAGE_SIZE),
    [displayedCertificates.length],
  )

  const safePage = Math.min(currentPage, totalPages)

  const paginatedCertificates = useMemo(
    () => paginateItems(displayedCertificates, safePage, CERTIFICATE_PAGE_SIZE),
    [displayedCertificates, safePage],
  )

  useEffect(() => {
    const pages = getPageCount(displayedCertificates.length, CERTIFICATE_PAGE_SIZE)
    if (currentPage > pages) setCurrentPage(pages)
  }, [currentPage, displayedCertificates.length])

  const handlePrevPage = useCallback(() => {
    setCurrentPage((page) => Math.max(1, page - 1))
  }, [])

  const handleNextPage = useCallback(() => {
    setCurrentPage((page) => Math.min(totalPages, page + 1))
  }, [totalPages])

  const handleIssuedAtSortToggle = useCallback(() => {
    setIssuedAtSort((order) => toggleTimeSortOrder(order))
    setCurrentPage(1)
  }, [])

  const handleSearch = useCallback(() => {
    setAppliedKeyword(keyword)
    setCurrentPage(1)
  }, [keyword])

  const handleRevokeConfirm = useCallback(async () => {
    if (!revokeTarget) return
    setRevokeLoading(true)
    try {
      const result = revokeCertificateMock(revokeTarget.id, certificates)
      if (!result.ok) {
        showToast(result.error)
        return
      }
      setCertificates((prev) =>
        prev.map((cert) =>
          cert.id === revokeTarget.id ? { ...cert, status: 'revoked' as const } : cert,
        ),
      )
      setRevokeTarget(null)
      showToast('证书已注销')
    } finally {
      setRevokeLoading(false)
    }
  }, [revokeTarget, certificates, showToast])

  const handleAddSave = useCallback(
    (payload: AddCertificatePayload) => {
      setAddLoading(true)
      try {
        const result = addCertificateMock(payload, certificates)
        if (!result.ok) {
          showToast(result.error)
          return
        }

        setFormResetKey((key) => key + 1)
        setSearchField('nickname')
        setKeyword('')
        setAppliedKeyword('')
        setCurrentPage(1)
        setCertificates((prev) => [...prev, result.certificate])
        setActiveTab('list')
        showToast('证书登记成功')
      } finally {
        setAddLoading(false)
      }
    },
    [certificates, showToast],
  )

  return (
    <AdminAccessGuard>
    <main className="flex h-screen overflow-hidden bg-paper text-ink">
      <Sidebar
        items={sidebarItems}
        activeId={activeId}
        onSelect={handlers.onSelect}
        onPin={handlers.onPin}
        onRename={handlers.onRename}
        onDelete={handlers.onDelete}
        onNew={handlers.onNew}
        width={sidebarWidth}
        onWidthChange={setSidebarWidth}
      />

      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-paper">
        <div className="paper-grain sheet-shadow relative mx-auto w-10/12 bg-sheet">
          <div
            className="pointer-events-none sticky top-0 z-0 -mb-[100vh] h-[100vh] overflow-hidden"
            aria-hidden
          >
            <div className="absolute right-0 top-0 aspect-square w-1/2 translate-x-[10%] -translate-y-[10%] opacity-[0.07]">
              <PenWatermark className="size-full" />
            </div>
          </div>

          <div className="relative z-10 mx-auto w-9/12 pb-24 pt-[67px]">
            <article className="flex w-full flex-col">
              <header className="mb-10">
                <h1 className="text-[32px] font-bold leading-normal text-ink">证书管理</h1>
              </header>

              <div className="mt-2" role="tablist" aria-label="证书管理">
                <MainTabs activeTab={activeTab} onChange={setActiveTab} />
              </div>

              <div className="flex min-w-0 flex-col gap-6 overflow-x-hidden border border-t-0 border-hairline-strong bg-sheet px-0 pb-6 pt-6">
                {activeTab === 'list' && (
                  <CertificateSearchToolbar
                    searchField={searchField}
                    keyword={keyword}
                    onSearchFieldChange={setSearchField}
                    onKeywordChange={setKeyword}
                    onSearch={handleSearch}
                  />
                )}

                {activeTab === 'add' ? (
                  <AddCertificateForm
                    key={formResetKey}
                    loading={addLoading}
                    onSave={handleAddSave}
                  />
                ) : !listInitialized ? (
                  <p className="py-10 text-center text-[14px] text-ink-faint">加载中…</p>
                ) : (
                  <>
                    <CertificateTable
                      certificates={paginatedCertificates}
                      issuedAtSortOrder={issuedAtSort}
                      onIssuedAtSortToggle={handleIssuedAtSortToggle}
                      onRevoke={(id) => {
                        const target = certificates.find((item) => item.id === id)
                        if (target) setRevokeTarget(target)
                      }}
                    />
                    <TablePagination
                      showPrev={safePage > 1}
                      showNext={safePage < totalPages}
                      onPrev={handlePrevPage}
                      onNext={handleNextPage}
                    />
                  </>
                )}
              </div>
            </article>
          </div>
        </div>
      </div>

      {revokeTarget && (
        <RevokeConfirmModal
          nickname={revokeTarget.nickname}
          loading={revokeLoading}
          onConfirm={handleRevokeConfirm}
          onCancel={() => {
            if (!revokeLoading) setRevokeTarget(null)
          }}
        />
      )}

      {toastMessage && <GrayToast message={toastMessage} />}
    </main>
    </AdminAccessGuard>
  )
}
