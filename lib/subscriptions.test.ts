import { describe, expect, it } from 'vitest'
import { Subscriptions } from './subscriptions'

describe('Subscriptions', () => {
  const setup = () => {
    const sent: unknown[] = []
    return { sent, subs: new Subscriptions((f) => sent.push(f)) }
  }

  it("gives the session screen its tab back when Claudia's page lets go", () => {
    const { sent, subs } = setup()
    subs.watch('t1')
    subs.pageWatch('t2')
    subs.pageUnwatch()
    expect(sent).toEqual([
      { type: 'subscribe', tabId: 't1' },
      { type: 'subscribe', tabId: 't2' },
      { type: 'subscribe', tabId: 't1' }
    ])
  })

  it("keeps the page's tab when the session screen closes first", () => {
    const { sent, subs } = setup()
    subs.pageWatch('t2')
    subs.watch('t1')
    subs.unwatch()
    expect(sent.at(-1)).toEqual({ type: 'subscribe', tabId: 't2' })
  })

  it('unsubscribes when nobody follows anything', () => {
    const { sent, subs } = setup()
    subs.watch('t1')
    subs.unwatch()
    expect(sent.at(-1)).toEqual({ type: 'unsubscribe' })
  })
})
