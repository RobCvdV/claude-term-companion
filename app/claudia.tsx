import { useEffect, useRef, useState } from 'react'
import { Linking, Platform, StyleSheet, Text, Vibration, View } from 'react-native'
import { useRouter } from 'expo-router'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import {
  CLAUDIA_ORIGIN,
  CLAUDIA_PORT,
  isClaudiaPage,
  isClaudiaUrl,
  onServerFrame,
  pageFrame,
  signable,
  snapshot,
  type FromPage,
  type ToPage
} from '../lib/claudia-bridge'
import { CLAUDIA_PAGE } from '../lib/claudia-page'
import type { ClientFrame, PromptDecision, ServerFrame } from '../lib/frames'
import { useStore } from '../lib/store'
import { theme } from '../lib/theme'

/** Claudia, in a WebView: her page is bundled, and it borrows this app's claude-term connection. */
export default function Claudia(): React.JSX.Element {
  const router = useRouter()
  const web = useRef<WebView>(null)
  const loaded = useRef(false)
  /** her page loaded once in this WebView; another load would replace it with nothing */
  const started = useRef(false)
  /** a new WebView after the OS ended the old one: an HTML source can't be reloaded */
  const [life, setLife] = useState(0)
  const host = useStore((s) => s.connection?.host ?? null)
  const identity = useStore((s) => s.identity)
  const status = useStore((s) => s.status)
  const detail = useStore((s) => s.detail)
  const notice = useStore((s) => s.notice)
  const clearNotice = useStore((s) => s.clearNotice)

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

  // e.g. an answer from her page that couldn't go
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(clearNotice, 2600)
    return () => clearTimeout(timer)
  }, [notice, clearNotice])

  // a new page for another Mac, or after a crash; nothing is posted until it says it loaded
  useEffect(
    () => () => {
      loaded.current = false
      started.current = false
      useStore.getState().pageUnwatch()
    },
    [host, life]
  )

  const restart = (why: string): void => {
    console.log(`[claudia] ${why}; starting her page again`)
    loaded.current = false
    started.current = false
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
      case 'subscribe': {
        if (store.pageWatch(frame.tabId)) return
        // a session screen has the subscription: she reads what it holds, if it's that session
        const known = store.conversations[frame.tabId]
        if (known && store.screenTab() === frame.tabId) {
          const conversation = { type: 'conversation', tabId: frame.tabId, ...known, cursor: 0 }
          post({ type: 'frame', frame: conversation as ServerFrame })
        }
        return
      }
      case 'unsubscribe':
        return store.pageUnwatch()
      default:
        // protocol 0.11, newer than this app's types; board and projects are her own lookups
        store.pageSend(frame as unknown as ClientFrame, frame.type !== 'openSession')
    }
  }

  const receive = (event: WebViewMessageEvent): void => {
    // Android reports a page loaded from HTML as about:blank; it can't leave her page anyway
    const fromHer = Platform.OS === 'android' ? isClaudiaUrl : isClaudiaPage
    if (!fromHer(event.nativeEvent.url)) return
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
    <View style={styles.page}>
      <WebView
        key={`${host}-${life}`}
        ref={web}
        style={styles.page}
        originWhitelist={[CLAUDIA_ORIGIN, 'about:blank']}
        // a localhost origin is a secure context, so her microphone works
        source={{ html: CLAUDIA_PAGE, baseUrl: `${CLAUDIA_ORIGIN}/` }}
        // her page stays her page: links open in the browser, never in here
        onShouldStartLoadWithRequest={(req) => {
          if (req.url === 'about:blank') return true
          if (isClaudiaUrl(req.url)) {
            if (!started.current) return (started.current = true)
            // a reload would load http://localhost itself, where nothing answers
            restart('her page tried to load again')
            return false
          }
          if (/^https?:/.test(req.url)) void Linking.openURL(req.url)
          return false
        }}
        onMessage={receive}
        // Android doesn't ask before its first load, so the first finished load counts too
        onLoadEnd={() => (started.current = true)}
        onContentProcessDidTerminate={() => restart('iOS ended her page')}
        onRenderProcessGone={() => restart('Android ended her page')}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        bounces={false}
        scrollEnabled={false}
        webviewDebuggingEnabled={__DEV__}
      />
      {notice ? (
        <View style={styles.notice} pointerEvents="none">
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.bg },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyText: { color: theme.dim, fontSize: 15, textAlign: 'center' },
  notice: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: theme.accent,
    paddingHorizontal: 14,
    paddingVertical: 6
  },
  noticeText: { color: theme.bg, fontSize: 12, fontWeight: '600' }
})
