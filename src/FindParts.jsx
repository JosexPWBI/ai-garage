import { useEffect, useRef, useState } from 'react'
import { apiUrl } from './apiOrigin'
import FitmentFields from './FitmentFields'
import { supabase } from './supabaseClient'
import { savedGarageCar } from './savedGarageCar'
import {
  FITMENT_LATER_NOTE,
  presentItemFitment,
} from './fitment/presentation.js'

function readSavedBuilds() {
  try {
    return JSON.parse(localStorage.getItem('pwbiSavedBuilds') || '[]')
  } catch {
    return []
  }
}

function formatPartPrice(price) {
  if (!price || typeof price.value !== 'string' || typeof price.currency !== 'string') {
    return 'Price unavailable'
  }

  const amount = Number(price.value)
  if (!Number.isFinite(amount)) return 'Price unavailable'

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: price.currency,
    }).format(amount)
  } catch {
    return `${price.value} ${price.currency}`
  }
}

function partsMeta(item) {
  return [
    item.condition,
    item.shipping,
    item.seller ? `Seller ${item.seller}` : '',
  ]
    .filter((value) => typeof value === 'string' && value.trim())
    .join(' · ')
}

function fitmentVehicleLine(vehicle) {
  if (!vehicle?.launchPlatform || !vehicle?.resolved) return ''

  return [
    vehicle.year,
    vehicle.make,
    vehicle.model,
    vehicle.trim,
    vehicle.bodyStyle,
    vehicle.engine,
  ]
    .filter((value) => typeof value === 'string' && value.trim())
    .join(' ')
}

function FitmentMarks({ item, launchPlatform }) {
  const presentation = presentItemFitment({
    status: item?.fitmentStatus,
    source: item?.fitmentSource,
    launchPlatform,
  })

  return (
    <>
      {presentation.badge && (
        <p className="parts-fit-badge">{presentation.badge}</p>
      )}
      {presentation.note && (
        <p className="parts-fit-note">{presentation.note}</p>
      )}
    </>
  )
}

function PartPhoto({ src }) {
  const [failed, setFailed] = useState(false)

  if (!src || failed) {
    return (
      <div className="parts-photo-fallback" aria-hidden="true">
        No photo
      </div>
    )
  }

  return (
    <img
      src={src}
      alt=""
      onError={() => setFailed(true)}
    />
  )
}

