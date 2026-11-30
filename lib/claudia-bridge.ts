import type { ClientStatus } from './client'
import type { ClientFrame, CompanionSession, PendingPrompt, ServerFrame } from './frames'

/**
 * Messages between the app and Claudia's page in the WebView. Her side keeps
 * the same shapes in ai-face's src/renderer/src/phone/bridge.ts.
 */
export type ToPage =
  /** where her phone link is, and who this phone is */
  | { type: 'config'; host: string; port: number; deviceId: string }
  | { type: 'signed'; id: number; signature: string }
  /** this app's claude-term connection, which the page borrows */
  | { type: 'status'; status: ClientStatus; detail?: string }
  | { type: 'frame'; frame: ServerFrame }

export type FromPage =
  | { type: 'loaded' }
  | { type: 'sign'; id: number; text: string }
  /** for claude-term; a `focus` opens that session here instead */
  | { type: 'send'; frame: ClientFrame | { type: 'focus'; tabId: string } }
  | { type: 'attention' }
  /** her errors, since the WebView's console is out of sight */
  | { type: 'log'; message: string }

/** Where Claudia's desktop app listens for phones (its `phonePort`). */
export const CLAUDIA_PORT = 7437

const CLAUDIA_AUTH_CONTEXT = 'claudia/phone/auth/v1'

/**
 * The page may only have Claudia's own handshake signed, never claude-term's:
 * the context, a nonce, and this very device.
 */
export function signable(text: string, deviceId: string): boolean {
  const [context, nonce, id, ...rest] = text.split('\n')
  return context === CLAUDIA_AUTH_CONTEXT && !!nonce && id === deviceId && rest.length === 0
}

/** What the page needs to catch up when it opens: as if it had just connected. */
export function snapshot(state: {
  status: ClientStatus
  detail: string | null
  deviceId: string
  hostName: string | null
  sessions: Record<string, CompanionSession>
  prompts: Record<string, PendingPrompt>
}): ToPage[] {
  const out: ToPage[] = [{ type: 'status', status: state.status, detail: state.detail ?? undefined }]
  if (state.status !== 'ready') return out
  out.push({
    type: 'frame',
    frame: {
      type: 'ready',
      deviceId: state.deviceId,
      name: state.hostName ?? 'Mac',
      sessions: Object.values(state.sessions)
    }
  })
  for (const prompt of Object.values(state.prompts)) {
    out.push({ type: 'frame', frame: { type: 'prompt', prompt } })
  }
  return out
}

type FrameListener = (frame: ServerFrame) => void
const listeners = new Set<FrameListener>()

/** Every frame from claude-term, for a page that is open right now. */
export function onServerFrame(listener: FrameListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function tapServerFrame(frame: ServerFrame): void {
  for (const listener of listeners) listener(frame)
}
