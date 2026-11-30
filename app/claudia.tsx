import { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, Vibration, View } from 'react-native'
import { useRouter } from 'expo-router'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import {
  CLAUDIA_PORT,
  onServerFrame,
  signable,
  snapshot,
  type FromPage,
  type ToPage
} from '../lib/claudia-bridge'
import { CLAUDIA_PAGE } from '../lib/claudia-page'
import type { ClientFrame } from '../lib/frames'
import { loadIdentity, type Identity } from '../lib/identity'
import { keychain, randomBytes } from '../lib/secure-store'
import { useStore } from '../lib/store'
import { theme } from '../lib/theme'

/**
 * Claudia, in a WebView: her page is bundled in the app, her look, voice and
 * brain come from her desktop app on the Mac, and claude-term is this app's own
 * connection, lent to her page.
 */
export default function Claudia(): React.JSX.Element {
  const router = useRouter()
  const web = useRef<WebView>(null)
  const identity = useRef<Identity | null>(null)
  const loaded = useRef(false)
  /** a new WebView after iOS ended the old one: an HTML source can't be reloaded */
  const [life, setLife] = useState(0)
  const host = useStore((s) => s.connection?.host ?? null)
  const status = useStore((s) => s.status)
  const detail = useStore((s) => s.detail)

  const post = (message: ToPage): void => {
    if (!loaded.current) return
    web.current?.injectJavaScript(`window.__claudiaFromApp(${JSON.stringify(message)});true;`)
  }

  useEffect(() => {
    void loadIdentity(keychain, randomBytes).then((id) => (identity.current = id))
    return onServerFrame((frame) => post({ type: 'frame', frame }))
  }, [])

  useEffect(() => {
    post({ type: 'status', status, detail: detail ?? undefined })
  }, [status, detail])

  const receive = async (event: WebViewMessageEvent): Promise<void> => {
    let message: FromPage
    try {
      message = JSON.parse(event.nativeEvent.data) as FromPage
    } catch {
      return
    }
    switch (message.type) {
      case 'loaded': {
        const id = identity.current ?? (await loadIdentity(keychain, randomBytes))
        identity.current = id
        loaded.current = true
        if (host) post({ type: 'config', host, port: CLAUDIA_PORT, deviceId: id.deviceId })
        const state = useStore.getState()
        for (const m of snapshot({ ...state, deviceId: id.deviceId })) post(m)
        return
      }
      case 'sign': {
        const id = identity.current
        if (!id || !signable(message.text, id.deviceId)) return
        post({ type: 'signed', id: message.id, signature: id.signText(message.text) })
        return
      }
      case 'send': {
        const frame = message.frame
        if (frame.type === 'focus') router.push(`/session/${frame.tabId}`)
        else useStore.getState().client?.send(frame as ClientFrame)
        return
      }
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

  return (
    <WebView
      key={life}
      ref={web}
      style={styles.page}
      originWhitelist={['*']}
      // a localhost origin is a secure context, so her microphone works
      source={{ html: CLAUDIA_PAGE, baseUrl: 'http://localhost/' }}
      onMessage={(e) => void receive(e)}
      onContentProcessDidTerminate={() => {
        console.log('[claudia] iOS ended her page; starting it again')
        loaded.current = false
        setLife((n) => n + 1)
      }}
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
