import BrandPhrase from './BrandPhrase'

const VIEWS = [
  { id: 'build', label: 'My Build' },
  { id: 'guide', label: 'Build Guide' },
  { id: 'parts', label: 'Saved Parts' },
]

export default function WorkshopChrome({ view, onView, onOpenGarage, children }) {
  return (
    <>
      <div className="night-bg" aria-hidden="true" />
      <div className="night-scrim" aria-hidden="true" />
      <div className="workshop-wrap">
        <header className="workshop-bar">
          <span className="rivet tl" aria-hidden="true" />
          <span className="rivet bl" aria-hidden="true" />
          <span className="rivet tr" aria-hidden="true" />
          <span className="rivet br" aria-hidden="true" />
          <button type="button" className="workshop-brand" onClick={() => onView('build')}>
            <span className="workshop-logo" aria-hidden="true">
              <span className="brand-p">P</span>W
            </span>
            <span className="workshop-brandname">
              <BrandPhrase>PWBI</BrandPhrase> <span className="brand-lime">AI GARAGE</span>
            </span>
          </button>
          <nav className="workshop-nav" aria-label="Garage">
            {VIEWS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={view === item.id ? 'is-active' : undefined}
                aria-current={view === item.id ? 'page' : undefined}
                onClick={() => onView(item.id)}
              >
                {item.label}
              </button>
            ))}
            <button type="button" onClick={onOpenGarage}>
              Garage 3D
            </button>
          </nav>
        </header>
        {children}
        <div className="hazard-stripe" aria-hidden="true" />
        <footer className="workshop-footer">
          <span>Live eBay listings. Confirm the fit on the listing before you buy.</span>
          <span>
            <BrandPhrase>PWBI AI Garage</BrandPhrase>
            {' · '}
            Houston Night Garage
          </span>
        </footer>
        <div className="workshop-signs">
          <div className="neon soft teal">
            <BrandPhrase>PWBI</BrandPhrase>
          </div>
          <div className="neon soft lime">KAIZEN</div>
          <div className="neon soft teal">INNOVATION LABS</div>
        </div>
      </div>
    </>
  )
}
