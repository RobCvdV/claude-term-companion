import { describe, expect, it } from 'vitest'
import { signable, snapshot } from './claudia-bridge'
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
