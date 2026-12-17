import { useEffect, useState } from 'react'
import BuildProgress from './BuildProgress'
import { fetchPartListings } from './fetchPartListings'
import { CONCEPT_ONLY_LABEL } from './fitment/presentation'
import { parseAdvisorAdvice } from './parseAdvisorAdvice'
import PartsBinCard from './PartsBinCard'
import { planLineOrder } from './planOrder'
import { planPartName, recommendationBudget } from './vendorPart'
import BrandPhrase from './BrandPhrase'

function cleanUpgradeTitle(title) {
  return String(title || '')
    .replace(/^\d+\.\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
}

function detailLines(details) {
  return (Array.isArray(details) ? details : [])
    .map((line) => String(line).replace(/^-\s*/, '').trim())
    .filter(Boolean)
}

function titlesMatch(part, title) {
  const name = String(part || '').toLowerCase()
  const heading = String(title || '').toLowerCase()
  if (!name || !heading) return false
  return heading.includes(name) || name.includes(heading)
}

function guideSteps(recommendations, upgradeCards) {
  const cards = Array.isArray(upgradeCards) ? upgradeCards : []
  const items = Array.isArray(recommendations) ? recommendations : []
  const used = new Set()
  const steps = items.map((recommendation, index) => {
    const part = planPartName(recommendation)
    let upgradeIndex = cards.findIndex(
      (card, cardIndex) =>
        !used.has(cardIndex) && titlesMatch(part, cleanUpgradeTitle(card.title))
    )
    if (upgradeIndex < 0 && cards[index] && !used.has(index)) upgradeIndex = index
    if (upgradeIndex >= 0) used.add(upgradeIndex)

    const upgrade = upgradeIndex >= 0 ? cards[upgradeIndex] : null
    const details = detailLines(upgrade?.details)
    const reason =
      typeof recommendation?.reason === 'string' ? recommendation.reason.trim() : ''

    return {
      key: `${part || 'step'}-${index}`,
      part,
      recommendation,
      title: part || (upgrade && cleanUpgradeTitle(upgrade.title)) || `Step ${index + 1}`,
      paragraphs: details.length > 0 ? details : reason ? [reason] : [],
      upgradeIndex: upgradeIndex >= 0 ? upgradeIndex : null,
    }
  })

  cards.forEach((card, cardIndex) => {
    if (used.has(cardIndex)) return
    const part = cleanUpgradeTitle(card.title)
    steps.push({
      key: `upgrade-${cardIndex}`,
      part,
      recommendation: part ? { name: part } : null,
      title: part || `Step ${steps.length + 1}`,
      paragraphs: detailLines(card.details),
      upgradeIndex: cardIndex,
    })
  })

  return steps
}

function money(amount) {
  const number = Number(amount)
  if (!Number.isFinite(number) || number <= 0) return '—'
  return `$${Math.round(number).toLocaleString('en-US')}`
}

function sheetText(value) {
  const text = String(value || '').trim()
  return text || '—'
}

const EMPHASIS =
  /(\$[\d,]+(?:\.\d+)?|\d+(?:\.\d+)?(?:\s+to\s+\d+(?:\.\d+)?)?\s+inches?)/gi

function GuideText({ text }) {
  const value = String(text)
  const nodes = []
  let cursor = 0

  for (const match of value.matchAll(EMPHASIS)) {
    const start = match.index ?? 0
    if (start > cursor) nodes.push(value.slice(cursor, start))
    nodes.push(<b key={`${start}-${match[0]}`}>{match[0]}</b>)
    cursor = start + match[0].length
  }

  if (cursor < value.length) nodes.push(value.slice(cursor))
  return <>{nodes}</>
}

function PartSlot({ listing, index, vehicleName }) {
  if (!listing || listing.state === 'loading') {
    return (
      <article className="bin-card bin-card-status" aria-busy="true">
        <div className="bin-label">PARTS BIN · EBAY</div>
        <p>Looking up the live eBay listing for this step…</p>
      </article>
    )
  }

  if (listing.state === 'error') {
    return (
      <article className="bin-card bin-card-status">
        <div className="bin-label">PARTS BIN · EBAY</div>
        <p>{listing.error || 'Could not search eBay for parts.'}</p>
      </article>
    )
  }

  if (!listing.item) {
    return (
      <article className="bin-card bin-card-status">
        <div className="bin-label">PARTS BIN · EBAY</div>
        <p>No matching eBay listing for this step.</p>
      </article>
    )
  }

  return (
    <PartsBinCard
      item={listing.item}
      index={index}
      launchPlatform={listing.launchPlatform}
      vehicleName={vehicleName}
    />
  )
}

function UpgradePhoto({
  index,
  title,
  photo,
  onUpgradePhotoChange,
  onRemoveUpgradePhoto,
}) {
  if (index == null) return null

  return (
    <div className="upgrade-photo-section">
      {photo ? (
        <div className="upgrade-photo-preview">
          <img src={photo} alt={`${title} reference`} className="upgrade-photo-img" />
          <p className="concept-only-label">{CONCEPT_ONLY_LABEL}</p>
          <button
            type="button"
            className="remove-photo-btn"
            onClick={() => onRemoveUpgradePhoto(index)}
          >
            Remove Photo
          </button>
        </div>
      ) : (
        <label className="upgrade-photo-upload">
          <span className="upload-icon">📸</span>
          <span className="upload-text">Add photo for this upgrade</span>
          <input
            type="file"
            accept="image/*"
            onChange={(event) => onUpgradePhotoChange(event, index)}
          />
        </label>
      )}
    </div>
  )
}

export default function BuildGuide({
  year,
  make,
  model,
  trim,
  bodyStyle,
  engine,
  goal,
  budget,
  recommendations,
  aiAdvice,
  upgradePhotos,
  onUpgradePhotoChange,
  onRemoveUpgradePhoto,
  onSave,
  canSave,
  saveTitle,
  onOpenPart,
}) {
  const parsed = parseAdvisorAdvice(aiAdvice)
  const steps = guideSteps(recommendations, parsed.upgradeCards)
  const partKey = steps.map((step) => step.part).join('\u001f')
  const searchKey = [partKey, year, make, model, trim, bodyStyle, engine].join('|')
  const [listings, setListings] = useState({})
  const [listingKey, setListingKey] = useState(searchKey)

  if (listingKey !== searchKey) {
    const parts = [...new Set(partKey.split('\u001f').filter(Boolean))]
    setListingKey(searchKey)
    setListings(Object.fromEntries(parts.map((part) => [part, { state: 'loading' }])))
  }
  const vehicleName = [year, model].filter((value) => String(value || '').trim()).join(' ')
  const vehicleLine = [year, make, model, trim].filter((value) => String(value || '').trim()).join(' ')
  const buildBudget = Number(budget) || 0
  const estimated = (Array.isArray(recommendations) ? recommendations : []).reduce(
    (sum, recommendation) => sum + recommendationBudget(recommendation, buildBudget),
    0
  )
  const headline = steps.map((step) => step.part || step.title).filter(Boolean)
  const lead = headline[0] || 'Build guide'
  const emphasis = headline[1] || goal || 'Your plan'
  const notices = [
    ...new Set(
      Object.values(listings)
        .map((listing) => listing?.notice)
        .filter(Boolean)
    ),
  ]

  useEffect(() => {
    const parts = [...new Set(partKey.split('\u001f').filter(Boolean))]
    if (parts.length === 0) return undefined

    let cancelled = false

    parts.forEach((part) => {
      fetchPartListings({
        year,
        make,
        model,
        trim,
        bodyStyle,
        engine,
        part,
      }).then((result) => {
        if (cancelled) return
        setListings((current) => ({
          ...current,
          [part]: {
            state: result.ok ? 'ready' : 'error',
            item: result.items?.[0] || null,
            launchPlatform: result.launchPlatform === true,
            error: result.error || '',
            notice: result.notice || '',
          },
        }))
      })
    })

    return () => {
      cancelled = true
    }
  }, [searchKey, partKey, year, make, model, trim, bodyStyle, engine])

  return (
    <section className="build-guide" id="build-guide" aria-label="Build guide">
      <div className="build-sheet">
        <div className="build-sheet-title">Build sheet</div>
        <div className="build-sheet-grid">
          <div>
            <div className="sheet-k">Vehicle</div>
            <div className="sheet-v">{sheetText(vehicleLine)}</div>
          </div>
          <div>
            <div className="sheet-k">Engine</div>
            <div className="sheet-v">{sheetText(engine)}</div>
          </div>
          <div>
            <div className="sheet-k">Body</div>
            <div className="sheet-v">{sheetText(bodyStyle)}</div>
          </div>
          <div>
            <div className="sheet-k">Budget</div>
            <div className="sheet-v">{money(buildBudget)}</div>
          </div>
          <div>
            <div className="sheet-k">Style</div>
            <div className="sheet-v">{sheetText(goal)}</div>
          </div>
        </div>
      </div>

      <div className="guide-heading">
        <div>
          <p className="guide-job">Job 01 / {sheetText(goal)}</p>
          <h1 className="guide-title">
            {lead}
            <br />
            <em>{emphasis}</em>
          </h1>
        </div>
        <div className="guide-specs">
          <div className="guide-spec">
            <div className="sheet-k">Est. parts</div>
            <div className="sheet-v">{money(estimated || buildBudget)}</div>
          </div>
          <div className="guide-spec">
            <div className="sheet-k">Goal</div>
            <div className="sheet-v">{sheetText(goal)}</div>
          </div>
        </div>
      </div>

      <BuildProgress recommendations={recommendations} budget={budget} goal={goal} />

      <div className="save-build-row">
        <button
          type="button"
          className="save-build-button"
          disabled={!canSave}
          onClick={onSave}
          title={saveTitle}
        >
          Save Build to My Garage
        </button>
      </div>

      <div className="guide-flow">
        {parsed.summaryLines.length > 0 && (
          <article className="guide-panel guide-panel-wide">
            <div className="guide-step">
              <h2>
                <BrandPhrase>PWBI AI Garage Advisor</BrandPhrase>
              </h2>
            </div>
            <p className="guide-kicker">Advisor summary</p>
            {parsed.summaryLines.map((line, index) => (
              <p key={index}>
                <GuideText text={line} />
              </p>
            ))}
          </article>
        )}

        {notices.map((notice) => (
          <p className="parts-fit-note" role="status" key={notice}>
            {notice}
          </p>
        ))}

        {steps.map((step, index) => {
          const order = planLineOrder(step.recommendation)
          const allocated = recommendationBudget(step.recommendation, buildBudget)
          const flip = index % 2 === 1
          const listing = step.part ? listings[step.part] : null

          return (
            <div className={flip ? 'guide-row flip' : 'guide-row'} key={step.key}>
              <article className="guide-panel">
                <div className="guide-step">
                  <div className="guide-step-n">Step {String(index + 1).padStart(2, '0')}</div>
                  <h2>{step.title}</h2>
                  {order.badge ? <span className="plan-line-ordered">{order.badge}</span> : null}
                </div>
                {step.paragraphs.map((paragraph, paragraphIndex) => (
                  <p key={paragraphIndex}>
                    <GuideText text={paragraph} />
                  </p>
                ))}
                {allocated > 0 &&
                !step.paragraphs.some((paragraph) => /\$\d/.test(paragraph)) ? (
                  <p className="guide-budget">Estimated budget {money(allocated)}</p>
                ) : null}
                {order.orderedNote ? (
                  <p className="plan-line-ordered-note">{order.orderedNote}</p>
                ) : null}
                <UpgradePhoto
                  index={step.upgradeIndex}
                  title={step.title}
                  photo={upgradePhotos?.[step.upgradeIndex]}
                  onUpgradePhotoChange={onUpgradePhotoChange}
                  onRemoveUpgradePhoto={onRemoveUpgradePhoto}
                />
                {step.part ? (
                  <button
                    type="button"
                    className="guide-more"
                    onClick={() => onOpenPart(step.recommendation)}
                  >
                    More listings
                  </button>
                ) : null}
              </article>
              {step.part ? (
                <PartSlot listing={listing} index={index} vehicleName={vehicleName} />
              ) : (
                <article className="bin-card bin-card-status">
                  <div className="bin-label">PARTS BIN · EBAY</div>
                  <p>This step does not name a part to search.</p>
                </article>
              )}
            </div>
          )
        })}

        {parsed.horsepowerLines.length > 0 && (
          <article className="guide-panel guide-panel-wide">
            <div className="guide-step">
              <h2>Horsepower assessment</h2>
            </div>
            {parsed.horsepowerLines.map((line, index) => (
              <p key={index}>
                <GuideText text={line.replace(/^-\s*/, '')} />
              </p>
            ))}
          </article>
        )}

        {parsed.warningLines.length > 0 && (
          <article className="guide-panel guide-panel-wide guide-warning">
            <div className="guide-step">
              <h2>Modification to wait on</h2>
            </div>
            {parsed.warningLines.map((line, index) => (
              <p key={index}>
                <GuideText text={line.replace(/^-\s*/, '')} />
              </p>
            ))}
          </article>
        )}
      </div>
    </section>
  )
}
