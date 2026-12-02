export function adviceForInsert(aiAdvice) {
  return typeof aiAdvice === 'string' ? aiAdvice.trim() : ''
}

export function isMissingAdviceColumn(error) {
  return /ai_advice/i.test(error?.message || '')
}
