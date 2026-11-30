import { useEffect, useRef, useState } from 'react'
import { Linking, StyleSheet, Text, Vibration, View } from 'react-native'
import { useRouter } from 'expo-router'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import {
  CLAUDIA_ORIGIN,
  CLAUDIA_PORT,
  isClaudiaUrl,
  onServerFrame,
  pageFrame,
  signable,
  snapshot,
  type FromPage,
  type ToPage
} from '../lib/claudia-bridge'
import { CLAUDIA_PAGE } from '../lib/claudia-page'
import type { ClientFrame, PromptDecision } from '../lib/frames'
import { useStore } from '../lib/store'
import { theme } from '../lib/theme'

/** Claudia, in a WebView: her page is bundled, and it borrows this app's claude-term connection. */
export default function Claudia(): React.JSX.Element {
  const router = useRouter()
  const web = useRef<WebView>(null)
  const loaded = useRef(false)
  /** a new WebView after the OS ended the old one: an HTML source can't be reloaded */
  const [life, setLife] = useState(0)
  const host = useStore((s) => s.connection?.host ?? null)
  const identity = useStore((s) => s.identity)
  const status = useStore((s) => s.status)
  const detail = useStore((s) => s.detail)

  const post = (message: ToPage): void => {
    if (!loaded.current) return
    web.current?.injectJavaScript(
      `window.__claudiaFromApp && window.__claudiaFromApp(${JSON.stringify(message)});true;`
    )
  }

  useEffect(() => onServerFrame((frame) => post({ type: 'frame', frame })), [])

  useEffect(() => {
    post({ type: 'status', status, detail: detail ?? undefined })
  }, [status, detail])

  // a new page for another Mac, or after a crash; nothing is posted until it says it loaded
  useEffect(
    () => () => {
      loaded.current = false
      useStore.getState().pageUnwatch()
    },
    [host, life]
  )

  const restart = (): void => {
    console.log('[claudia] her page was ended; starting it again')
    loaded.current = false
    setLife((n) => n + 1)
  }

  const send = (raw: unknown): void => {
    const frame = pageFrame(raw)
    if (!frame) return console.log('[claudia] dropped a frame from her page:', JSON.stringify(raw))
    const store = useStore.getState()
    switch (frame.type) {
      case 'focus':
        router.push({ pathname: '/session/[tabId]', params: { tabId: frame.tabId } })
        return
      case 'decide':
        return store.decide(frame.promptId, frame.decision as PromptDecision)
      case 'submit':
        return store.submit(frame.tabId, frame.text)
      case 'subscribe':
        return store.pageWatch(frame.tabId)
      case 'unsubscribe':
        return store.pageUnwatch()
      default:
        // board, projects, openSession: protocol 0.11, newer than this app's types
        store.pageSend(frame as unknown as ClientFrame)
    }
  }

  const receive = (event: WebViewMessageEvent): void => {
    if (!isClaudiaUrl(event.nativeEvent.url)) return
    let message: FromPage
    try {
      message = JSON.parse(event.nativeEvent.data) as FromPage
    } catch {
      return
    }
    switch (message.type) {
      case 'loaded': {
        if (!identity || !host) return
        loaded.current = true
        post({ type: 'config', host, port: CLAUDIA_PORT, deviceId: identity.deviceId })
        for (const m of snapshot({ ...useStore.getState(), deviceId: identity.deviceId })) post(m)
        return
      }
      case 'sign': {
        const ok = !!identity && signable(message.text, identity.deviceId)
        // an empty signature fails her handshake at once instead of leaving it waiting
        post({
          type: 'signed',
          id: message.id,
          signature: ok ? identity.signText(message.text) : ''
        })
        return
      }
      case 'send':
        return send(message.frame)
      case 'attention':
        Vibration.vibrate()
        return
      case 'log':
        console.log('[claudia]', message.message)
    }
  }

  if (!host) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>Pair with a Mac first: Claudia lives there.</Text>
      </View>
    )
  }
  if (!identity) return <View style={styles.page} />

  return (
    <WebView
      key={`${host}-${life}`}
      ref={web}
      style={styles.page}
      originWhitelist={[CLAUDIA_ORIGIN, 'about:blank']}
      // a localhost origin is a secure context, so her microphone works
      source={{ html: CLAUDIA_PAGE, baseUrl: `${CLAUDIA_ORIGIN}/` }}
      // her page stays her page: links open in the browser, never in here
      onShouldStartLoadWithRequest={(req) => {
        if (isClaudiaUrl(req.url)) return true
        if (/^https?:/.test(req.url)) void Linking.openURL(req.url)
        return false
      }}
      onMessage={receive}
      onContentProcessDidTerminate={restart}
      onRenderProcessGone={restart}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      mediaCapturePermissionGrantType="grant"
      bounces={false}
      scrollEnabled={false}
      webviewDebuggingEnabled={__DEV__}
    />
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.bg },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyText: { color: theme.dim, fontSize: 15, textAlign: 'center' }
})
