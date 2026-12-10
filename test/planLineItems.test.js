import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

const NOTE = 'SCITOO front+rear kit, ordered Dec 9, arriving Dec 18'
const root = fileURLToPath(new URL('..', import.meta.url))

let server
let PlanLineItems

function render(recommendations, onOpenPart) {
  return renderToStaticMarkup(
    createElement(PlanLineItems, {
      recommendations,
      totalBudget: 1000,
      onOpenPart,
    })
  )
}

test.before(async () => {
  server = await createServer({
    root,
    configFile: fileURLToPath(new URL('../vite.config.js', import.meta.url)),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  })

  ;({ default: PlanLineItems } = await server.ssrLoadModule(
    fileURLToPath(new URL('../src/PlanLineItems.jsx', import.meta.url))
  ))
})

test.after(async () => {
  await server?.close()
})

test('an ordered line shows the badge, strikes the name, and stays clickable', () => {
  const html = render(
    [
      {
        name: 'Sport suspension',
        percent: 25,
        reason: 'Handling',
        ordered: true,
        orderedNote: `  ${NOTE}  `,
      },
      {
        name: 'Brake upgrade',
        percent: 15,
        reason: 'Stopping',
      },
    ],
    () => {}
  )

  const items = [...html.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((match) => match[1])

  assert.equal(items.length, 2)
  assert.equal(
    items[0],
    '<button type="button" class="plan-line-item" data-part="Sport suspension">' +
      '<span class="plan-line-name plan-line-name-with-status">' +
      '<span class="plan-line-name-ordered">1. Sport suspension</span>' +
      '<span class="plan-line-ordered">Ordered</span></span>' +
      '<span class="plan-line-budget">Estimated Budget: $250</span>' +
      '<span class="plan-line-reason">Handling</span>' +
      `<span class="plan-line-ordered-note">${NOTE}</span>` +
      '<span class="plan-line-action">Find this part</span></button>'
  )
  assert.equal(
    items[1],
    '<button type="button" class="plan-line-item" data-part="Brake upgrade">' +
      '<span class="plan-line-name">2. Brake upgrade</span>' +
      '<span class="plan-line-budget">Estimated Budget: $150</span>' +
      '<span class="plan-line-reason">Stopping</span>' +
      '<span class="plan-line-action">Find this part</span></button>'
  )
  assert.match(html, /Choose an item to find that part for this car\./)
})

test('a line without ordered fields matches a line whose order fields are not true', () => {
  const plain = [
    {
      name: 'Brake upgrade',
      percent: 15,
      reason: 'Stopping',
    },
  ]
  const open = () => {}

  assert.equal(render(plain, open), render([{ ...plain[0], ordered: false, orderedNote: NOTE }], open))
  assert.equal(render(plain, open), render([{ ...plain[0], ordered: 'true', orderedNote: NOTE }], open))
  assert.equal(render(plain), render([{ ...plain[0], orderedNote: NOTE }]))
  assert.equal(render(plain).includes('Find this part'), false)
  assert.equal(render(plain).includes('plan-line-item-static'), true)
})

test('an ordered line without a note strikes the name and omits the note', () => {
  const html = render(
    [
      {
        name: 'Sport suspension',
        percent: 25,
        reason: 'Handling',
        ordered: true,
        orderedNote: '   ',
      },
    ],
    () => {}
  )

  assert.match(html, /class="plan-line-name-ordered"/)
  assert.match(html, />Ordered</)
  assert.equal(html.includes('plan-line-ordered-note'), false)
  assert.match(html, /data-part="Sport suspension"/)
  assert.match(html, /Find this part/)
})
