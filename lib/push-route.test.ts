import { describe, expect, it } from 'vitest'
import { pushRoute } from './push-route'

describe('pushRoute', () => {
  it("opens Claudia for a push she asked for", () => {
    expect(pushRoute({ kind: 'device', topic: 'claudia', id: 'n1' })).toBe('/claudia')
  })

  it('leaves anything else alone', () => {
    expect(pushRoute({ kind: 'device', topic: 'other', id: 'n1' })).toBeNull()
    expect(pushRoute({ tabId: 't1', kind: 'needs-attention' })).toBeNull()
    expect(pushRoute(null)).toBeNull()
  })
})
