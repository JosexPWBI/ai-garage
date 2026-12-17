export function formatPartPrice(price) {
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

export function partsMeta(item) {
  return [item?.condition, item?.shipping, item?.seller ? `Seller ${item.seller}` : '']
    .filter((value) => typeof value === 'string' && value.trim())
    .join(' · ')
}

export function fitsYourLabel(confirmed, vehicleName) {
  if (!confirmed) return ''
  const name = String(vehicleName || '').trim()
  return name ? `Fits your ${name}` : 'Fits your car'
}
