export function StatusToast({ message }: { message: string }) {
  return (
    <div
      className="pointer-events-none fixed left-1/2 top-1/2 z-[60] -translate-x-1/2 -translate-y-1/2"
      role="status"
      aria-live="polite"
    >
      <div
        className="min-w-[180px] rounded-2xl px-12 py-6 text-center text-[17px] font-medium text-white"
        style={{
          background: 'rgba(51,63,77,0.92)',
          boxShadow: '0 24px 60px rgba(24,52,86,0.38)',
          backdropFilter: 'blur(2px)',
        }}
      >
        {message}
      </div>
    </div>
  )
}
