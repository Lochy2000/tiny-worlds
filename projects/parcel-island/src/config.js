// config.js: island layout and palette. Pure data, no three.js,
// no DOM, so the harness can import the same places the game
// builds from. Angles are degrees round the ring road. A place
// at radius 45 sits outside the ring, radius 23 inside it, and
// every building faces the road.

export const RING_R = 34;        // ring road centre radius
export const ROAD_W = 7;         // ring road width
export const WATER_Y = 0;        // sea level
export const SPAWN = { x: 6, z: -RING_R, heading: Math.PI / 2 };

export const COL = {
  paper: '#F3EFE6', ink: '#1A1714', brick: '#A63A2A',
  ochre: '#C98A1B', teal: '#2E6E7E', grass: '#4A6B3F',
  grassB: '#71915A', sand: '#D9C3A3', cream: '#EFE6D4',
  coat: '#3E6B7E', wood: '#6B4A2E', roof: '#8A4A38'
};

function ringPlace(name, angleDeg, radius, kind, colour) {
  const a = angleDeg * Math.PI / 180;
  return {
    name, kind, colour,
    x: Math.cos(a) * radius, z: Math.sin(a) * radius,
    // Face the ring road: outward places look in, inward look out.
    face: radius > RING_R ? a + Math.PI : a,
    doorX: Math.cos(a) * (radius > RING_R ? radius - 4.6 : radius + 4.6),
    doorZ: Math.sin(a) * (radius > RING_R ? radius - 4.6 : radius + 4.6)
  };
}

export const DEPOT = ringPlace('The Depot', -90, 46, 'depot', COL.brick);
export const POST_OFFICE = ringPlace('Post Office', -38, 45, 'post', '#7A4A2E');
export const CHURCH = ringPlace('St Cuthbert Church', 28, 22, 'church', '#8A8074');

export const HOUSES = [
  ringPlace('Rose Cottage', -154, 45, 'house', '#C96F4A'),
  ringPlace('Harbour House', 62, 45, 'house', '#E3D5B8'),
  ringPlace('Ferry Cottage', 118, 45, 'house', '#9DB38A'),
  ringPlace('Mill House', 168, 45, 'house', '#D9B380'),
  ringPlace('Quay Cottage', 84, 23, 'house', '#B8C9C2'),
  ringPlace('Orchard House', -168, 23, 'house', '#E8C39A'),
  ringPlace('Beacon Cottage', -116, 23, 'house', '#C9A0A0'),
  ringPlace('Net Loft', 8, 45, 'house', '#A8B8C9'),
  ringPlace('Gull Cottage', 142, 23, 'house', '#EFE0C0'),
  ringPlace('Hilltop House', -62, 23, 'house', '#B5C49A')
];

// Fixed landmarks off the ring.
export const LIGHTHOUSE = { name: 'Lighthouse', x: -42, z: -42 };
export const KEEPER = { name: 'the lighthouse keeper', x: -38.5, z: -38.5 };
export const HARBOUR = { name: 'Harbour', x: 0, z: 50 };
export const BOTTLE = { x: 9, z: 54 };
export const GOLDEN = { x: 38, z: -38 };
export const BELL_ROPE = { x: CHURCH.doorX, z: CHURCH.doorZ };

// Road spurs off the ring: harbour lane south, lighthouse lane
// north-west. Each is a straight segment the terrain flattens.
export const SPURS = [
  { x1: 0, z1: RING_R, x2: 0, z2: 54 },
  { x1: -24, z1: -24, x2: -39, z2: -39 }
];

// Ramps sit on the ring and the golden hill. heading is the
// direction of travel that launches off the lip.
export const RAMPS = [
  { x: RING_R, z: 0, heading: Math.PI },
  { x: -RING_R, z: 6, heading: 0 },
  { x: 30, z: -30, heading: Math.PI / 4 }
];

export const VIEWS = [
  { name: 'Depot', x: 10, z: -RING_R, heading: Math.PI / 2 },
  { name: 'Harbour', x: 0, z: 40, heading: Math.PI },
  { name: 'Church', x: 26, z: 20, heading: -Math.PI / 2 },
  { name: 'Lighthouse', x: -30, z: -30, heading: -Math.PI / 4 }
];
