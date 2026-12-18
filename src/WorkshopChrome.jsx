import BrandPhrase from './BrandPhrase'

const VIEWS = [
  { id: 'build', label: 'My Build' },
  { id: 'guide', label: 'Build Guide' },
  { id: 'parts', label: 'Saved Parts' },
]

export default function WorkshopChrome({
  view,
  onView,
  onOpenGarage,
  garage3dOpen = false,
  garage3dCurrent = false,
  children,
}) {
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
            <button
              type="button"
              className={`garage3d-link ${garage3dOpen ? 'is-preview' : 'is-construction'}${garage3dCurrent ? ' is-current' : ''}`}
              disabled={!garage3dOpen}
              aria-current={garage3dCurrent ? 'page' : undefined}
              onClick={garage3dOpen ? onOpenGarage : undefined}
            >
              <span className="garage3d-link-label">Garage 3D</span>
              <span className={`garage3d-tag ${garage3dOpen ? 'is-preview' : 'is-construction'}`}>
                {garage3dOpen ? 'Private preview' : 'Under construction'}
              </span>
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
            <BrandPhrase>PWBI</BrandPhrase> Innovation Labs
          </div>
        </div>
      </div>
    </>
  )
}
