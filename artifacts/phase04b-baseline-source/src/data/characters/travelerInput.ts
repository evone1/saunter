import { travelerAsset } from './traveler'

const directionByKey: Readonly<Record<string, string>> = {
  w: 'forward', arrowup: 'forward', s: 'back', arrowdown: 'back',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
}

export class TravelerInput {
  private held = new Set<string>()
  private pressedAt = new Map<string, number>()
  private releasedTap = new Map<string, number>()
  running = false

  private hasDirection(direction: string) {
    return [...this.held].some(key => directionByKey[key] === direction)
  }

  get forward() { return Number(this.hasDirection('forward')) - Number(this.hasDirection('back')) }
  get side() { return Number(this.hasDirection('right')) - Number(this.hasDirection('left')) }

  press(key: string, repeat: boolean, now: number) {
    const direction = directionByKey[key]
    if (!direction) return false
    if (repeat || this.held.has(key)) return true
    if (!this.hasDirection(direction)) {
      const first = this.releasedTap.get(direction)
      this.releasedTap.delete(direction)
      if (first !== undefined && now - first <= travelerAsset.movement.doubleTapMs) {
        this.running = true
        this.releasedTap.clear()
      }
      this.pressedAt.set(direction, now)
    }
    this.held.add(key)
    return true
  }

  release(key: string) {
    if (!this.held.delete(key)) return
    const direction = directionByKey[key]
    if (!this.hasDirection(direction)) {
      const time = this.pressedAt.get(direction)
      if (!this.running && time !== undefined) this.releasedTap.set(direction, time)
      this.pressedAt.delete(direction)
    }
    if (!this.held.size && this.running) this.reset()
  }

  reset() {
    this.held.clear()
    this.pressedAt.clear()
    this.releasedTap.clear()
    this.running = false
  }
}