export default function FindParts({
  year = '',
  make = '',
  model = '',
  trim: trimProp = '',
  bodyStyle: bodyProp = '',
  engine: engineProp = '',
  user = null,
}) {
  const [storedCar, setStoredCar] = useState(() => savedGarageCar(readSavedBuilds()))
  const [carOverride, setCarOverride] = useState(null)
  const [partTerm, setPartTerm] = useState('')
  const [trim, setTrim] = useState('')
  const [bodyStyle, setBodyStyle] = useState('')
  const [engine, setEngine] = useState('')
  const [partsLoading, setPartsLoading] = useState(false)
  const [partsError, setPartsError] = useState('')
  const [partsResults, setPartsResults] = useState(null)
  const [fitmentNotice, setFitmentNotice] = useState('')
  const [fitmentVehicle, setFitmentVehicle] = useState('')
  const [excludedCount, setExcludedCount] = useState(0)
  const [launchPlatform, setLaunchPlatform] = useState(false)
  const partsEditedRef = useRef(false)
  const specsEditedRef = useRef(false)
  const formCar =
    year.trim() && make.trim() && model.trim()
      ? { year: year.trim(), make: make.trim(), model: model.trim() }
      : null
  const activeCar = carOverride || formCar || storedCar || {
    year: '',
    make: '',
    model: '',
  }
  const partsYear = activeCar.year
  const partsMake = activeCar.make
  const partsModel = activeCar.model
  const prefillTrim = formCar ? trimProp : storedCar?.trim || ''
  const prefillBody = formCar ? bodyProp : storedCar?.bodyStyle || ''
  const prefillEngine = formCar ? engineProp : storedCar?.engine || ''

  useEffect(() => {
    if (specsEditedRef.current) return
    setTrim(prefillTrim)
    setBodyStyle(prefillBody)
    setEngine(prefillEngine)
  }, [prefillTrim, prefillBody, prefillEngine])

  useEffect(() => {
    if (!user) return
    let cancelled = false

    async function loadLatestCar() {
      if (partsEditedRef.current) return
      if (year.trim() && make.trim() && model.trim()) return

      const { data, error: loadError } = await supabase
        .from('Builds')
        .select('year, make, model, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)

      if (cancelled || loadError || partsEditedRef.current) return
      if (year.trim() && make.trim() && model.trim()) return

      const car = savedGarageCar(data)
      if (!car) return
      setStoredCar(car)
    }

    loadLatestCar()

    return () => {
      cancelled = true
    }
  }, [user, year, make, model])

  function editCar(field) {
    return (event) => {
      partsEditedRef.current = true
      specsEditedRef.current = true
      if (field === 'year' || field === 'make' || field === 'model') {
        setTrim('')
        setEngine('')
      }
      setCarOverride({
        year: partsYear,
        make: partsMake,
        model: partsModel,
        [field]: event.target.value,
      })
    }
  }

  async function handlePartsSearch() {
    setPartsError('')
    const nextYear = partsYear.trim()
    const nextMake = partsMake.trim()
    const nextModel = partsModel.trim()
    const nextPart = partTerm.trim()
    const nextTrim = trim.trim()
    const nextBody = bodyStyle.trim()
    const nextEngine = engine.trim()

    if (!nextYear || !nextMake || !nextModel || !nextPart) {
      setPartsError('Enter a year, make, model, and the part you need.')
      return
    }

    setPartsLoading(true)
    setPartsResults(null)
    setFitmentNotice('')
    setFitmentVehicle('')
    setExcludedCount(0)
    setLaunchPlatform(false)

    try {
      const params = new URLSearchParams({
        year: nextYear,
        make: nextMake,
        model: nextModel,
        part: nextPart,
      })
      if (nextTrim) params.set('trim', nextTrim)
      if (nextBody) params.set('bodyStyle', nextBody)
      if (nextEngine) params.set('engine', nextEngine)
      const response = await fetch(
        apiUrl(`/api/parts-search?${params.toString()}`)
      )

      let data = null
      try {
        data = await response.json()
      } catch {
        data = null
      }

      if (!response.ok) {
        const message = typeof data?.error === 'string' ? data.error.trim() : ''
        throw new Error(
          message.length > 0 && message.length <= 180
            ? message
            : 'Could not search eBay for parts.'
        )
      }

      const nextLaunch = data?.fitment?.launchPlatform === true
      const notice =
        data?.fitment?.notice === FITMENT_LATER_NOTE ? FITMENT_LATER_NOTE : ''
      const excluded = Number(data?.fitment?.excluded)

      setLaunchPlatform(nextLaunch)
      setFitmentNotice(notice)
      setFitmentVehicle(fitmentVehicleLine(data?.vehicle))
      setExcludedCount(Number.isFinite(excluded) && excluded > 0 ? excluded : 0)
      setPartsResults(
        (Array.isArray(data?.items) ? data.items : []).filter((item) =>
          presentItemFitment({
            status: item?.fitmentStatus,
            source: item?.fitmentSource,
            launchPlatform: nextLaunch,
          }).include
        )
      )
    } catch (error) {
      if (error instanceof TypeError) {
        setPartsError('Could not reach the parts search. Please try again.')
      } else {
        const message = error instanceof Error ? error.message : ''
        setPartsError(
          message && message.length <= 180
            ? message
            : 'Could not search eBay for parts.'
        )
      }
      setPartsResults(null)
      setFitmentNotice('')
      setFitmentVehicle('')
      setExcludedCount(0)
      setLaunchPlatform(false)
    } finally {
      setPartsLoading(false)
    }
  }

  return (
    <div className="garage-card parts-card" id="find-parts">
      <div className="form-heading">
        <p className="form-kicker">EBAY PARTS</p>
        <h2>Find Parts</h2>
        <p className="form-intro">
          Search eBay for a part for this car. A fit badge appears only when
          eBay confirms the listing. Trim and engine lists use eBay's catalog
          for the supported cars. The year, make, and model start from the
          build form, or from your newest saved garage car.
        </p>
      </div>

      <div className="vehicle-grid">
        <label>
          Year
          <input
            type="text"
            inputMode="numeric"
            maxLength={4}
            placeholder="2004"
            value={partsYear}
            onChange={editCar('year')}
          />
        </label>

        <label>
          Make
          <input
            type="text"
            maxLength={40}
            placeholder="Honda"
            value={partsMake}
            onChange={editCar('make')}
          />
        </label>

        <label>
          Model
          <input
            type="text"
            maxLength={60}
            placeholder="Accord"
            value={partsModel}
            onChange={editCar('model')}
          />
        </label>

        <FitmentFields
          year={partsYear}
          make={partsMake}
          model={partsModel}
          trim={trim}
          bodyStyle={bodyStyle}
          engine={engine}
          onTrimChange={(event) => {
            specsEditedRef.current = true
            setTrim(event.target.value)
          }}
          onBodyStyleChange={(event) => {
            specsEditedRef.current = true
            setBodyStyle(event.target.value)
          }}
          onEngineChange={(event) => {
            specsEditedRef.current = true
            setEngine(event.target.value)
          }}
        />
      </div>

      <label>
        Part
        <input
          type="text"
          maxLength={80}
          placeholder="front brake rotors"
          value={partTerm}
          onChange={(event) => setPartTerm(event.target.value)}
        />
        <span className="field-help">
          Listings open on eBay in a new tab.
        </span>
      </label>

      <button
        className="build-button"
        type="button"
        onClick={handlePartsSearch}
        disabled={partsLoading}
      >
        {partsLoading ? 'Searching eBay...' : 'Search'}
      </button>

      {partsLoading && (
        <div className="loading-panel" role="status">
          <div className="loading-dot"></div>
          <p>Looking up matching eBay listings...</p>
        </div>
      )}

      {partsError && (
        <p className="form-error" role="alert">
          {partsError}
        </p>
      )}

      {fitmentNotice && (
        <p className="parts-fit-note" role="status">
          {fitmentNotice}
        </p>
      )}

      {fitmentVehicle && (
        <p className="parts-fit-vehicle" role="status">
          Fitment vehicle: {fitmentVehicle}
        </p>
      )}

      {partsResults && partsResults.length === 0 && (
        <p className="parts-empty" role="status">
          {excludedCount > 0
            ? 'No listings passed eBay fitment for this car.'
            : 'No matching eBay listings for that part.'}
        </p>
      )}

      {partsResults && partsResults.length > 0 && (
        <div className="parts-results" aria-live="polite">
          {partsResults.map((item, index) => (
            <article
              className="parts-result"
              key={`${item.itemWebUrl || item.title}-${index}`}
            >
              <PartPhoto src={item.imageUrl} />
              <div>
                <FitmentMarks item={item} launchPlatform={launchPlatform} />
                <h3>{item.title}</h3>
                <p className="parts-price">{formatPartPrice(item.price)}</p>
                {partsMeta(item) && (
                  <p className="parts-meta">{partsMeta(item)}</p>
                )}
                {item.itemWebUrl && (
                  <a
                    className="parts-link"
                    href={item.itemWebUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View on eBay
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
