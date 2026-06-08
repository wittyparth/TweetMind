interface ErrorCardProps {
  message: string
  onRetry: () => void
}

export function ErrorCard({ message, onRetry }: ErrorCardProps) {
  return (
    <div className="tm-error-card">
      <div className="tm-error-icon">⚠️</div>
      <p className="tm-error-msg">{message}</p>
      <button className="tm-retry-btn" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}
