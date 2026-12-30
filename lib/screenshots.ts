import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { launchImageLibraryAsync } from 'expo-image-picker'
import { MAX_IMAGE_CHARS, type PromptImage } from './frames'

/** Claude sees no more detail than this, and it travels over a phone network. */
const MAX_EDGE = 2000

export interface Screenshot {
  /** for showing it here */
  uri: string
  image: PromptImage
}

/** Lets you pick pictures, made small enough to send; none when you back out. */
export async function pickScreenshots(limit: number): Promise<Screenshot[]> {
  const picked = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit
  })
  if (picked.canceled) return []
  // Android versions without its photo picker ignore the limit
  return Promise.all(picked.assets.slice(0, limit).map(shrink))
}

async function shrink(asset: { uri: string; width: number; height: number }): Promise<Screenshot> {
  const context = ImageManipulator.manipulate(asset.uri)
  const { width, height } = asset
  if (Math.max(width, height) > MAX_EDGE)
    context.resize(width > height ? { width: MAX_EDGE } : { height: MAX_EDGE })
  const image = await context.renderAsync()
  const { uri, base64 } = await image.saveAsync({
    base64: true,
    compress: 0.85,
    format: SaveFormat.JPEG
  })
  if (!base64 || base64.length > MAX_IMAGE_CHARS) throw new Error('picture too large to send')
  return { uri, image: { type: 'image/jpeg', data: base64 } }
}
