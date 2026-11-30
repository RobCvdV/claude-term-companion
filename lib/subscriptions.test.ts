import { describe, expect, it } from 'vitest'
import { Subscriptions } from './subscriptions'

describe('Subscriptions', () => {
  const setup = () => {
    const sent: unknown[] = []
    return { sent, subs: new Subscriptions((f) => sent.push(f)) }
  }

  it("never takes a session screen's subscription for Claudia's page", () => {
    const { sent, subs } = setup()
    subs.watch('t1')
    expect(subs.pageWatch('t2')).toBe(false)
    subs.pageUnwatch()
    expect(sent).toEqual([{ type: 'subscribe', tabId: 't1' }])
  })

  it('follows again what was followed, after a reconnect', () => {
    const { sent, subs } = setup()
    subs.pageWatch('t2')
    subs.watch('t1')
    subs.resend()
    expect(sent.at(-1)).toEqual({ type: 'subscribe', tabId: 't1' })
  })

  it("keeps the page's tab when the session screen closes first", () => {
    const { sent, subs } = setup()
    subs.pageWatch('t2')
    subs.watch('t1')
    subs.unwatch()
    expect(sent.at(-1)).toEqual({ type: 'subscribe', tabId: 't2' })
  })

  it("leaves a session screen alone that took over while the page waited", () => {
    const { sent, subs } = setup()
    subs.pageWatch('t2')
    subs.watch('t1')
    subs.pageUnwatch()
    expect(sent).toEqual([
      { type: 'subscribe', tabId: 't2' },
      { type: 'subscribe', tabId: 't1' }
    ])
  })

  it('unsubscribes when nobody follows anything', () => {
    const { sent, subs } = setup()
    subs.watch('t1')
    subs.unwatch()
    expect(sent.at(-1)).toEqual({ type: 'unsubscribe' })
  })
})
