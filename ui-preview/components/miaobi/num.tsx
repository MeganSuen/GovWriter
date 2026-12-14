import { cn } from '@/lib/utils'

/**
 * 中西混排辅助：西文数字、日期、编号统一用衬线体渲染，
 * 并撑开一点左右间距，避免与汉字贴死。
 */
export function Num({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return <span className={cn('num', className)}>{children}</span>
}
