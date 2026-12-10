import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import './App.css'
import vehicleData from './VehicleData'
import { supabase } from './supabaseClient'
import MyGarage from './MyGarage'
import MemberProfile from './MemberProfile'
import BuildProgress from './BuildProgress'
import { toUpgradePhotoPaths } from './upgradePhotoPaths'
import { findVehicleProfile } from './vehicleProfile'
import { parseAdvisorAdvice } from './parseAdvisorAdvice'
import {
  adviceForInsert,
  isMissingAdviceColumn,
  isMissingVehicleSpecColumn,
} from './buildAdvice'
import FitmentFields from './FitmentFields'
import {
  countGuestUse,
  guestLimitMessage,
  guestUsesLeft,
} from './guestAdviceLimit'
import FindParts from './FindParts'
import PlanLineItems from './PlanLineItems'
import {
  recommendationsForSave,
  recommendationsKeptFromSave,
  savedBuildsForBackup,
} from './planOrder'
import { planPartFocus } from './vendorPart'
import { CONCEPT_ONLY_LABEL } from './fitment/presentation'

// Capture only recovery state before the auth client consumes the URL fragment.
const recoveryParams = new URLSearchParams(window.location.hash.slice(1))
const recoveryRequested = recoveryParams.get('type') === 'recovery'
const recoveryLinkError = recoveryParams.has('error')
const VehicleViewer = lazy(() => import('./VehicleViewer'))

