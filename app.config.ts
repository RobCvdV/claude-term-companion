import type { ConfigContext, ExpoConfig } from 'expo/config'

/**
 * APP_VARIANT=development builds "Claude Term Dev": its own bundle id, so it installs
 * beside the TestFlight app with its own keys and pairing, for a dev claude-term or Claudia.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const base = config as ExpoConfig
  if (process.env.APP_VARIANT !== 'development') return base
  return {
    ...base,
    name: 'Claude Term Dev',
    scheme: 'claude-term-dev',
    ios: { ...base.ios, bundleIdentifier: `${base.ios?.bundleIdentifier}.dev` },
    android: { ...base.android, package: `${base.android?.package}.dev` }
  }
}
