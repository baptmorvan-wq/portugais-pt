import { expect, test } from '@playwright/test'

// Voix des mots : un seul lecteur audio, débloqué au premier toucher, pour les deux vitesses
// (sur iPhone, la lecture par Web Audio restait muette). Jamais refusées.

/** Une seconde de silence au format WAV (servie à la place des fichiers MP3). */
function wav(): Buffer {
  const rate = 8000
  const n = rate
  const b = Buffer.alloc(44 + n, 128)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + n, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate, 28)
  b.writeUInt16LE(1, 32)
  b.writeUInt16LE(8, 34)
  b.write('data', 36)
  b.writeUInt32LE(n, 40)
  return b
}

test.use({ serviceWorkers: 'block', launchOptions: { args: ['--autoplay-policy=user-gesture-required'] } })

test('les voix jouent : lecture automatique du nouveau mot et bouton Écouter', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
    const w = window as unknown as { __plays: string[]; __players: Set<HTMLMediaElement> }
    w.__plays = []
    w.__players = new Set()
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      w.__players.add(this)
      const src = this.src
      const p = play.call(this)
      p.then(
        () => w.__plays.push('ok ' + src.split('/').pop()),
        (e: Error) => w.__plays.push('refus ' + e.name + ' ' + src.split('/').pop()),
      )
      return p
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: number[]) {
      // Les voix durent une seconde ici ; les sons générés et le « déblocage » sont bien plus courts.
      if ((this.buffer?.duration ?? 0) > 0.9) w.__plays.push('webaudio ' + this.context.state)
      return start.apply(this, args as [number?, number?, number?])
    }
  })
  // Tous les textes du catalogue ont « leur » fichier audio.
  await page.route('**/audio/index.json', async (route) => {
    const hashes = await page.evaluate(async () => {
      const h = (s: string) => {
        let x = 0x811c9dc5
        const t = s.trim()
        for (let i = 0; i < t.length; i++) {
          x ^= t.charCodeAt(i)
          x = Math.imul(x, 0x01000193)
        }
        return (x >>> 0).toString(16).padStart(8, '0')
      }
      const r = await fetch('./data/vocabulaire.json').then((x) => x.json())
      return r.items.flatMap((i: { pt: string; ex: { pt: string } }) => [h(i.pt), h(i.ex.pt)])
    })
    await route.fulfill({ json: hashes })
  })
  // Les phrases d'exemple ont aussi leur vraie voix lente (mots séparés).
  await page.route('**/audio/slow.json', async (route) => {
    const hashes = await page.evaluate(async () => {
      const h = (s: string) => {
        let x = 0x811c9dc5
        const t = s.trim()
        for (let i = 0; i < t.length; i++) {
          x ^= t.charCodeAt(i)
          x = Math.imul(x, 0x01000193)
        }
        return (x >>> 0).toString(16).padStart(8, '0')
      }
      const r = await fetch('./data/vocabulaire.json').then((x) => x.json())
      return r.items.map((i: { ex: { pt: string } }) => h(i.ex.pt))
    })
    await route.fulfill({ json: hashes })
  })
  await page.route('**/audio/*.mp3', (route) => route.fulfill({ body: wav(), contentType: 'audio/wav' }))

  await page.goto('/')
  await page.getByRole('button', { name: /^Leçon du jour/ }).click()
  await page.getByRole('button', { name: 'Je ne les connais pas, on continue' }).click()
  await expect(page.getByRole('button', { name: /^Écouter : / }).first()).toBeVisible()

  const plays = () => page.evaluate(() => (window as unknown as { __plays: string[] }).__plays)
  const voices = async (from = 0) => (await plays()).slice(from).filter((p) => p.startsWith('ok ') && p.endsWith('.mp3')).length
  const refused = async () => (await plays()).filter((p) => p.startsWith('refus') && p.endsWith('.mp3'))
  // Le mot se fait entendre tout seul.
  await expect.poll(() => voices()).toBeGreaterThan(0)

  // Bouton Écouter : rejoue.
  const before = (await plays()).length
  await page.getByRole('button', { name: /^Écouter : / }).first().click()
  await expect.poll(() => voices(before)).toBeGreaterThan(0)

  // Lentement : même lecteur, jamais refusé.
  const n = (await plays()).length
  await page.getByRole('button', { name: /^Écouter lentement : / }).first().click()
  await expect.poll(async () => (await plays()).slice(n).some((p) => p.startsWith('ok ') && p.endsWith('.mp3'))).toBe(true)
  await page.getByRole('button', { name: /^Écouter lentement : / }).nth(1).click()
  await expect.poll(async () => (await plays()).slice(n).filter((p) => p.startsWith('ok ') && p.endsWith('.mp3')).length).toBe(2)
  // Mot seul : le fichier normal ralenti ; phrase : le fichier lent où les mots sont séparés.
  const slowPlays = (await plays()).slice(n).filter((p) => p.startsWith('ok '))
  expect(slowPlays[0]).not.toContain('-lent')
  expect(slowPlays[1]).toMatch(/-lent\.mp3$/)
  expect(await refused()).toEqual([])
  const players = await page.evaluate(() => [...(window as unknown as { __players: Set<HTMLMediaElement> }).__players].filter((a) => a.src.endsWith('.mp3')).length)
  expect(players).toBe(1)
})

