// character-spec.js: the traveller, in numbers.
// One character across every piece (28 Dec 2026). Canonical
// version is the Small Planet stage 2 redesign. Pure data, no
// three.js, so the 2D pieces can import the palette too.
// The 3D model built from these values is in traveller3d.js.
// Identity at small size: brick brimmed hat with ochre band,
// brick scarf clear of the pack, cream bedroll. Those three
// never change colour or shape.

export const COLOURS = {
  brick: '#A63A2A',        // hat, scarf, pack flap and pocket
  ochre: '#C98A1B',        // hat band, backpack, buttons, buckles
  coat: '#3E6B7E',
  coatDark: '#33586A',     // placket, pockets
  skin: '#E8C39A',
  nose: '#D9A878',
  cheek: '#D98A6B',
  hairBoots: '#4A3421',
  ink: '#1A1714',          // eyes, smile, boot soles
  trousers: '#4A4238',
  brown: '#6B4A2E',        // belt, straps, ties, canteen cap
  cream: '#EFE6D4',        // bedroll, cuffs, buckle faces
  bedrollShade: '#D8C9A8', // bedroll end rings
  canteen: '#2E6E7E'       // the only ocean teal allowed
};

// Proportions in Small Planet units. Ratios matter more than
// units; scale the whole figure per piece, never one part.
export const PROPORTIONS = {
  height: 1.47,            // ground to hat top
  headRadius: 0.22,        // head is about 30 percent of height
  headCentreY: 1.03,
  torsoY: 0.45,
  hipX: 0.11, hipY: 0.46, kneeDrop: 0.21,
  shoulderX: 0.245, shoulderY: 0.35, elbowDrop: 0.22,
  hatBrimRadius: 0.31, hatTiltZ: 0.09, hatTiltX: -0.06,
  packY: 0.18, packZ: -0.26,
  scarfTailX: 0.16        // offset so the tail clears the pack
};
