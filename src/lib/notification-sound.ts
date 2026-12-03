"use client"

// Toque curto de duas notas, gerado no navegador (sem arquivo de áudio).
// O navegador só deixa tocar som depois que a pessoa interagiu com a página
// (clique ou tecla): por isso o áudio é "destravado" no primeiro clique.
let context: AudioContext | null = null
let unlockInstalled = false

function getContext() {
  if (typeof window === "undefined") return null
  if (!context) {
    const AudioContextClass =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextClass) return null
    context = new AudioContextClass()
  }
  return context
}

export function installNotificationSoundUnlock() {
  if (unlockInstalled || typeof window === "undefined") return
  unlockInstalled = true
  const unlock = () => {
    getContext()
      ?.resume()
      .catch(() => {})
  }
  window.addEventListener("pointerdown", unlock, { passive: true })
  window.addEventListener("keydown", unlock)
}

export function playNotificationSound() {
  const audio = getContext()
  if (!audio || audio.state !== "running") return

  const notes = [
    { frequency: 880, start: 0 },
    { frequency: 1318.5, start: 0.14 },
  ]
  for (const note of notes) {
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    const startAt = audio.currentTime + note.start
    oscillator.type = "sine"
    oscillator.frequency.value = note.frequency
    gain.gain.setValueAtTime(0, startAt)
    gain.gain.linearRampToValueAtTime(0.25, startAt + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.45)
    oscillator.connect(gain).connect(audio.destination)
    oscillator.start(startAt)
    oscillator.stop(startAt + 0.5)
  }
}
