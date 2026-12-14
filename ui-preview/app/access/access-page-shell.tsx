import '@/app/public-entry/public-entry.css'

export type PublicEntryVariant = 'login' | 'available' | 'unavailable'

type AccessPageShellProps = {
  variant: PublicEntryVariant
  ariaLabel: string
  children: React.ReactNode
}

export function AccessPageShell({ variant, ariaLabel, children }: AccessPageShellProps) {
  const showHero = variant === 'login' || variant === 'available'

  return (
    <div className="public-entry-page">
      <div className="scene-continuation" aria-hidden="true" />

      <section className="page" data-page={variant} aria-label={ariaLabel}>
        <div className="scenery" aria-hidden="true" />

        <p className="eyebrow">用 AI 赋能更好的文稿工作</p>

        {showHero && <p className="hero-art" aria-hidden="true">让每一份文稿，都经得起推敲！</p>}

        <main className="auth-stage">{children}</main>


      </section>
    </div>
  )
}
