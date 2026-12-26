// secrets.js: the fourteen secrets. Pure definitions and a
// tracker; main.js watches the world and awards them. Hints
// point without spoiling the exact spot.

export const SECRET_DEFS = [
  { id: 'bell', name: 'Ring the church bell', hint: 'The rope hangs by the church door.' },
  { id: 'gulls', name: 'Feed the harbour gulls', hint: 'Stop on the quay and wait a moment.' },
  { id: 'bottle', name: 'Read the message bottle', hint: 'Something glints on the beach by the harbour.' },
  { id: 'keeper', name: 'Deliver to the lighthouse keeper', hint: 'Every fourth parcel is special.' },
  { id: 'golden', name: 'Find the golden parcel', hint: 'High ground, north-east of the village.' },
  { id: 'cones', name: 'Knock down every cone', hint: 'Cones line the ring road. All of them, one round.' },
  { id: 'bigair', name: 'Catch big air', hint: 'Ramps plus speed. Stay up there.' },
  { id: 'drift', name: 'Hold a long drift', hint: 'Space is the handbrake. Corners are your friend.' },
  { id: 'splash', name: 'Splash through the shallows', hint: 'The harbour water is shallow at the edges.' },
  { id: 'night', name: 'Deliver after dark', hint: 'Windows lit, lamps on, parcel delivered.' },
  { id: 'streak5', name: 'Five in a row', hint: 'Chain deliveries without the clock beating you.' },
  { id: 'streak10', name: 'Ten in a row', hint: 'The whole round, clean.' },
  { id: 'ten', name: 'Ten deliveries', hint: 'A proper shift on the trike.' },
  { id: 'postcard', name: 'Save a postcard', hint: 'The Postcard button keeps the view.' }
];

export function newSecrets() {
  return { found: new Set(), total: SECRET_DEFS.length };
}

// Award once. Returns the definition the first time, null after.
export function award(secrets, id) {
  if (secrets.found.has(id)) return null;
  const def = SECRET_DEFS.find(d => d.id === id);
  if (!def) return null;
  secrets.found.add(id);
  return def;
}

export function secretCount(secrets) {
  return secrets.found.size;
}

// Condition helpers, kept pure so the harness can feed them
// numbers instead of a whole island.
export const check = {
  cones: (down, total) => total > 0 && down >= total,
  bigAir: airTime => airTime >= 0.85,
  drift: (angle, speed) => Math.abs(angle) > 0.42 && speed > 9,
  splash: (kind, speed) => kind === 'water' && speed > 6,
  night: dayFactor => dayFactor < 0.25,
  streak5: streak => streak >= 5,
  streak10: streak => streak >= 10,
  ten: delivered => delivered >= 10
};
