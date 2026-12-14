'use client'

import { ChevronDown, Search } from 'lucide-react'
import {
  CERTIFICATE_SEARCH_FIELD_OPTIONS,
  type CertificateSearchField,
} from '@/lib/certificate'

type CertificateSearchToolbarProps = {
  searchField: CertificateSearchField
  keyword: string
  onSearchFieldChange: (field: CertificateSearchField) => void
  onKeywordChange: (keyword: string) => void
  onSearch: () => void
}

export function CertificateSearchToolbar({
  searchField,
  keyword,
  onSearchFieldChange,
  onKeywordChange,
  onSearch,
}: CertificateSearchToolbarProps) {
  return (
    <div className="w-full px-4">
      <div className="grid w-full grid-cols-[3fr_5fr_2fr] items-center gap-2">
        <div className="relative min-w-0">
          <select
            value={searchField}
            onChange={(event) =>
              onSearchFieldChange(event.target.value as CertificateSearchField)
            }
            className="h-10 w-full appearance-none rounded-md border border-hairline-strong bg-white/80 py-2 pl-3 pr-8 text-[14px] text-ink focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand/25"
          >
            {CERTIFICATE_SEARCH_FIELD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
            aria-hidden
          />
        </div>

        <div className="relative min-w-0">
          <input
            type="text"
            value={keyword}
            onChange={(event) => onKeywordChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onSearch()
            }}
            placeholder="请输入关键字"
            className="h-10 w-full rounded-md border border-hairline-strong bg-paper-sink/60 py-2 pl-3 pr-10 text-[14px] text-ink placeholder:text-ink-faint focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand/25"
          />
          <Search
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
            aria-hidden
          />
        </div>

        <button
          type="button"
          onClick={onSearch}
          className="brand-btn h-10 w-full rounded-lg text-[13px] font-medium"
        >
          搜索
        </button>
      </div>
    </div>
  )
}
