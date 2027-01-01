import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CopyableRecord } from '../app/report'

test('records can be selected and copied without navigating to a download', () => {
  const html = renderToStaticMarkup(
    createElement(CopyableRecord, {
      title: 'View and copy exact record',
      what: 'exact record',
      value: { record: { network: 'devnet' }, sha256: 'digest' },
    }),
  )
  assert.match(html, /View and copy exact record/)
  assert.match(html, /aria-label="Copy exact record"/)
  assert.match(html, /&quot;sha256&quot;: &quot;digest&quot;/)
  assert.doesNotMatch(html, /download=|blob:/)
})
