import { expect, it, vi } from 'vitest'

vi.mock('./secure-store', () => ({ saveBook: async () => {} }))

import type { CompanionClient } from './client'
import type { ServerFrame } from './frames'
import { EMPTY_BOOK } from './hosts'
import { useStore } from './store'

const ready = (extra: object): ServerFrame =>
  ({ type: 'ready', deviceId: 'd', name: 'phone', sessions: [], ...extra }) as ServerFrame

it('sends a prompt with its pictures, and says when it could not go', () => {
  const send = vi.fn()
  const image = { type: 'image/jpeg' as const, data: 'AAAA' }
  const store = useStore.getState()
  store.attach({ send } as unknown as CompanionClient, EMPTY_BOOK)
  expect(store.submit('t1', 'look', [image])).toBe(false)
  expect(send).not.toHaveBeenCalled()

  store.setStatus('ready')
  expect(store.submit('t1', 'look', [image])).toBe(true)
  expect(store.submit('t1', 'hi')).toBe(true)
  expect(send.mock.calls.map((c) => c[0])).toEqual([
    { type: 'submit', tabId: 't1', text: 'look', images: [image] },
    { type: 'submit', tabId: 't1', text: 'hi' }
  ])
})

it('knows from the Mac whether it takes pictures', () => {
  const { apply } = useStore.getState()
  apply(ready({ takesImages: true }))
  expect(useStore.getState().takesImages).toBe(true)
  // an older claude-term says nothing
  apply(ready({}))
  expect(useStore.getState().takesImages).toBe(false)
})
