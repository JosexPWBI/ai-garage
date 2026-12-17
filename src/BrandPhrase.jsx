const BRAND_PATTERN =
  /PWBI|PW(?![A-Za-z])|Project(?::)?(?=\s+We\s+Built\s+It)/gi

export default function BrandPhrase({ children, className }) {
  const text = children == null ? '' : String(children)
  const pieces = []
  let cursor = 0

  for (const match of text.matchAll(BRAND_PATTERN)) {
    const start = match.index ?? 0
    if (start > cursor) pieces.push(text.slice(cursor, start))
    const token = match[0]
    pieces.push(
      <span key={`${start}-${token}`}>
        <span className="brand-p">{token.charAt(0)}</span>
        {token.slice(1)}
      </span>
    )
    cursor = start + token.length
  }

  if (cursor < text.length) pieces.push(text.slice(cursor))

  return <span className={className}>{pieces}</span>
}
