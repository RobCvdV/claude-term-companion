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

  pageWatch(tabId: string): void {
    this.page = tabId
    this.send({ type: 'subscribe', tabId })
  }

  pageUnwatch(): void {
    this.page = null
    this.restore(this.screen)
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