function App() {
  const [showViewer, setShowViewer] = useState(false)
  const [year, setYear] = useState('')
  const [make, setMake] = useState('')
  const [model, setModel] = useState('')
  const [trim, setTrim] = useState('')
  const [bodyStyle, setBodyStyle] = useState('')
  const [engine, setEngine] = useState('')
  const [goal, setGoal] = useState('Daily Driver')
  const [horsepowerGoal, setHorsepowerGoal] = useState('')
  const [budget, setBudget] = useState('')
  const [notes, setNotes] = useState('')
  const [photo, setPhoto] = useState(null)
  const [showBuild, setShowBuild] = useState(false)
  const [error, setError] = useState('')
  const [aiAdvice, setAiAdvice] = useState('')
  const [loading, setLoading] = useState(false)
  const [user, setUser] = useState(null)
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [recovering, setRecovering] = useState(recoveryRequested)
  const [recoveryReady, setRecoveryReady] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  const [recoveryMessage, setRecoveryMessage] = useState(
    recoveryLinkError ? 'This recovery link is invalid or expired. Request a new link below.' : ''
  )
  const [showMyGarage, setShowMyGarage] = useState(false)
  const [showMemberProfile, setShowMemberProfile] = useState(false)
  const [upgradePhotos, setUpgradePhotos] = useState({})
  const [partRequest, setPartRequest] = useState(null)

  const buildSectionRef = useRef(null)
  const partRequestId = useRef(0)

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      setUser(data.session?.user ?? null)
      if (recoveryRequested) {
        setRecoveryReady(Boolean(data.session) && !sessionError)
        if (!data.session || sessionError) {
          setRecovering(false)
          setRecoveryMessage('This recovery link is invalid or expired. Request a new link below.')
        }
      }
    })
    if (recoveryLinkError) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (_event === 'PASSWORD_RECOVERY') {
        setRecovering(true)
        setRecoveryReady(Boolean(session))
        setRecoveryMessage('')
        setShowMyGarage(false)
        setShowMemberProfile(false)
      }
      if (_event === 'SIGNED_OUT') {
        setRecoveryReady(false)
        setNewPassword('')
        setConfirmPassword('')
      }
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [])

  async function handlePasswordRecovery() {
    if (recoveryBusy) return
    if (!authEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authEmail.trim())) {
      setRecoveryMessage('Enter your account email first.')
      return
    }
    setRecoveryBusy(true)
    setRecoveryMessage('')
    try {
      // Use the configured live Site URL, including for dashboard-issued links.
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(authEmail.trim())
      setRecoveryMessage(resetError ? resetError.message :
        'If this email has an account, a reset link is on its way. Use the newest email and open the link once.')
    } catch {
      setRecoveryMessage('Could not reach the sign-in service. Please try again.')
    } finally {
      setRecoveryBusy(false)
    }
  }

  async function handleNewPassword(event) {
    event.preventDefault()
    if (recoveryBusy || !recoveryReady) return
    if (newPassword.length < 8) {
      setRecoveryMessage('Use at least 8 characters for your new password.')
      return
    }
    if (newPassword !== confirmPassword) {
      setRecoveryMessage('The passwords do not match.')
      return
    }
    setRecoveryBusy(true)
    setRecoveryMessage('')
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword })
      if (updateError) {
        setRecoveryMessage(updateError.message)
        return
      }
      setNewPassword('')
      setConfirmPassword('')
      setAuthPassword('')
      setRecovering(false)
      setRecoveryReady(false)
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
      setRecoveryMessage('Your password has been updated. You can now use it to sign in.')
    } catch {
      setRecoveryMessage('Could not update your password. Please try again.')
    } finally {
      setRecoveryBusy(false)
    }
  }

  async function handleSignUp() {
    setError('')

    const { error } = await supabase.auth.signUp({
      email: authEmail,
      password: authPassword,
    })

    if (error) {
      setError(error.message)
      return
    }

    setError('Check your email to confirm your account.')
  }

  async function handleSignIn() {
    setError('')

    const { error } = await supabase.auth.signInWithPassword({
      email: authEmail,
      password: authPassword,
    })

    if (error) {
      setError(error.message)
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut()
  }

  async function handleSaveBuild() {
    setError('')

    if (!user) {
      setError('Please log in before saving a build.')
      return
    }

    const recommendationsWithBudget = recommendationsForSave(
      recommendations,
      buildBudget
    )

    const spec = {
      trim: trim.trim(),
      body_style: bodyStyle.trim(),
      engine: engine.trim(),
    }
    const buildData = {
      user_id: user.id,
      year: year.trim(),
      make: make.trim(),
      model: model.trim(),
      ...spec,
      goal,
      budget: buildBudget,
      notes: notes.trim(),
      recommendations: recommendationsWithBudget,
      upgrade_photo_paths: toUpgradePhotoPaths(upgradePhotos),
      is_public: false,
    }
    const savedAdvice = adviceForInsert(aiAdvice)
    const insertBuild = (row) =>
      supabase.from('Builds').insert(row).select().single()

    let payload = savedAdvice
      ? { ...buildData, ai_advice: savedAdvice }
      : buildData
    let {
      data: savedBuild,
      error: saveError,
    } = await insertBuild(payload)

    if (saveError && savedAdvice && isMissingAdviceColumn(saveError)) {
      payload = buildData
      ;({ data: savedBuild, error: saveError } = await insertBuild(payload))
    }

    if (saveError && isMissingVehicleSpecColumn(saveError)) {
      const withoutSpec = { ...payload }
      delete withoutSpec.trim
      delete withoutSpec.body_style
      delete withoutSpec.engine
      ;({ data: savedBuild, error: saveError } = await insertBuild(withoutSpec))
    }

    if (saveError) {
      console.error('Could not save build to Supabase:', saveError)

      setError(
        `Could not save build: ${saveError.message}`
      )

      return
    }

    const localBuild = {
      id: savedBuild.id,
      user_id: savedBuild.user_id,
      year: savedBuild.year,
      make: savedBuild.make,
      model: savedBuild.model,
      trim: savedBuild.trim || spec.trim,
      bodyStyle: savedBuild.body_style || spec.body_style,
      engine: savedBuild.engine || spec.engine,
      goal: savedBuild.goal,
      budget: savedBuild.budget,
      notes: savedBuild.notes || '',
      recommendations: recommendationsKeptFromSave(
        savedBuild.recommendations,
        recommendationsWithBudget
      ),
      aiAdvice: savedBuild.ai_advice || savedAdvice,
      isPublic: savedBuild.is_public || false,
      isLiked: false,
      likeCount: 0,
      isFavorited: false,
      comments: [],
      createdAt: savedBuild.created_at,
    }

    try {
      const storedBuilds =
        JSON.parse(
          localStorage.getItem('pwbiSavedBuilds')
        ) || []

      const alreadySaved = storedBuilds.some(
        (build) => build.id === localBuild.id
      )

      const updatedBuilds = alreadySaved
        ? storedBuilds
        : [...storedBuilds, localBuild]

      localStorage.setItem(
        'pwbiSavedBuilds',
        JSON.stringify(savedBuildsForBackup(updatedBuilds))
      )
    } catch (localError) {
      console.error(
        'Build saved to Supabase, but local backup failed:',
        localError
      )
    }

    setError('Build saved to My Garage.')
  }

  function handlePhotoChange(e) {
    const file = e.target.files[0]
    setError('')

    if (!file) {
      return
    }

    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file.')
      e.target.value = ''
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Please upload an image smaller than 5 MB.')
      e.target.value = ''
      return
    }

    if (photo) {
      URL.revokeObjectURL(photo)
    }

    setPhoto(URL.createObjectURL(file))
  }

  function handleUpgradePhotoChange(e, upgradeIndex) {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      setUpgradePhotos((prev) => ({
        ...prev,
        [upgradeIndex]: event.target?.result,
      }))
    }
    reader.readAsDataURL(file)
  }

  function removeUpgradePhoto(upgradeIndex) {
    setUpgradePhotos((prev) => {
      const updated = { ...prev }
      delete updated[upgradeIndex]
      return updated
    })
  }

  function getRecommendations() {
    const vehicleKey = `${make} ${model}`.trim().toLowerCase()
    const vehicleProfile = findVehicleProfile(vehicleData, {
      make,
      model,
    })
    const vehicleYear = Number(year)

    const yearMatches =
      !vehicleProfile?.years ||
      (vehicleYear >= vehicleProfile.years.start &&
        vehicleYear <= vehicleProfile.years.end)

    console.log(
      'vehicleKey:',
      vehicleKey,
      'vehicleProfile:',
      vehicleProfile
    )

    if (
      vehicleProfile &&
      yearMatches &&
      vehicleProfile.priorities[goal]
    ) {
      const priorityPercents = [35, 30, 20, 15]

      return vehicleProfile.priorities[goal].map(
        (upgrade, index) => ({
          name: upgrade,
          percent: priorityPercents[index],
          reason: `Recommended specifically for the ${vehicleProfile.make} ${vehicleProfile.model}, a ${vehicleProfile.category} platform.`,
        })
      )
    }

    if (!vehicleProfile) {
      console.log(
        `No vehicle-specific profile found for: ${vehicleKey}`
      )
    }

    if (goal === 'Track') {
      return [
        {
          name: 'Track-focused suspension setup',
          percent: 30,
        },
        {
          name: 'Performance brake upgrade',
          percent: 25,
        },
        {
          name: 'High-grip performance tires',
          percent: 25,
        },
        {
          name: 'Cooling and reliability upgrades',
          percent: 12,
        },
        {
          name: 'Lightweight performance parts',
          percent: 8,
        },
      ]
    }

    if (goal === 'Street Performance') {
      return [
        {
          name: 'Sport suspension upgrade',
          percent: 25,
          reason:
            'Improves handling response while keeping the car comfortable enough for regular street driving.',
        },
        {
          name: 'Performance wheels and tires',
          percent: 30,
          reason:
            'Adds grip, sharper steering feel, and a more aggressive street-performance look.',
        },
        {
          name: 'Brake upgrade',
          percent: 15,
          reason:
            'Provides stronger and more consistent braking to match the added performance.',
        },
        {
          name: 'Intake, exhaust, and tune',
          percent: 20,
          reason:
            'Improves throttle response, sound, and power without turning the car into a dedicated track build.',
        },
        {
          name: 'Exterior styling upgrades',
          percent: 10,
          reason:
            'Adds subtle visual upgrades that complement the performance-focused setup.',
        },
      ]
    }

    if (goal === 'Show Car') {
      return [
        {
          name: 'Premium wheels and fitment',
          percent: 30,
          reason:
            'Improves stance, visual impact, and overall show-car presence.',
        },
        {
          name: 'Lowering suspension or air ride',
          percent: 25,
          reason:
            'Creates a more aggressive stance and gives the car a lower, cleaner profile.',
        },
        {
          name: 'Exterior aero and body styling',
          percent: 20,
          reason:
            'Adds visual character through splitters, spoilers, side skirts, or other body enhancements.',
        },
        {
          name: 'Lighting and visual upgrades',
          percent: 10,
          reason:
            'Upgraded lighting can modernize the look and add more visual impact at shows or meets.',
        },
        {
          name: 'Interior appearance upgrades',
          percent: 15,
          reason:
            'Improves the cabin with cosmetic touches that make the overall build feel more complete.',
        },
      ]
    }

    if (goal === 'Daily Driver') {
      return [
        {
          name: 'Maintenance and reliability refresh',
          percent: 30,
          reason:
            'Keeps the vehicle dependable by prioritizing fluids, filters, worn components, and preventative maintenance.',
        },
        {
          name: 'Quality all-season or touring tires',
          percent: 25,
          reason:
            'Improves everyday grip, ride quality, wet-weather safety, and predictable handling.',
        },
        {
          name: 'Brake pads, rotors, and fluid',
          percent: 20,
          reason:
            'Improves stopping performance and reliability without sacrificing daily drivability.',
        },
        {
          name: 'Comfort and suspension refresh',
          percent: 15,
          reason:
            'Replaces worn suspension components and improves ride quality for everyday driving.',
        },
        {
          name: 'Practical appearance upgrades',
          percent: 10,
          reason:
            'Leaves room for tasteful cosmetic improvements after reliability and safety are handled.',
        },
      ]
    }

    return []
  }

  async function readAccessToken() {
    const { data, error: sessionError } =
      await supabase.auth.getSession()

    if (sessionError) {
      console.error(
        'Could not read the signed-in session:',
        sessionError
      )
    }

    return data.session?.access_token || ''
  }

  function requestGarageAdvice(payload, accessToken) {
    const headers = {
      'Content-Type': 'application/json',
    }

    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`
    }

    return fetch(
      'https://ai-garage-api.onrender.com/api/garage-advice',
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      }
    )
  }

  async function handleBuild() {
    setError('')
    setShowBuild(false)
    setAiAdvice('')

    if (!year.trim() || !make.trim() || !model.trim()) {
      setError(
        'Please enter the year, make, and model of your vehicle.'
      )
      return
    }

    if (!goal) {
      setError('Please choose a build goal.')
      return
    }

    if (!budget || Number(budget) <= 0) {
      setError('Please enter a valid build budget.')
      return
    }

    const payload = {
      year,
      make,
      model,
      goal,
      horsepowerGoal: horsepowerGoal
        ? Number(horsepowerGoal)
        : null,
      budget: Number(budget),
      notes: notes.trim().slice(0, 2000),
    }

    let accessToken = await readAccessToken()

    if (!accessToken && guestUsesLeft(localStorage) <= 0) {
      setError(guestLimitMessage())
      return
    }

    setLoading(true)

    try {
      let response = await requestGarageAdvice(
        payload,
        accessToken
      )

      if (response.status === 401) {
        const { data, error: refreshError } =
          await supabase.auth.refreshSession()

        if (!refreshError && data.session?.access_token) {
          accessToken = data.session.access_token
          response = await requestGarageAdvice(
            payload,
            accessToken
          )
        }
      }

      if (response.status === 401) {
        throw new Error(
          accessToken
            ? 'Please log in before asking the AI Garage advisor.'
            : guestLimitMessage()
        )
      }

      if (response.status === 429) {
        throw new Error(
          'Too many advice requests. Please wait a few minutes and try again.'
        )
      }

      if (!response.ok) {
        throw new Error('AI Garage request failed.')
      }

      const data = await response.json()

      setAiAdvice(data.advice)
      if (!accessToken) {
        countGuestUse(localStorage)
      }
      setShowBuild(true)
    } catch (err) {
      console.error(err)
      const signInMessage =
        'Please log in before asking the AI Garage advisor.'
      const rateLimitMessage =
        'Too many advice requests. Please wait a few minutes and try again.'
      const guestMessage = guestLimitMessage()
      const message = err instanceof Error ? err.message : ''

      setError(
        message === signInMessage ||
          message === rateLimitMessage ||
          message === guestMessage
          ? message
          : 'Could not connect to the AI Garage advisor.'
      )
    } finally {
      setLoading(false)
    }
  }

  const recommendations = getRecommendations()
  const buildBudget = Number(budget) || 0

  function openPlanPart(build, recommendation) {
    const focus = planPartFocus(build, recommendation)
    if (!focus) return
    partRequestId.current += 1
    setPartRequest({
      id: partRequestId.current,
      ...focus,
    })
    setShowMyGarage(false)
  }

  if (showViewer) {
    return <Suspense fallback={<p role="status">Opening 3D Garage…</p>}><VehicleViewer onBack={() => setShowViewer(false)} /></Suspense>
  }

  if (showMemberProfile) {
    return (
      <MemberProfile
        onBack={() => setShowMemberProfile(false)}
      />
    )
  }

  if (recovering) {
    return (
      <div className="app"><div className="auth-panel">
        <p className="form-kicker">AI GARAGE ACCOUNT RECOVERY</p>
        <h1>Choose a new password</h1>
        <p>{recoveryReady ? `Updating password for ${user?.email || 'your account'}.` : 'Checking your recovery link…'}</p>
        <form onSubmit={handleNewPassword}>
          <label htmlFor="new-password">New password</label>
          <input id="new-password" type="password" autoComplete="new-password"
            minLength={8} required value={newPassword} disabled={!recoveryReady || recoveryBusy}
            onChange={(event) => setNewPassword(event.target.value)} />
          <label htmlFor="confirm-password">Confirm new password</label>
          <input id="confirm-password" type="password" autoComplete="new-password"
            minLength={8} required value={confirmPassword} disabled={!recoveryReady || recoveryBusy}
            onChange={(event) => setConfirmPassword(event.target.value)} />
          <button className="auth-button" type="submit" disabled={!recoveryReady || recoveryBusy}>
            {recoveryBusy ? 'Updating…' : 'Save new password'}
          </button>
        </form>
        {recoveryMessage && <p role="status">{recoveryMessage}</p>}
      </div></div>
    )
  }

  if (showMyGarage) {
    return (
      <MyGarage
        onOpenPart={openPlanPart}
        onBack={() => {
          setShowMyGarage(false)

          setTimeout(() => {
            buildSectionRef.current?.scrollIntoView({
              behavior: 'smooth',
              block: 'start',
            })
          }, 100)
        }}
      />
    )
  }

  return (
    <main className="garage">
      <section className="hero">
        <p className="eyebrow">
          PWBI INNOVATION LAB
        </p>

        <h1>AI Garage</h1>

        <p className="hero-tagline">
          Build smarter. Build your way.
        </p>

        <p className="subtitle">
          Upload your ride, choose your goal, set your
          budget, and let AI Garage create a practical
          build plan tailored to your vehicle.
        </p>

        <p className="powered-by">
          Powered by Project: We Built It
        </p>

        {recoveryMessage && <p role="status">{recoveryMessage}</p>}
        <button type="button" className="viewer-launch" onClick={() => setShowViewer(true)}>Explore 3D Garage</button>

        <div className="auth-panel">
          {user ? (
            <div className="auth-user">
              <span>
                Signed in as {user.email}
              </span>

              <button
                type="button"
                onClick={() => setShowMyGarage(true)}
                className="auth-button"
              >
                My Garage
              </button>

              <button
                type="button"
                onClick={() => setShowMemberProfile(true)}
                className="auth-button"
              >
                Member Profile
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="auth-button secondary"
              >
                Log Out
              </button>
            </div>
          ) : (
            <>
              <p className="form-kicker">
                MEMBER ACCESS
              </p>

              <h2>Create Account or Log In</h2>

              <input
                type="email"
                placeholder="Email"
                value={authEmail}
                onChange={(e) =>
                  setAuthEmail(e.target.value)
                }
              />

              <input
                type="password"
                placeholder="Password"
                value={authPassword}
                onChange={(e) =>
                  setAuthPassword(e.target.value)
                }
              />

              <div className="auth-actions">
                <button
                  type="button"
                  onClick={handleSignUp}
                  className="auth-button"
                >
                  Create Account
                </button>

                <button
                  type="button"
                  onClick={handleSignIn}
                  className="auth-button secondary"
                >
                  Log In
                </button>
                <button type="button" className="auth-button secondary"
                  disabled={recoveryBusy} onClick={handlePasswordRecovery}>
                  {recoveryBusy ? 'Sending…' : 'Forgot password?'}
                </button>
              </div>
            </>
          )}
        </div>

        <div
          className="garage-card"
          ref={buildSectionRef}
        >
          <div className="form-heading">
            <p className="form-kicker">
              BUILD CONFIGURATOR
            </p>

            <h2>Start Your Build</h2>

            <p className="form-intro">
              Tell AI Garage what you drive, what you
              want from it, and what you want to spend.
            </p>
          </div>

          <div className="photo-upload">
            <label>
              Vehicle Photo

              <span className="field-help">
                Optional — upload a photo of your ride.
              </span>

              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
              />
            </label>
          </div>

          {photo && (
            <img
              src={photo}
              alt="Uploaded vehicle"
              className="vehicle-preview"
            />
          )}

          <div className="vehicle-grid">
            <label>
              Year
              <input
                type="text"
                placeholder="2020"
                value={year}
                onChange={(e) =>
                  setYear(e.target.value)
                }
              />
            </label>

            <label>
              Make
              <input
                type="text"
                placeholder="Ford"
                value={make}
                onChange={(e) =>
                  setMake(e.target.value)
                }
              />
            </label>

            <label>
              Model
              <input
                type="text"
                placeholder="Mustang"
                value={model}
                onChange={(e) =>
                  setModel(e.target.value)
                }
              />
            </label>

            <FitmentFields
              year={year}
              make={make}
              model={model}
              trim={trim}
              bodyStyle={bodyStyle}
              engine={engine}
              onTrimChange={(event) => setTrim(event.target.value)}
              onBodyStyleChange={(event) => setBodyStyle(event.target.value)}
              onEngineChange={(event) => setEngine(event.target.value)}
            />
          </div>

          <div className="build-options-grid">
            <label>
              Build Goal
              <select
                value={goal}
                onChange={(e) =>
                  setGoal(e.target.value)
                }
              >
                <option>Daily Driver</option>
                <option>Street Performance</option>
                <option>Track</option>
                <option>Show Car</option>
              </select>
            </label>

            <label>
              Horsepower Goal

              <div className="budget-field">
                <input
                  type="number"
                  placeholder="Optional"
                  value={horsepowerGoal}
                  onChange={(e) =>
                    setHorsepowerGoal(e.target.value)
                  }
                />

                <span className="budget-symbol">
                  HP
                </span>
              </div>
            </label>

            <label>
              Build Budget

              <div className="budget-field">
                <span className="budget-symbol">
                  $
                </span>

                <input
                  type="number"
                  placeholder="5000"
                  value={budget}
                  onChange={(e) =>
                    setBudget(e.target.value)
                  }
                />
              </div>
            </label>
          </div>

          <label>
            Build Notes
            <textarea
              placeholder="Add private notes about this build..."
              maxLength={2000}
              value={notes}
              onChange={(e) =>
                setNotes(e.target.value)
              }
              rows="4"
            />
            <span className="field-help">
              {notes.length} / 2000 characters
            </span>
          </label>

          <button
            className="build-button"
            type="button"
            onClick={handleBuild}
            disabled={loading}
          >
            {loading
              ? 'Building Your Plan...'
              : 'Build My Garage'}
          </button>

          {loading && (
            <div className="loading-panel">
              <div className="loading-dot"></div>

              <p>
                AI Garage is building your personalized
                plan...
              </p>
            </div>
          )}

          {error && (
            <p className="form-error">
              {error}
            </p>
          )}

          {showBuild && (
            <div className="build-result">
              <div className="result-heading">
                <p className="form-kicker">
                  YOUR BUILD PLAN
                </p>

                <h2>Your AI Garage Plan</h2>
              </div>

              <BuildProgress
                recommendations={recommendations}
                budget={budget}
                goal={goal}
              />

              {recommendations.length > 0 && (
                <div className="plan-line-block">
                  <h3>Recommended Build Plan</h3>
                  <PlanLineItems
                    recommendations={recommendations}
                    totalBudget={buildBudget}
                    onOpenPart={(recommendation) =>
                      openPlanPart(
                        {
                          year,
                          make,
                          model,
                          trim,
                          bodyStyle,
                          engine,
                        },
                        recommendation
                      )
                    }
                  />
                </div>
              )}

              <div className="save-build-row">
                <button
                  type="button"
                  className="save-build-button"
                  disabled={!aiAdvice || !user}
                  onClick={handleSaveBuild}
                  title={
                    !user
                      ? 'Log in to save this build'
                      : 'Save this build to My Garage'
                  }
                >
                  Save Build to My Garage
                </button>
              </div>

              {aiAdvice && (
                <div className="ai-advice">
                  <h3>PWBI AI Garage Advisor</h3>

                  <div className="ai-advice-text">
                    {(() => {
                      const {
                        summaryLines,
                        upgradeCards,
                        horsepowerLines,
                        warningLines,
                      } = parseAdvisorAdvice(aiAdvice)

                      return (
                        <>
                          {summaryLines.length >
                            0 && (
                            <div className="advisor-summary-card">
                              <span className="advice-label">
                                Advisor Summary
                              </span>

                              {summaryLines.map(
                                (
                                  line,
                                  index
                                ) => (
                                  <p
                                    key={
                                      index
                                    }
                                  >
                                    {line}
                                  </p>
                                )
                              )}
                            </div>
                          )}

                          {upgradeCards.length >
                            0 && (
                            <div className="upgrade-section">
                              <div className="upgrade-section-heading">
                                Recommended
                                Upgrades
                              </div>

                              <div className="upgrade-card-list">
                                {upgradeCards.map(
                                  (
                                    upgrade,
                                    index
                                  ) => (
                                    <div
                                      className="upgrade-card"
                                      key={
                                        index
                                      }
                                    >
                                      <div className="upgrade-card-number">
                                        {index +
                                          1}
                                      </div>

                                      <div className="upgrade-card-content">
                                        <h4>
                                          {upgrade.title.replace(
                                            /^\d+\.\s*/,
                                            ''
                                          )}
                                        </h4>

                                        {upgrade.details.map(
                                          (
                                            detail,
                                            detailIndex
                                          ) => (
                                            <p
                                              key={
                                                detailIndex
                                              }
                                            >
                                              {detail.replace(
                                                /^-\s*/,
                                                ''
                                              )}
                                            </p>
                                          )
                                        )}

                                        <div className="upgrade-photo-section">
                                          {upgradePhotos[index] ? (
                                            <div className="upgrade-photo-preview">
                                              <img
                                                src={
                                                  upgradePhotos[
                                                    index
                                                  ]
                                                }
                                                alt={`${upgrade.title} reference`}
                                                className="upgrade-photo-img"
                                              />
                                              <p className="concept-only-label">
                                                {CONCEPT_ONLY_LABEL}
                                              </p>
                                              <button
                                                type="button"
                                                className="remove-photo-btn"
                                                onClick={() =>
                                                  removeUpgradePhoto(
                                                    index
                                                  )
                                                }
                                              >
                                                Remove Photo
                                              </button>
                                            </div>
                                          ) : (
                                            <label className="upgrade-photo-upload">
                                              <span className="upload-icon">
                                                📸
                                              </span>
                                              <span className="upload-text">
                                                Add photo for this upgrade
                                              </span>
                                              <input
                                                type="file"
                                                accept="image/*"
                                                onChange={(e) =>
                                                  handleUpgradePhotoChange(
                                                    e,
                                                    index
                                                  )
                                                }
                                              />
                                            </label>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  )
                                )}
                              </div>
                            </div>
                          )}

                          {horsepowerLines.length >
                            0 && (
                            <div className="advisor-summary-card">
                              <span className="advice-label">
                                Horsepower Assessment
                              </span>

                              {horsepowerLines.map(
                                (line, index) => (
                                  <p key={index}>
                                    {line.replace(
                                      /^-\s*/,
                                      ''
                                    )}
                                  </p>
                                )
                              )}
                            </div>
                          )}

                          {warningLines.length >
                            0 && (
                            <div className="advice-warning">
                              <span className="advice-label">
                                Modification
                                to Wait On
                              </span>

                              {warningLines.map(
                                (
                                  line,
                                  index
                                ) => (
                                  <p
                                    key={
                                      index
                                    }
                                  >
                                    {line.replace(
                                      /^-\s*/,
                                      ''
                                    )}
                                  </p>
                                )
                              )}
                            </div>
                          )}
                        </>
                      )
                    })()}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <FindParts
          year={year}
          make={make}
          model={model}
          trim={trim}
          bodyStyle={bodyStyle}
          engine={engine}
          user={user}
          partRequest={partRequest}
        />
      </section>
    </main>
  )
}

export default App