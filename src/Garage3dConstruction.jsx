import BrandPhrase from './BrandPhrase'

export default function Garage3dConstruction({ onBack, checking = false }) {
  return (
    <section className="garage3d-hold" aria-labelledby="garage3d-hold-title">
      <p className="guide-kicker">
        <BrandPhrase>PWBI</BrandPhrase>
        {' · '}
        3D GARAGE
      </p>
      <h1 id="garage3d-hold-title">
        {checking ? 'Checking the bay' : 'Under construction'}
      </h1>
      {checking ? (
        <p className="garage3d-hold-copy" role="status">
          One moment while the garage checks the signed-in account.
        </p>
      ) : (
        <>
          <p className="garage3d-hold-copy">
            This bay is closed while the 3D Garage is being built.
            The vehicle models stay parked, and this screen does not open the viewer.
          </p>
          <button type="button" className="garage3d-back" onClick={onBack}>
            Back to AI Garage
          </button>
        </>
      )}
    </section>
  )
}
