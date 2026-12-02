// The Builds.upgrade_photo_paths column is a text array. The form keeps
// photos in an object keyed by recommendation index, so this lines the
// values up with that order and leaves gaps as empty strings.
export function toUpgradePhotoPaths(upgradePhotos) {
  if (!upgradePhotos || typeof upgradePhotos !== 'object') {
    return []
  }

  const indexes = Object.keys(upgradePhotos)
    .map((key) => Number(key))
    .filter(
      (index) =>
        Number.isInteger(index) &&
        index >= 0 &&
        typeof upgradePhotos[index] === 'string' &&
        upgradePhotos[index].length > 0
    )

  if (indexes.length === 0) {
    return []
  }

  const length = Math.max(...indexes) + 1

  return Array.from({ length }, (_, index) =>
    typeof upgradePhotos[index] === 'string' ? upgradePhotos[index] : ''
  )
}
