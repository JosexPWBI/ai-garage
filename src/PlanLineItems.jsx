import { planPartName, recommendationBudget } from './vendorPart'

export default function PlanLineItems({
  recommendations,
  totalBudget,
  onOpenPart,
}) {
  const items = Array.isArray(recommendations) ? recommendations : []
  if (items.length === 0) return null

  const canOpen = typeof onOpenPart === 'function'

  return (
    <div className="plan-line-section">
      {canOpen && (
        <p className="plan-line-help">
          Choose an item to find that part for this car.
        </p>
      )}
      <ul className="plan-line-list">
        {items.map((recommendation, index) => {
          const name = planPartName(recommendation)
          const title = name || `Recommendation ${index + 1}`
          const budget = recommendationBudget(recommendation, totalBudget)
          const reason =
            typeof recommendation?.reason === 'string'
              ? recommendation.reason.trim()
              : ''
          const content = (
            <>
              <span className="plan-line-name">
                {index + 1}. {title}
              </span>
              <span className="plan-line-budget">
                Estimated Budget: $
                {budget.toLocaleString()}
              </span>
              {reason ? (
                <span className="plan-line-reason">{reason}</span>
              ) : null}
              {canOpen && name ? (
                <span className="plan-line-action">Find this part</span>
              ) : null}
            </>
          )

          if (!canOpen || !name) {
            return (
              <li key={`${title}-${index}`}>
                <div className="plan-line-item-static">{content}</div>
              </li>
            )
          }

          return (
            <li key={`${name}-${index}`}>
              <button
                type="button"
                className="plan-line-item"
                data-part={name}
                onClick={() => onOpenPart(recommendation)}
              >
                {content}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
