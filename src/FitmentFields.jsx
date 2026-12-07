import { useEffect, useMemo, useState } from 'react'
import { apiUrl } from './apiOrigin'
import {
  COMMON_BODY_STYLES,
  launchSpecChoices,
  normalizeVehicle,
} from './fitment/vehicles.js'

function withCurrent(options, current) {
  const value = typeof current === 'string' ? current.trim() : ''
  if (!value || options.includes(value)) return options
  return [value, ...options]
}

function SpecControl({ label, value, onChange, options, placeholder, help }) {
  const choices = options.length > 0 ? withCurrent(options, value) : []

  return (
    <label>
      {label}
      {choices.length > 0 ? (
        <select value={value} onChange={onChange}>
          <option value="">{placeholder}</option>
          {choices.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          maxLength={label === 'Engine' ? 160 : 80}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
        />
      )}
      {help && <span className="field-help">{help}</span>}
    </label>
  )
}

export default function FitmentFields({
  year = '',
  make = '',
  model = '',
  trim = '',
  bodyStyle = '',
  engine = '',
  onTrimChange,
  onBodyStyleChange,
  onEngineChange,
}) {
  const vehicle = useMemo(
    () => normalizeVehicle({ year, make, model }),
    [year, make, model]
  )
  const local = launchSpecChoices(vehicle)
  const [remote, setRemote] = useState(null)
  const launch = Boolean(vehicle.launchPlatform && vehicle.resolved)

  useEffect(() => {
    if (!launch) return undefined

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          year: vehicle.year,
          make: vehicle.make,
          model: vehicle.model,
        })
        if (trim.trim()) params.set('trim', trim.trim())
        if (bodyStyle.trim()) params.set('bodyStyle', bodyStyle.trim())
        const response = await fetch(
          apiUrl(`/api/fitment-options?${params.toString()}`),
          { signal: controller.signal }
        )
        if (!response.ok) return
        const data = await response.json()
        if (!controller.signal.aborted && data?.source === 'ebay') {
          setRemote({
            ...data,
            year: vehicle.year,
            make: vehicle.make,
            model: vehicle.model,
          })
        }
      } catch {
        // The local trim and body lists stay available when eBay is down.
      }
    }, 250)

    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [launch, vehicle.year, vehicle.make, vehicle.model, trim, bodyStyle])

  const remoteReady =
    remote?.source === 'ebay' &&
    remote.year === vehicle.year &&
    remote.make === vehicle.make &&
    remote.model === vehicle.model
  const trimOptions = remoteReady ? remote.trims || [] : local?.trims || []
  const engineOptions = remoteReady ? remote.engines || [] : []
  const bodyOptions =
    remoteReady &&
    Array.isArray(remote.bodyStyles) &&
    remote.bodyStyles.length > 0
      ? remote.bodyStyles
      : local?.bodyStyles || COMMON_BODY_STYLES

  return (
    <>
      <SpecControl
        label="Trim"
        value={trim}
        onChange={onTrimChange}
        options={trimOptions}
        placeholder={launch ? 'Optional' : 'EX (optional)'}
        help={
          remoteReady
            ? 'eBay lists trim and body together, such as EX Sedan 4-Door.'
            : ''
        }
      />
      <SpecControl
        label="Body style"
        value={bodyStyle}
        onChange={onBodyStyleChange}
        options={bodyOptions}
        placeholder={launch ? 'Optional' : 'Sedan (optional)'}
      />
      <SpecControl
        label="Engine"
        value={engine}
        onChange={onEngineChange}
        options={engineOptions}
        placeholder={engineOptions.length > 0 ? 'Optional' : '2.4L (optional)'}
        help={
          launch
            ? 'eBay fitment uses the engine string from its catalog.'
            : ''
        }
      />
    </>
  )
}
