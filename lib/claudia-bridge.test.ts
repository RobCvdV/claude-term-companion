import { describe, expect, it } from 'vitest'
import { isClaudiaPage, isClaudiaUrl, pageFrame, signable, snapshot } from './claudia-bridge'
import type { CompanionSession, PendingPrompt } from './frames'

describe('signable', () => {
  it("signs Claudia's handshake for this device", () => {
    expect(signable('claudia/phone/auth/v1\nnonce\ndev-1', 'dev-1')).toBe(true)
  })

  it("never signs claude-term's handshake, another device's, or anything longer", () => {
    expect(signable('claude-term/companion/auth/v1\nnonce\ndev-1', 'dev-1')).toBe(false)
    expect(signable('claudia/phone/auth/v1\nnonce\ndev-2', 'dev-1')).toBe(false)
    expect(signable('claudia/phone/auth/v1\nnonce\ndev-1\nmore', 'dev-1')).toBe(false)
    expect(signable('claudia/phone/auth/v1\n\ndev-1', 'dev-1')).toBe(false)
  })
})

describe('snapshot', () => {
  const session = { tabId: 't1', pendingPromptIds: ['p1'] } as CompanionSession
  const prompt = { id: 'p1', tabId: 't1' } as PendingPrompt
  const state = {
    detail: null,
    deviceId: 'dev-1',
    hostName: 'Mac',
    sessions: { t1: session },
    prompts: { p1: prompt }
  }

  it('catches the page up as if it had just connected', () => {
    expect(snapshot({ ...state, status: 'ready' })).toEqual([
      { type: 'status', status: 'ready', detail: undefined },
      {
        type: 'frame',
        frame: { type: 'ready', deviceId: 'dev-1', name: 'Mac', sessions: [session] }
      },
      { type: 'frame', frame: { type: 'prompt', prompt } }
    ])
  })

  it('only says the status while the Mac is not there', () => {
    expect(snapshot({ ...state, status: 'connecting' })).toEqual([
      { type: 'status', status: 'connecting', detail: undefined }
    ])
  })
})

describe('pageFrame', () => {
  it("lets through what Claudia sends, in Claudia's shape", () => {
    const decide = { type: 'decide', promptId: 'p1', decision: { kind: 'allow' } }
    expect(pageFrame(decide)).toEqual(decide)
    expect(pageFrame({ type: 'subscribe', tabId: 't1' })).not.toBeNull()
    expect(pageFrame({ type: 'unsubscribe' })).not.toBeNull()
  })

  it('stops anything else, and malformed frames', () => {
    expect(pageFrame({ type: 'pair', code: 'X' })).toBeNull()
    expect(pageFrame({ type: 'auth', deviceId: 'd' })).toBeNull()
    expect(pageFrame({ type: 'decide', promptId: 'p1' })).toBeNull()
    expect(pageFrame({ type: 'submit', tabId: 't1' })).toBeNull()
    expect(pageFrame('decide')).toBeNull()
  })
})

describe('isClaudiaUrl', () => {
  it('is her bundled page only', () => {
    expect(isClaudiaUrl('http://localhost/')).toBe(true)
    expect(isClaudiaUrl('http://localhost')).toBe(true)
    expect(isClaudiaUrl('http://localhost:8081/')).toBe(false)
    expect(isClaudiaUrl('about:blank')).toBe(true)
    expect(isClaudiaUrl('https://example.com/')).toBe(false)
    expect(isClaudiaUrl('http://localhost.evil.com/')).toBe(false)
  })
})

describe('isClaudiaPage', () => {
  it('trusts her page, not a blank one', () => {
    expect(isClaudiaPage('http://localhost/')).toBe(true)
    expect(isClaudiaPage('about:blank')).toBe(false)
  })
})
