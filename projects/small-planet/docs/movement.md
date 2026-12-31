# Movement notes

Why walking felt off, and what changed on 31 Dec 2026.
Marker movement-smooth-2026-12-31.

## What was wrong, in order

1. No render interpolation, rigid camera. Physics ran at
   120Hz and the screen drew the latest physics state. At
   144Hz some frames moved a full step and some moved
   nothing. Measured render step variation was CV 0.45 at
   144Hz, with zero-length steps. The camera copied its
   target exactly, so it transmitted every step.
2. Triple lag. Velocity eased at 4.5/s, heading at 5.5/s,
   camera follow at 2.2/s. Each trailed the last. Start to
   90 percent of top speed took 0.52s. Stopping took 0.48s
   and 0.33 units.
3. Heading faced the wish, not the travel. Press S at full
   speed and the body tried to face backwards while the feet
   kept going forwards. Worse, heading used vector lerp,
   which stalls dead at 180 degrees: renormalising each step
   put the heading straight back where it started. He
   moonwalked backwards for as long as S was held.
4. Direction lock fought the camera. Held input captured a
   world direction and transported it, while the camera
   followed the heading. A, D and S swung the view, and
   steering had to rotate the lock by hand.
5. Terrain snap. Feet and camera target used the exact
   terrain height every frame, so every bump bobbed both.
6. Collision animation ran pre-collision. Running at a wall
   animated at the speed he wanted, not the speed he got,
   and velocity re-accelerated into the wall every tick.
7. Foot slide. Walk phase advanced at 3.86 rad per unit.
   Full swing steps about 0.56 units, so a cycle covers
   about 1.12 units and wants 5.6 rad per unit. Feet were
   sliding at about half ground speed. Bob also peaked at
   leg extremes instead of mid-stance.

## What it does now

- Kinematic tangent controller. Wish direction is worked out
  fresh every physics tick: camera forward projected onto
  the tangent plane at the traveller, right is forward cross
  up, fallback is his facing. No direction lock.
- Camera heading is independent. It is parallel transported
  as he walks and dragged by the player. It aligns behind
  him slowly (1.1/s) and only through a gate: pushing
  roughly forward, view not dragged away, already facing
  roughly where the camera looks. A, D and S never swing it.
- Velocity eases at 11/s accelerating, 16/s stopping,
  19/s pushing against current travel. Top speed stays the
  calm 2.2. Stick deadzone 0.12, curve 1.35, with hysteresis
  (on past 0.16, off below 0.09) so a resting thumb does
  not chatter. Half stick is still a stroll, about 0.71 u/s.
- Facing is separate from velocity. It follows actual travel
  while moving, the wish while nearly stopped or pushing
  against travel. Turns are by signed angle, ease 10/s,
  capped at 8 rad/s. No nlerp, no 180 stall.
- Render interpolation. Main snapshots the previous physics
  state before each step and passes the accumulator
  remainder as alpha. Direction, heading and radius render
  between prev and current. Camera desired comes from that
  interpolated traveller and the camera eases toward it at
  16/s on the same clock, instead of copying it rigidly.
  Teleports snap. Sailing stays glued to the boat group.
- Terrain height is smoothed for the visual ground radius
  and the camera target (9/s, clamped to 0.16 of true), and
  body up leans 45 percent toward the terrain normal,
  smoothed. Hills tilt him without gluing him sideways.
- Animation reads post-collision ground speed. Walk phase
  advances by ground actually covered, 5.6 rad per unit at
  full swing, faster per unit at smaller swing so the
  planted foot still matches. Swing amplitude scales with
  actual speed. Bob peaks at mid-stance. Last tick's wall
  normals strip the into-wall part of the wish, so he slides
  instead of buzzing against houses.

Wide raised camera and canopy-only fade are unchanged.
Raise, the title, Plant and Rain stay gone. No new UI.

## Measured, before and after

Same harness route and physics step both times, Node, seed
481516. Feel still wants hands on the live page; these are
the numbers the feel is built from.

- Start to 90 percent of top speed: 0.52s, now 0.22s.
  Distance in the first 0.5s: 0.67, now 0.91 units.
- Stop to under 0.1 u/s: 0.48s and 0.33 units, now 0.20s
  and 0.13 units.
- 90 degree turn, velocity within 5 degrees of wish:
  0.57s, now 0.23s. Heading within 5 degrees: 0.58s,
  now 0.38s.
- 180 degree turn: heading never arrived (nlerp stall,
  still backwards after 3s). Now 0.49s. There is still a
  brief backpedal while the body turns; that is the turn
  cap doing its job, not a stall.
- 45 degree direction change: 0.48s, now 0.20s.
- 144Hz render steps: CV 0.45 with zero steps, now CV
  about 0.004 on the measure route, no zero steps. Camera
  steps the same story, CV 0.45 to about 0.004.
- Same 6s route end at 30, 60, 120 and 144fps: spread
  0.018 units, now under 0.002.
- Held stick sweep up to right to down over 2s: worst
  heading-to-velocity angle 3.1 degrees before, 6.5 now.
  Slightly wider because facing follows travel with a cap
  instead of snapping to the wish. End speed 2.2 both.
- Head-on at a house wall: actual ground speed about
  0.18 u/s both times. Pose amount now reads 0.11, in line
  with actual speed, and phase advances from covered
  ground only.
- Slope route at full speed: mean 2.2 u/s, no variance
  either time. Top speed does not change on slopes.

## Sources

Read for the shape of the fix, code written here.

One distinction worth keeping: Bruno Simon's character is
a car. His folio is a reference for camera and world feel
only, not for how the traveller moves. No car physics, no
steering model, no drift. The movement itself is based on
walking character controllers, spherical planet walking,
animation and stride, and camera-relative input, below.

- Bruno Simon folio 2019, camera and world feel only:
  https://github.com/brunosimon/folio-2019
- Three.js third-person controller, camera-relative WASD
  and exponential velocity blend:
  https://www.getcarve.app/guides/three-js-third-person-controller
- Spherical planet controller, camera forward projected
  onto the tangent plane, interpolated facing:
  https://burnwoodinteractive.com/devlog/threejs-spherical-planet-character-controller
- Fixed timestep and render interpolation alpha:
  https://gafferongames.com/post/fix_your_timestep/
- Foot sliding is a speed mismatch; phase by distance:
  https://playermotion.games/playbook/fix-foot-sliding-in-game-animation
  https://shengyugames.com/devlog/three-js-walk-cycle-footprints

## Known limits

- Sailing is not interpolated; the traveller stays glued to
  the boat group. Boat feel is unchanged by this pass.
- The 180 turn backpedals briefly while the body comes
  round. Judged on the live page, not in Node.
- Visual ground smoothing can float or sink the feet up to
  0.16 units on sharp crests. Watch boot contact on slopes.
