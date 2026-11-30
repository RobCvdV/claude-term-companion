type Frame = { type: 'subscribe'; tabId: string } | { type: 'unsubscribe' }

/**
 * The host follows one conversation per device, but two parts of this app want
 * one: a session screen, and Claudia's page fetching a session to sum it up.
 * When either lets go, the other's tab is subscribed again.
 */
export class Subscriptions {
  private screen: string | null = null
  private page: string | null = null

  constructor(private readonly send: (frame: Frame) => void) {}

  watch(tabId: string): void {
    this.screen = tabId
    this.send({ type: 'subscribe', tabId })
  }

  unwatch(): void {
    this.screen = null
    this.restore(this.page)
  }

  /** False while a session screen has the subscription: the page then makes do without. */
  pageWatch(tabId: string): boolean {
    if (this.screen) return false
    this.page = tabId
    this.send({ type: 'subscribe', tabId })
    return true
  }

  /** The tab a session screen follows, if one is open. */
  screenTab(): string | null {
    return this.screen
  }

  pageUnwatch(): void {
    if (!this.page) return
    this.page = null
    // a session screen that opened since has the subscription already
    if (!this.screen) this.send({ type: 'unsubscribe' })
  }

  /** A new connection: the host has forgotten what was followed. */
  resend(): void {
    const tabId = this.screen ?? this.page
    if (tabId) this.send({ type: 'subscribe', tabId })
  }

  /** Another Mac: nothing is followed there yet. */
  reset(): void {
    this.screen = null
    this.page = null
  }

  private restore(other: string | null): void {
    this.send(other ? { type: 'subscribe', tabId: other } : { type: 'unsubscribe' })
  }
}
