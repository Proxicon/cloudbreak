// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Cloudbreak edit. Include only the renderer-free washed-silt functions.
import { smooth, swellNoise as noise } from './base.js'

const { abs, sin, exp } = Math

// Follow a parcel backwards through a laterally varying current. Converging
// paths scour the fines. Slow pockets retain the lighter fraction.
function stream(x, z) {
  return x + .74 * sin(z * .64) + .5 * sin(x * .57 + z * .38)
}

// Inside bends accumulate a tongue of sand. Reverse the active bank
// with curvature and widen the tongue downstream of each bend.
function pointBar(x, z) {
  const centre = stream(x, z)
  const turn = stream(x, z + 1.4) + stream(x, z - 1.4) - 2 * centre
  const side = Math.tanh(5 * turn)
  const spread = smooth(-6, 1, z)
  const axis = centre + side * (.25 + .48 * spread) + .13 * sin(1.71 * z + x)
  return exp(-axis * axis * (6 + 13 * abs(side))) * (.17 + .83 * abs(side))
}

// Flow splits around a stranded tongue then rejoins below its tip.
export function distributary(x, z) {
  const branch = smooth(-5, -1.2, z) * (1 - smooth(1.74, 4.1, z))
  const offset = stream(x, z) + .21 * sin(z * 1.71 + x)
  return Math.min(abs(offset + branch * (.84 + .26 * sin(2 * z))),
    abs(offset - branch * (.57 + .21 * sin(1.3 * z))))
}

export function floodplain(x, z) {
  const d = abs(stream(x, z)) + .29 * (noise(3 * x, 2 * z, 773) - .5)
  // At the foot of the slope the unconfined current spreads and
  // divides around bars left by earlier pulses.
  const fan = smooth(-6, 1, z)
  const width = 1 + .83 * fan
  const lag = pointBar(x, z)
  const cut = 1 - smooth(.09, .49, distributary(x, z))
  return smooth(.39 * width, 1.46 * width, d) * (.11 + .23 * noise(.51 * x, .72 * z, 774))
    - .081 * cut + .027 * noise(4 * x, .83 * z, 775) - .036 * wash(x, z) + .089 * fan * lag * (.38 + noise(x * 2.4, z, 1245))
}

function wash(x, z) {
  const channel = stream(x, z)
  const active = .09 + .91 * (1 - smooth(.36, 1.42, abs(channel)))
  let a = channel + .32 * (noise(x * 1.52, z * 1.71, 772) - .5),
    b = a + .025
  for (let i = 0; i < 5; i++) {
    a -= .042 * (noise(a * 5 + z * .55, z * 2, 771) - .5)
    b -= .042 * (noise(b * 5 + z * .55, z * 2, 771) - .5)
    z -= .075
  }
  return active * smooth(.013, .039, b - a)
}
