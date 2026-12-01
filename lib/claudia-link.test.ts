import { describe, expect, it } from 'vitest'
import { bridgeProblem, claudiaTarget, fetchClaudiaPage, type LinkSocket } from './claudia-link'

const claudia = (port: number, channel: 'prod' | 'dev') => ({
  app: 'claudia',
  port,
  version: '0.1.0',
  channel
})

describe('claudiaTarget', () => {
  it('goes where claude-term says she listens, a dev Claudia first', () => {
    expect(claudiaTarget([claudia(7437, 'prod')])).toEqual({ port: 7437, channel: 'prod' })
    expect(claudiaTarget([claudia(7437, 'prod'), claudia(7438, 'dev')])).toEqual({
      port: 7438,
      channel: 'dev'
    })
  })

  it("tries her default port on an older host, and nowhere when it says she isn't there", () => {
    expect(claudiaTarget(null)).toEqual({ port: 7437, channel: null })
    expect(claudiaTarget([])).toBeNull()
    expect(claudiaTarget([{ ...claudia(9000, 'prod'), app: 'other' }])).toBeNull()
  })
})

describe('bridgeProblem', () => {
  const page = (bridge: number) => ({ bridge, version: '0.1.0', html: '' })
  it('runs a page that speaks this app’s bridge, and says which side is behind otherwise', () => {
    expect(bridgeProblem(page(1))).toBeNull()
    expect(bridgeProblem(page(2))).toMatch(/newer Claude Term app/)
    expect(bridgeProblem(page(0))).toMatch(/newer Claudia/)
  })
})

type Fake = LinkSocket & {
  sent: Record<string, unknown>[]
  closed: boolean
  push: (frame: unknown) => void
}

/** Her phone link, scripted: answers each frame the phone sends. */
function fakeLink(answer: (frame: Record<string, unknown>, link: Fake) => void): Fake {
  const link: Fake = {
    sent: [],
    closed: false,
    onmessage: null,
    onclose: null,
    onerror: null,
    send(data) {
      const frame = JSON.parse(data) as Record<string, unknown>
      link.sent.push(frame)
      queueMicrotask(() => answer(frame, link))
    },
    close() {
      link.closed = true
    },
    push(frame) {
      link.onmessage?.({ data: JSON.stringify(frame) })
    }
  }
  queueMicrotask(() => link.push({ type: 'challenge', nonce: 'n1', protocol: 1 }))
  return link
}

describe('fetchClaudiaPage', () => {
  const opts = { url: 'ws://mac:7438', deviceId: 'dev-1', sign: (t: string) => `signed:${t}` }

  it('signs in with her own handshake and brings back her page', async () => {
    const link = fakeLink((frame, l) => {
      if (frame.type === 'auth') l.push({ type: 'ready', name: 'phone' })
      if (frame.type === 'call') {
        l.push({ type: 'result', id: 1, result: { bridge: 1, version: '0.2.0', html: '<p>' } })
      }
    })
    const page = await fetchClaudiaPage({ ...opts, socket: () => link })
    expect(page).toEqual({ bridge: 1, version: '0.2.0', html: '<p>' })
    expect(link.sent[0]).toEqual({
      type: 'auth',
      deviceId: 'dev-1',
      protocol: 1,
      signature: 'signed:claudia/phone/auth/v1\nn1\ndev-1'
    })
    expect(link.sent[1]).toEqual({ type: 'call', id: 1, method: 'page' })
    expect(link.closed).toBe(true)
  })

  it('fails on an older Claudia without the call, a refusal, or silence', async () => {
    const old = fakeLink((frame, l) => {
      if (frame.type === 'auth') l.push({ type: 'ready', name: 'phone' })
      if (frame.type === 'call') l.push({ type: 'result', id: 1, error: 'no such call: page' })
    })
    await expect(fetchClaudiaPage({ ...opts, socket: () => old })).rejects.toThrow(/no such call/)

    const refusing = fakeLink((_f, l) => l.push({ type: 'refused', code: 'unknown-device' }))
    await expect(fetchClaudiaPage({ ...opts, socket: () => refusing })).rejects.toThrow(
      /unknown-device/
    )

    const silent = fakeLink(() => {})
    await expect(
      fetchClaudiaPage({ ...opts, socket: () => silent, timeoutMs: 10 })
    ).rejects.toThrow(/timed out/)
    expect(silent.closed).toBe(true)
  })
})
