import type { NavRoute, RouteStep, StepModifier, StepType, XY } from './types'
import { bearing, pointAt, turnAngle } from './geometry'
import type { NavNetwork } from './network'
import { bearingOut, type Leg } from './router'

const COMPASS = ['北', '東北', '東', '東南', '南', '西南', '西', '西北']
const WORDS: Record<StepModifier, string> = {
  straight: '直行', 'slight-left': '靠左前進', left: '左轉', 'sharp-left': '向左急轉', 'slight-right': '靠右前進', right: '右轉', 'sharp-right': '向右急轉',
  uturn: '迴轉', up: '上階梯', down: '下階梯',
}
/** Bearings are read over this distance, so a small kink at a junction does not change the instruction. */
const LOOK_M = 12

export function modifierOf(angle: number): StepModifier {
  const size = Math.abs(angle), side = angle < 0 ? 'left' : 'right'
  return size < 25 ? 'straight' : size < 50 ? `slight-${side}` : size < 120 ? side : size < 165 ? `sharp-${side}` : 'uturn'
}

const sayTurn = (turn: StepModifier, from: string, to: string) => !to ? WORDS[turn] : to === from ? `${WORDS[turn]}，繼續走${to}` : `${WORDS[turn].replace('前進', '')}進入${to}`

/** An instruction is given only where the traveller has to decide, at stairs, and where the road changes its name. */
export function buildSteps(net: NavNetwork, legs: Leg[], route: NavRoute, target: XY, destinationName: string): RouteStep[] {
  const { points, cumulativeM: cum, segments, distanceM, mode } = route, steps: RouteStep[] = []
  const at = (s: number) => pointAt(points, cum, Math.max(0, Math.min(distanceM, s)))
  const before = (s: number) => bearing(at(s - LOOK_M), at(s)), after = (s: number) => bearing(at(s), at(s + LOOK_M))
  const add = (type: StepType, modifier: StepModifier | null, atM: number, roadName: string, instruction: string) => {
    const out = atM >= distanceM ? before(distanceM) : after(atM)
    steps.push({ index: steps.length, type, modifier, atM, lengthM: 0, durationS: 0, point: at(atM), bearingBefore: atM > 0 ? before(atM) : out, bearingAfter: out, roadName, instruction })
  }
  const edge = (i: number) => net.edges[legs[i].d >> 1], first = segments[0]
  let came = ''                                                                        // road before the latest turn
  add('depart', null, 0, first.roadName, `${first.roadName ? `沿${first.roadName}` : ''}向${COMPASS[Math.round(after(0) / 45) % 8]}出發`)

  for (let i = 1; i < legs.length; i++) {
    const d = legs[i].d, from = legs[i - 1].d, s = segments[i].fromM, was = segments[i - 1], name = segments[i].roadName
    const incoming = before(s), angle = turnAngle(incoming, after(s)), turn = modifierOf(angle)
    if (edge(i).roadClass === 'steps' && was.roadClass !== 'steps') {
      const way: StepModifier = (d & 1 ? -edge(i).climbM : edge(i).climbM) >= 0 ? 'up' : 'down'
      add('steps', way, s, name, `${turn === 'straight' ? '' : `${WORDS[turn]}，`}${WORDS[way]}`); continue
    }
    if ((d ^ from) === 1) { add('turn', 'uturn', s, name, '在路底迴轉'); continue }
    const others = net.outgoing(net.head(from), mode).filter(x => x !== d && (x ^ from) !== 1)
    if (!others.length || edge(i).flags.includes('area') && edge(i - 1).flags.includes('area')) continue          // no choice, or walking round a square
    const last = steps[steps.length - 1]
    if (last.type === 'turn' && last.modifier !== 'uturn' && s - last.atM < LOOK_M) {
      // Two junctions this close are one manoeuvre for the traveller: read the turn across both.
      const start = last.atM, whole = turnAngle(before(start), after(s)), both = modifierOf(whole)
      steps.pop()
      if (both === 'straight') { if (name && name !== came) add('continue', 'straight', start, name, `直行進入${name}`); continue }
      const merged: StepModifier = both !== 'uturn' ? both : turn.endsWith('left') ? 'sharp-left' : 'sharp-right'
      add('turn', merged, start, name, sayTurn(merged, came, name))
      const step = steps[steps.length - 1]
      step.bearingAfter = after(s); continue
    }
    const straighter = others.some(x => Math.abs(turnAngle(incoming, bearingOut(net, x))) < Math.abs(angle) - 5)
    const renamed = !!name && name !== was.roadName
    if (turn === 'straight') { if (renamed && was.roadName) add('continue', 'straight', s, name, `直行進入${name}`); continue }
    if (!straighter && Math.abs(angle) < 50 && !renamed) continue                                                  // the road bends, everything else leaves it
    came = was.roadName; add('turn', turn, s, name, sayTurn(turn, came, name))
  }

  const offset = route.end.distanceM > 4 && distanceM > 1 ? turnAngle(before(distanceM), bearing(at(distanceM), target)) : 0
  const side = Math.abs(offset) > 30 && Math.abs(offset) < 150 ? `，在${offset < 0 ? '左' : '右'}側` : ''
  add('arrive', null, distanceM, segments[segments.length - 1].roadName, `抵達${destinationName || '目的地'}${side}`)
  for (let i = 0; i < steps.length - 1; i++) {
    const a = steps[i].atM, b = steps[i + 1].atM
    steps[i].lengthM = b - a
    steps[i].durationS = secondsBetween(route, a, b)
  }
  return steps
}

/** Estimated seconds between two distances along the route. */
export function secondsBetween(route: NavRoute, from: number, to: number) {
  let t = 0
  for (const g of route.segments) { const overlap = Math.min(to, g.toM) - Math.max(from, g.fromM); if (overlap > 0) t += overlap / (g.toM - g.fromM) * g.durationS }
  return t
}
