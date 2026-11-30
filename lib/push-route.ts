/** Where a tapped push opens the app; null leaves it where it is. */
export function pushRoute(data: unknown): '/claudia' | null {
  const d = data as { kind?: unknown; topic?: unknown } | null
  // Claudia asked claude-term to push it; her page takes the rest from her Mac
  if (d?.kind === 'device' && d.topic === 'claudia') return '/claudia'
  return null
}
