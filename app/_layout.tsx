import { useEffect } from 'react'
import { AppState } from 'react-native'
import { Stack, router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { tapServerFrame } from '../lib/claudia-bridge'
import { pushRoute } from '../lib/push-route'
import { CompanionClient } from '../lib/client'
import { loadIdentity } from '../lib/identity'
import { activeHost } from '../lib/hosts'
import { keychain, loadBook, randomBytes } from '../lib/secure-store'
import { useStore } from '../lib/store'
import { theme } from '../lib/theme'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false
  })
})

/** The host only pushes to a device that gave it a token, so this is opt-in. */
async function pushToken(): Promise<string | null> {
  if (!Device.isDevice) return null
  const existing = await Notifications.getPermissionsAsync()
  const granted =
    existing.granted || (await Notifications.requestPermissionsAsync()).granted
  if (!granted) return null
  try {
    return (await Notifications.getExpoPushTokenAsync()).data
  } catch {
    // no EAS project configured yet; everything else still works
    return null
  }
}

export default function Layout(): React.JSX.Element {
  const attach = useStore((s) => s.attach)
  const setIdentity = useStore((s) => s.setIdentity)
  const setStatus = useStore((s) => s.setStatus)
  const apply = useStore((s) => s.apply)

  // a tapped push opens what it is about; the last one too, if it launched the app
  useEffect(() => {
    const open = (response: Notifications.NotificationResponse | null): void => {
      const route = pushRoute(response?.notification.request.content.data)
      if (route) router.push(route)
    }
    void Notifications.getLastNotificationResponseAsync().then(open)
    const subscription = Notifications.addNotificationResponseReceivedListener(open)
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    let client: CompanionClient | null = null
    let token: string | null = null
    // The setup below awaits the keychain and the notification permission, so it
    // can still be running when this effect is torn down (a remount, or Fast
    // Refresh in a dev build). Without this the cleanup has nothing to
    // disconnect yet and the socket it goes on to open is left dangling —
    // connected, unreferenced and impossible to close.
    let cancelled = false

    void (async () => {
      const identity = await loadIdentity(keychain, randomBytes)
      if (cancelled) return
      setIdentity(identity)
      token = await pushToken()
      client = new CompanionClient(
        identity,
        {
          onStatus: setStatus,
          onFrame: (frame) => {
            apply(frame)
            tapServerFrame(frame)
          }
        },
        undefined,
        Device.deviceName ?? 'phone',
        () => token
      )
      const book = await loadBook()
      if (cancelled) return
      attach(client, book)
      const live = activeHost(book)
      if (live) client.connect(live)
    })()

    // The host skips a push for a session this device is looking at, so it has
    // to know when we stop looking.
    const subscription = AppState.addEventListener('change', (state) => {
      client?.reportForeground(state === 'active', null)
    })
    return () => {
      cancelled = true
      subscription.remove()
      client?.disconnect()
    }
  }, [attach, setIdentity, setStatus, apply])

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.panel },
          headerTintColor: theme.text,
          headerTitleStyle: { fontWeight: '600' },
          contentStyle: { backgroundColor: theme.bg }
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Sessions' }} />
        <Stack.Screen name="pair" options={{ title: 'Pair with a Mac' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="session/[tabId]" options={{ title: 'Session' }} />
        <Stack.Screen name="claudia" options={{ title: 'Claudia' }} />
      </Stack>
    </>
  )
}