test('voix Piper peu nette : la voix pt-PT de l’iPhone la remplace, mot par mot en lent', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
    const w = window as unknown as { __said: string[]; __plays: string[] }
    w.__said = []
    w.__plays = []
    const voice = { lang: 'pt-PT', name: 'Joana', voiceURI: 'joana', default: true, localService: true }
    speechSynthesis.getVoices = () => [voice as unknown as SpeechSynthesisVoice]
    // Le navigateur refuse une voix factice : on ignore simplement le choix de voix.
    Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { set() {}, get: () => null, configurable: true })
    speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      if (u.text.trim()) w.__said.push(u.text)
      setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 20)
    }
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (this.src.endsWith('.mp3')) w.__plays.push(this.src.split('/').pop()!)
      return play.call(this)
    }
  })
  const allHashes = async () =>
    page.evaluate(async () => {
      const h = (s: string) => {
        let x = 0x811c9dc5
        const t = s.trim()
        for (let i = 0; i < t.length; i++) {
          x ^= t.charCodeAt(i)
          x = Math.imul(x, 0x01000193)
        }
        return (x >>> 0).toString(16).padStart(8, '0')
      }
      const r = await fetch('./data/vocabulaire.json').then((x) => x.json())
      return r.items.flatMap((i: { pt: string; ex: { pt: string } }) => [h(i.pt), h(i.ex.pt)])
    })
  // Tout existe en fichier, mais tout est encore en voix Piper.
  await page.route('**/audio/index.json', async (route) => route.fulfill({ json: await allHashes() }))
  await page.route('**/audio/piper.json', async (route) => route.fulfill({ json: await allHashes() }))
  await page.route('**/audio/*.mp3', (route) => route.fulfill({ body: wav(), contentType: 'audio/wav' }))

  await page.goto('/')
  await page.getByRole('button', { name: /^Leçon du jour/ }).click()
  await page.getByRole('button', { name: 'Je ne les connais pas, on continue' }).click()
  const word = page.getByRole('button', { name: /^Écouter : / }).first()
  await expect(word).toBeVisible()
  const pt = (await word.getAttribute('aria-label'))!.replace('Écouter : ', '')
  const said = () => page.evaluate(() => (window as unknown as { __said: string[] }).__said)
  // Le mot se dit tout seul en arrivant, puis au toucher.
  await expect.poll(async () => (await said()).filter((t) => t === pt).length).toBe(1)
  await word.click()
  await expect.poll(async () => (await said()).filter((t) => t === pt).length).toBe(2)

  // Phrase en lent : un mot à la fois.
  const sentence = page.getByRole('button', { name: /^Écouter lentement : / }).nth(1)
  const text = (await sentence.getAttribute('aria-label'))!.replace('Écouter lentement : ', '')
  const before = (await said()).length
  await sentence.click()
  const words = text.trim().split(/\s+/)
  await expect.poll(async () => (await said()).slice(before)).toEqual(words)
  expect(await page.evaluate(() => (window as unknown as { __plays: string[] }).__plays)).toEqual([])
})
