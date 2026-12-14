import { useEffect, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import {
  AWAKE_DAYS,
  AWAKE_WEEK,
  awakeChoices,
  awakeLabel,
  hm,
  parseHm,
  type AwakeSchedule,
  type AwakeWindow
} from '../lib/frames'
import { useStore } from '../lib/store'
import { theme } from '../lib/theme'

/** A day's time when you first switch it on. */
const DEFAULT_WINDOW: AwakeWindow = { from: 8 * 60, to: 18 * 60 }

/** A tiny clock face whose hands point at `until`; empty while the Mac may sleep. */
export function ClockFace({ until, size = 16 }: { until: number | null; size?: number }): React.JSX.Element {
  const at = until ? new Date(until) : null
  const color = at ? theme.warn : theme.faint
  const hand = (length: number, deg: number, width: number): React.JSX.Element => (
    <View
      style={{
        position: 'absolute',
        left: size / 2 - width / 2 - 1.5,
        top: size / 2 - length - 1.5,
        width,
        height: length,
        borderRadius: width,
        backgroundColor: color,
        transformOrigin: 'bottom',
        transform: [{ rotate: `${deg}deg` }]
      }}
    />
  )
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1.5,
        borderColor: color,
        borderStyle: at ? 'solid' : 'dashed'
      }}
    >
      {at && hand(size * 0.25, ((at.getHours() % 12) + at.getMinutes() / 60) * 30, 2)}
      {at && hand(size * 0.36, at.getMinutes() * 6, 1.5)}
    </View>
  )
}

function TimeField({
  value,
  onChange,
  disabled
}: {
  value: number
  onChange: (minutes: number) => void
  disabled: boolean
}): React.JSX.Element {
  const [text, setText] = useState(hm(value % 1440))
  useEffect(() => setText(hm(value % 1440)), [value])
  return (
    <TextInput
      style={[styles.time, disabled && styles.off]}
      value={text}
      editable={!disabled}
      onChangeText={setText}
      keyboardType="numbers-and-punctuation"
      selectTextOnFocus
      onEndEditing={() => {
        const minutes = parseHm(text)
        if (minutes === null) setText(hm(value % 1440))
        else onChange(minutes)
      }}
    />
  )
}

/**
 * Until when the Mac is kept awake, as a clock in the header. A tap opens a
 * sheet to pick another time, let it sleep, or set the times each day that
 * keep it awake by themselves. Hidden for a Mac too old to say.
 */
export function AwakeClock(): React.JSX.Element | null {
  const awake = useStore((s) => s.awake)
  const status = useStore((s) => s.status)
  const setAwake = useStore((s) => s.setAwake)
  const setSchedule = useStore((s) => s.setAwakeSchedule)
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState('')
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  if (!awake || status !== 'ready') return null
  const until = awake.until !== null && awake.until > now ? awake.until : null
  const label = until ? awakeLabel(until, new Date(now)) : null

  const pick = (at: number | null): void => {
    setAwake(at)
    setOpen(false)
  }
  const pickCustom = (): void => {
    const minutes = parseHm(custom)
    if (minutes === null) return
    const at = new Date()
    at.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
    if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1)
    pick(at.getTime())
  }
  const setDay = (day: number, w: AwakeWindow | null): void =>
    setSchedule(awake.schedule.map((x, i) => (i === day ? w : x)) as AwakeSchedule)

  return (
    <>
      <Pressable
        style={styles.chip}
        hitSlop={8}
        onPress={() => {
          setNow(Date.now())
          setCustom('')
          setOpen(true)
        }}
        accessibilityLabel={until ? `Mac kept awake until ${label}` : 'The Mac may sleep'}
      >
        <ClockFace until={until} />
        {label ? <Text style={styles.chipText}>{label}</Text> : null}
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={styles.head}>
                <ClockFace until={until} size={22} />
                <Text style={styles.headText}>
                  {until
                    ? `Awake until ${label}${awake.scheduled ? ' · today’s set time' : ''}`
                    : 'The Mac may sleep'}
                </Text>
              </View>

              <View style={styles.choices}>
                {awakeChoices(new Date(now)).map((c) => (
                  <Pressable key={c.label} style={styles.choice} onPress={() => pick(c.until)}>
                    <Text style={styles.choiceText}>{c.label}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.customRow}>
                <Text style={styles.dim}>Until</Text>
                <TextInput
                  style={styles.time}
                  value={custom}
                  onChangeText={setCustom}
                  placeholder="19:30"
                  placeholderTextColor={theme.faint}
                  keyboardType="numbers-and-punctuation"
                  returnKeyType="done"
                  onSubmitEditing={pickCustom}
                />
                <Pressable
                  style={[styles.choice, parseHm(custom) === null && styles.off]}
                  disabled={parseHm(custom) === null}
                  onPress={pickCustom}
                >
                  <Text style={styles.choiceText}>Set</Text>
                </Pressable>
              </View>

              {until ? (
                <Pressable style={styles.sleep} onPress={() => pick(null)}>
                  <Text style={styles.sleepText}>Let it sleep now</Text>
                </Pressable>
              ) : null}

              <Text style={styles.section}>EVERY DAY, KEEP IT AWAKE</Text>
              {AWAKE_WEEK.map((day) => {
                const w = awake.schedule[day] ?? null
                return (
                  <View key={day} style={styles.day}>
                    <Switch
                      value={!!w}
                      onValueChange={(on) => setDay(day, on ? DEFAULT_WINDOW : null)}
                    />
                    <Text style={[styles.dayName, !w && styles.off]}>{AWAKE_DAYS[day]}</Text>
                    <TimeField
                      value={(w ?? DEFAULT_WINDOW).from}
                      disabled={!w}
                      onChange={(from) => w && setDay(day, { ...w, from: Math.min(from, 1439) })}
                    />
                    <Text style={styles.dim}>–</Text>
                    <TimeField
                      value={(w ?? DEFAULT_WINDOW).to}
                      disabled={!w}
                      onChange={(to) => w && setDay(day, { ...w, to })}
                    />
                  </View>
                )
              })}
              <Text style={styles.note}>
                Started or running inside these times, claude-term keeps the Mac awake until they end.
              </Text>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  chipText: { color: theme.warn, fontSize: 13, fontFamily: theme.mono },
  scrim: { flex: 1, backgroundColor: '#000a', justifyContent: 'flex-end' },
  sheet: { backgroundColor: theme.panel, padding: 14, paddingBottom: 34, maxHeight: '85%' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  headText: { color: theme.text, fontSize: 16, fontWeight: '600' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    backgroundColor: theme.panelHi,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    minWidth: '30%',
    flexGrow: 1,
    alignItems: 'center'
  },
  choiceText: { color: theme.text, fontSize: 15, fontWeight: '600' },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  time: {
    color: theme.text,
    backgroundColor: theme.bg,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontFamily: theme.mono,
    fontSize: 15,
    minWidth: 70,
    textAlign: 'center'
  },
  sleep: { paddingVertical: 12, marginTop: 6 },
  sleepText: { color: theme.bad, fontSize: 16, fontWeight: '600' },
  section: { color: theme.faint, fontSize: 11, letterSpacing: 1, marginTop: 14, marginBottom: 4 },
  day: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  dayName: { color: theme.text, fontSize: 15, width: 38 },
  dim: { color: theme.dim, fontSize: 15 },
  off: { opacity: 0.4 },
  note: { color: theme.dim, fontSize: 12, lineHeight: 18, marginTop: 10 }
})
