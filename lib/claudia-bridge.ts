import type { ClientStatus } from './client'
import type { CompanionSession, PendingPrompt, ServerFrame } from './frames'

/** Messages between the app and Claudia's page in the WebView. */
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
  | { type: 'send'; frame: unknown }
  | { type: 'attention' }
  /** her errors, since the WebView's console is out of sight */
  | { type: 'log'; message: string }

/** Where Claudia's desktop app listens for phones (its `phonePort`). */
export const CLAUDIA_PORT = 7437

/** The one page the WebView may show: her bundle, loaded under this origin. No trailing
 *  slash: the WebView's allowlist is matched against the bare origin. */
export const CLAUDIA_ORIGIN = 'http://localhost'

/** Her page itself, the only sender the app listens to. */
export function isClaudiaPage(url: string): boolean {
  return url === CLAUDIA_ORIGIN || url.startsWith(`${CLAUDIA_ORIGIN}/`)
}

/** What the WebView may load: her page, and the blank page WebKit starts from. */
export function isClaudiaUrl(url: string): boolean {
  return url === 'about:blank' || isClaudiaPage(url)
}

export type PageFrame =
  | { type: 'decide'; promptId: string; decision: { kind: string } }
  | { type: 'submit'; tabId: string; text: string }
  | { type: 'focus'; tabId: string }
  | { type: 'subscribe'; tabId: string }
  | { type: 'unsubscribe' }
  | { type: 'board' }
  | { type: 'projects' }
  | { type: 'openSession'; requestId: string }

const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0

/** Only what Claudia sends to claude-term gets through, in the shape she sends it. */
export function pageFrame(frame: unknown): PageFrame | null {
  if (!frame || typeof frame !== 'object') return null
  const f = frame as Record<string, unknown>
  switch (f.type) {
    case 'decide': {
      const decision = f.decision as { kind?: unknown } | undefined
      return str(f.promptId) && str(decision?.kind) ? (f as PageFrame) : null
    }
    case 'submit':
      return str(f.tabId) && str(f.text) ? (f as PageFrame) : null
    case 'focus':
    case 'subscribe':
      return str(f.tabId) ? (f as PageFrame) : null
    case 'unsubscribe':
    case 'board':
    case 'projects':
      return f as PageFrame
    case 'openSession':
      return str(f.requestId) ? (f as PageFrame) : null
    default:
      return null
  }
}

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
