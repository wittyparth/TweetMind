// Shared skeleton loading card used inside all TweetMind panels

export function SkeletonCard() {
  return (
    <div className="tm-skeleton-card">
      <div className="tm-variant-header">
        <div className="tm-skel tm-skel-badge" />
      </div>
      <div className="tm-skel tm-skel-line full" style={{ marginBottom: 6 }} />
      <div className="tm-skel tm-skel-line med" style={{ marginBottom: 6 }} />
      <div className="tm-skel tm-skel-line short" />
    </div>
  )
}
