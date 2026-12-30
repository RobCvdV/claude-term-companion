import { beforeEach, expect, it, vi } from 'vitest'

const picker = vi.hoisted(() => ({ launch: vi.fn() }))
const made = vi.hoisted(() => ({ resize: vi.fn(), base64: 'AAAA' }))
vi.mock('expo-image-picker', () => ({ launchImageLibraryAsync: picker.launch }))
vi.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: (uri: string) => ({
      resize: made.resize,
      renderAsync: async () => ({
        saveAsync: async () => ({ uri: `${uri}.jpg`, base64: made.base64 })
      })
    })
  }
}))

import { MAX_IMAGE_CHARS } from './frames'
import { pickScreenshots } from './screenshots'

const pick = (...sizes: [number, number][]): void => {
  const assets = sizes.map(([width, height], i) => ({ uri: `file:///${i}`, width, height }))
  picker.launch.mockResolvedValue({ canceled: false, assets })
}

beforeEach(() => {
  made.resize.mockReset()
  made.base64 = 'AAAA'
})

it('scales the long edge down, and leaves a small picture its size', async () => {
  pick([1290, 2796], [4000, 3000], [800, 600])
  const shots = await pickScreenshots(3)
  expect(made.resize.mock.calls).toEqual([[{ height: 2000 }], [{ width: 2000 }]])
  expect(shots[0]).toEqual({ uri: 'file:///0.jpg', image: { type: 'image/jpeg', data: 'AAAA' } })
})

it('takes no more than asked for, and nothing when you back out', async () => {
  pick([10, 10], [10, 10])
  expect(await pickScreenshots(1)).toHaveLength(1)
  picker.launch.mockResolvedValue({ canceled: true, assets: null })
  expect(await pickScreenshots(3)).toEqual([])
})

it('refuses a picture the Mac would not take', async () => {
  pick([10, 10])
  made.base64 = 'A'.repeat(MAX_IMAGE_CHARS + 1)
  await expect(pickScreenshots(1)).rejects.toThrow()
})
