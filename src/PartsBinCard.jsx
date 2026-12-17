import { useState } from 'react'
import { presentItemFitment } from './fitment/presentation.js'
import { fitsYourLabel, formatPartPrice, partsMeta } from './partsDisplay'

function PhotoFallback() {
  return (
    <div className="bin-thumb bin-thumb-empty" aria-hidden="true">
      <svg viewBox="0 0 64 64" width="46" height="46" focusable="false">
        <rect x="6" y="14" width="52" height="38" rx="4" fill="none" stroke="#00384A" strokeWidth="3" />
        <circle cx="22" cy="28" r="5" fill="none" stroke="#00384A" strokeWidth="3" />
        <path d="M8 46l14-12 8 8 8-6 18 14" fill="none" stroke="#00A7C8" strokeWidth="3" />
      </svg>
      <span>No photo</span>
    </div>
  )
}

function ListingPhoto({ src, alt = '' }) {
  const [failed, setFailed] = useState(false)

  if (!src || failed) return <PhotoFallback />

  return (
    <div className="bin-thumb">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </div>
  )
}

export default function PartsBinCard({
  item,
  index = 0,
  launchPlatform = false,
  vehicleName = '',
}) {
  const presentation = presentItemFitment({
    status: item?.fitmentStatus,
    source: item?.fitmentSource,
    launchPlatform,
  })
  const fits = fitsYourLabel(Boolean(presentation.badge), vehicleName)
  const label = `PARTS BIN · EBAY ${String(index + 1).padStart(2, '0')}`
  const meta = partsMeta(item)

  return (
    <article className="bin-card">
      <i className="bin-bolt tl" aria-hidden="true" />
      <i className="bin-bolt tr" aria-hidden="true" />
      <i className="bin-bolt bl" aria-hidden="true" />
      <i className="bin-bolt br" aria-hidden="true" />
      <div className="bin-label">{label}</div>
      <ListingPhoto src={item?.imageUrl || ''} alt="" />
      <h3 className="bin-title">{item?.title}</h3>
      <div className="bin-meta">
        <div className="bin-price">{formatPartPrice(item?.price)}</div>
        {meta ? <div className="bin-cond">{meta}</div> : null}
      </div>
      {fits ? (
        <p className="bin-fits" title="eBay confirmed this listing fits this vehicle.">
          ✓ {fits}
        </p>
      ) : null}
      {presentation.note ? <p className="bin-fit-note">{presentation.note}</p> : null}
      {item?.itemWebUrl ? (
        <a
          className="bin-btn"
          href={item.itemWebUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          View on eBay
        </a>
      ) : null}
    </article>
  )
}
