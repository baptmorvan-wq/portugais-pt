import { beforeEach, describe, expect, it, vi } from 'vitest'

// Faux pont natif : ce que l'app iPhone renverrait.
const native = vi.hoisted(() => ({
  info: vi.fn(),
  stage: vi.fn(),
  apply: vi.fn(),
  ready: vi.fn(),
}))
vi.mock('@capacitor/core', () => ({ registerPlugin: () => native }))

import { checkForUpdate, fileUrl, planUpdate, reinstallWanted, SITE, versionId, type BuildManifest } from '../../src/platform/update'

const build = (time: number, files: Record<string, string>, nativeHash = 'n1'): BuildManifest => ({ time, sha: 's' + time, native: nativeHash, files })

describe('mise à jour de l’app iPhone sans réinstaller', () => {
  it('les voix viennent du site, le reste de la version iPhone', () => {
    expect(fileUrl('audio/ab12.mp3', 'https://x/')).toBe('https://x/audio/ab12.mp3')
    expect(fileUrl('audio/index.json', 'https://x/')).toBe('https://x/ios-web/audio/index.json')
    expect(fileUrl('assets/index-1.js', 'https://x/')).toBe('https://x/ios-web/assets/index-1.js')
    expect(fileUrl('data/mots é.json', 'https://x/')).toBe('https://x/ios-web/data/mots%20%C3%A9.json')
  })

  it('ne télécharge que ce qui a changé depuis l’app installée, et reprend ce que la mise à jour en service a déjà', () => {
    const bundled = build(1, { 'index.html': 'a', 'assets/x.js': 'b', 'audio/1.mp3': 'c', 'audio/2.mp3': 'd' })
    const current = build(2, { 'index.html': 'a2', 'assets/y.js': 'e', 'audio/1.mp3': 'c', 'audio/2.mp3': 'd', 'audio/3.mp3': 'f' })
    const remote = build(3, { 'index.html': 'a3', 'assets/y.js': 'e', 'audio/1.mp3': 'c', 'audio/2.mp3': 'd2', 'audio/3.mp3': 'f' })
    const plan = planUpdate(remote, bundled, current, 'https://x/')
    expect(plan.keep.sort()).toEqual(['assets/y.js', 'audio/3.mp3'])
    expect(plan.download.map((f) => f.p).sort()).toEqual(['audio/2.mp3', 'fala-build.json', 'index.html'])
    expect(plan.download.find((f) => f.p === 'audio/2.mp3')).toEqual({ p: 'audio/2.mp3', h: 'd2', u: 'https://x/audio/2.mp3' })
  })

  describe('recherche', () => {
    const bundled = build(100, { 'index.html': 'a', 'audio/1.mp3': 'c' })
    let remoteVersion: object
    let remoteBuild: BuildManifest
    beforeEach(() => {
      ;(globalThis as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true }
      localStorage.clear()
      Object.values(native).forEach((f) => f.mockReset())
      native.info.mockResolvedValue({ bundled: JSON.stringify(bundled), active: null, activeBuild: null, pending: null, bad: [], rolledBack: null })
      native.stage.mockResolvedValue({ ok: true })
      remoteBuild = build(200, { 'index.html': 'a2', 'audio/1.mp3': 'c', 'audio/9.mp3': 'z' })
      remoteVersion = { time: 200, sha: 's200', native: 'n1' }
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          const body = url.startsWith(SITE + 'ios-web/fala-version.json') ? remoteVersion : url.startsWith(SITE + 'ios-web/fala-build.json') ? remoteBuild : null
          return { ok: !!body, status: body ? 200 : 404, json: async () => body }
        }),
      )
    })

    it('télécharge une version plus récente au même code natif', async () => {
      const s = await checkForUpdate()
      expect(s.kind).toBe('ready')
      expect(native.stage).toHaveBeenCalledTimes(1)
      const arg = native.stage.mock.calls[0][0]
      expect(arg.version).toBe(versionId(remoteBuild))
      expect(arg.files.map((f: { p: string }) => f.p).sort()).toEqual(['audio/9.mp3', 'fala-build.json', 'index.html'])
    })

    it('rien à faire si la version en ligne n’est pas plus récente', async () => {
      remoteVersion = { time: 100, sha: 's100', native: 'n1' }
      expect((await checkForUpdate()).kind).toBe('uptodate')
      expect(native.stage).not.toHaveBeenCalled()
    })

    it('ne retélécharge pas une version qui n’avait pas démarré', async () => {
      native.info.mockResolvedValue({ bundled: JSON.stringify(bundled), active: null, activeBuild: null, pending: null, bad: ['200-s200'], rolledBack: '200-s200' })
      expect((await checkForUpdate()).kind).toBe('uptodate')
      expect(native.stage).not.toHaveBeenCalled()
    })

    it('code natif changé : propose de réinstaller au lieu de télécharger', async () => {
      remoteVersion = { time: 200, sha: 's200', native: 'n2' }
      expect((await checkForUpdate()).kind).toBe('reinstall')
      expect(native.stage).not.toHaveBeenCalled()
      expect(reinstallWanted()?.native).toBe('n2')
    })

    it('une fois la nouvelle app installée, la proposition disparaît', async () => {
      localStorage.setItem('fala.update.reinstall', JSON.stringify({ time: 200, sha: 's200', native: 'n1' }))
      await checkForUpdate()
      expect(reinstallWanted()).toBeNull()
    })

    it('ancienne app sans le module de mise à jour : aucune erreur visible', async () => {
      native.info.mockRejectedValue(new Error('not implemented'))
      expect((await checkForUpdate()).kind).toBe('error')
    })
  })
})
