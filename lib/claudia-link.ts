import {
  CLAUDIA_BRIDGE_VERSION,
  CLAUDIA_DEFAULT_PORT,
  CLAUDIA_LINK_PROTOCOL,
  claudiaAuthPayload,
  type AssistantInfo,
  type ClaudiaLinkClientFrame,
  type ClaudiaLinkServerFrame,
  type ClaudiaPage
} from 'claude-term-protocol'

export interface ClaudiaTarget {
  port: number
  /** null: the host is older than 0.13 and didn't say */
  channel: AssistantInfo['channel'] | null
}

/**
 * Where Claudia listens on this Mac, as claude-term says: a dev one first, since
 * that's the one being worked on. Null when the host says she isn't there; an
 * older host never says, so she is tried on her default port.
 */
export function claudiaTarget(assistants: AssistantInfo[] | null): ClaudiaTarget | null {
  if (!assistants) return { port: CLAUDIA_DEFAULT_PORT, channel: null }
  const claudias = assistants.filter((a) => a.app === 'claudia')
  const pick = claudias.find((a) => a.channel === 'dev') ?? claudias[0]
  return pick ? { port: pick.port, channel: pick.channel } : null
}

/** Why her page can't run in this app, or null when it can. */
export function bridgeProblem(page: ClaudiaPage): string | null {
  if (page.bridge === CLAUDIA_BRIDGE_VERSION) return null
  return page.bridge > CLAUDIA_BRIDGE_VERSION
    ? 'This Claudia needs a newer Claude Term app.'
    : 'This app needs a newer Claudia on your Mac.'
}

/** What this needs of a WebSocket; React Native's own fits. */
export interface LinkSocket {
  onmessage: ((event: { data: unknown }) => void) | null
  onclose: (() => void) | null
  onerror: (() => void) | null
  send(data: string): void
  close(): void
}

export const PAGE_TIMEOUT_MS = 15_000

/** Signs in to her phone link and asks for her page. */
export function fetchClaudiaPage(opts: {
  url: string
  deviceId: string
  sign: (text: string) => string
  socket?: (url: string) => LinkSocket
  timeoutMs?: number
}): Promise<ClaudiaPage> {
  const socket = (opts.socket ?? ((url) => new WebSocket(url) as unknown as LinkSocket))(opts.url)
  return new Promise<ClaudiaPage>((resolve, reject) => {
    let done = false
    const finish = (error: string | null, page?: ClaudiaPage): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      socket.onmessage = socket.onclose = socket.onerror = null
      socket.close()
      if (error) reject(new Error(error))
      else resolve(page!)
    }
    const timer = setTimeout(() => finish('timed out'), opts.timeoutMs ?? PAGE_TIMEOUT_MS)
    const send = (frame: ClaudiaLinkClientFrame): void => socket.send(JSON.stringify(frame))

    socket.onclose = () => finish('her phone link closed')
    socket.onerror = () => finish("her phone link didn't answer")
    socket.onmessage = ({ data }) => {
      if (typeof data !== 'string') return
      let frame: ClaudiaLinkServerFrame
      try {
        frame = JSON.parse(data) as ClaudiaLinkServerFrame
      } catch {
        return
      }
      switch (frame.type) {
        case 'challenge':
          if (frame.protocol !== CLAUDIA_LINK_PROTOCOL) {
            return finish(`her phone link speaks protocol ${frame.protocol}`)
          }
          return send({
            type: 'auth',
            deviceId: opts.deviceId,
            protocol: CLAUDIA_LINK_PROTOCOL,
            signature: opts.sign(claudiaAuthPayload(frame.nonce, opts.deviceId))
          })
        case 'ready':
          return send({ type: 'call', id: 1, method: 'page' })
        case 'refused':
          return finish(`refused: ${frame.code}`)
        case 'result': {
          if (frame.id !== 1) return
          const page = frame.result as ClaudiaPage | undefined
          if (frame.error || typeof page?.html !== 'string') {
            return finish(frame.error ?? 'no page')
          }
          return finish(null, page)
        }
      }
    }
  })
}
