// world.js: builds one whole planet from a seed, in order:
// terrain, ocean, scatter, settlement, clear houses,
// landmarks, clouds, seat placed nature, spawn.
// Orchestration only; the pieces live in their own modules.
import * as THREE from 'three';
import { STONE_COUNT, angleForUnits } from './config.js';
import { S } from './state.js';
import { makeNoise, mulberry32 } from './noise.js';
import { buildTerrain, buildOceanAndFoam, buildClouds } from './planet.js';
import { scatterNature, seatPlaced, clearScatterAround,
  clearScatterForHouses } from './scatter.js';
import { buildSettlement } from './settlement.js';
import { char, resetCharacter } from './character.js';
import { buildDock } from './boat.js';
import { setSeedLabel, setStonesLabel, setFoundLabel } from './ui.js';
import { buildLandmarks, LANDMARK_COUNT } from './explore.js';

export function buildPlanet(newSeed) {
  S.seed = newSeed;
  S.noise = makeNoise(S.seed);
  S.rand = mulberry32(S.seed ^ 0x9E3779B9);
  S.instanced = []; S.placed = []; S.stones = []; S.houses = []; S.clouds = [];
  S.landmarks = []; S.landmarkAnims = [];
  S.landmarkReport = null;
  S.discoveries = []; S.foundCount = 0;
  S.treeItems = [];
  S.colliders = []; S.fenceSegs = []; S.fenceGroups = []; S.lamps = []; S.cameraOccluders = []; S.bottle = null; S.dockDir = null;
  S.popAnims = []; S.stonesFound = 0; 
  S.plantTimer = 0;
  S.suppressBoard = false; S.sailing = false;
  setSeedLabel(S.seed);
  setStonesLabel(0, STONE_COUNT);

  if (S.world) {
    S.scene.remove(S.world);
    S.world.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material])
        .forEach(m => m.dispose());
    });
  }
  S.world = new THREE.Group();
  S.scene.add(S.world);

  S.world.add(buildTerrain());
  buildOceanAndFoam();
  scatterNature();
  buildSettlement();
  // Footprint plus door approach, every nature item, placed
  // groups included. See scatter.js for the old bug.
  clearScatterForHouses(S.houses);
  // Bigger world, 1 Jan 2027: eight named places spread
  // round the planet, standing stones a short walk from
  // the village. Discoveries load from the per-seed save.
  const villageDir = S.houses.length
    ? S.houses.reduce((sum, h) => sum.add(h.dir),
        new THREE.Vector3()).normalize()
    : null;
  buildLandmarks(S.seed, villageDir);
  setFoundLabel(S.foundCount, LANDMARK_COUNT);
  buildClouds();
  seatPlaced();
  resetCharacter(buildDock, seatPlaced);
  // Phone spawn must open clear of grown canopies, every seed.
  clearScatterAround([char.dir], angleForUnits(4.2));
}
