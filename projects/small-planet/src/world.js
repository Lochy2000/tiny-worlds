// world.js: builds one whole planet from a seed, in order:
// terrain, ocean, scatter, settlement, stones, clouds, spawn.
// Orchestration only; the pieces live in their own modules.
import * as THREE from 'three';
import { STONE_COUNT } from './config.js';
import { S } from './state.js';
import { makeNoise, mulberry32 } from './noise.js';
import { buildTerrain, buildOceanAndFoam, buildClouds } from './planet.js';
import { scatterNature, seatPlaced, clearScatterAround } from './scatter.js';
import { buildSettlement } from './settlement.js';
import { char, resetCharacter } from './character.js';
import { buildDock } from './boat.js';
import { setSeedLabel, setStonesLabel } from './ui.js';

export function buildPlanet(newSeed) {
  S.seed = newSeed;
  S.noise = makeNoise(S.seed);
  S.rand = mulberry32(S.seed ^ 0x9E3779B9);
  S.bumps = [];
  S.instanced = []; S.placed = []; S.stones = []; S.houses = []; S.clouds = [];
  S.treeItems = [];
  S.colliders = []; S.fenceSegs = []; S.fenceGroups = []; S.lamps = []; S.cameraOccluders = []; S.bottle = null; S.dockDir = null;
  S.popAnims = []; S.stonesFound = 0; S.activeBump = null;
  S.raiseHeld = false; S.plantTimer = 0;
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
  clearScatterAround(S.houses.map(h => h.dir), 0.36);
  buildClouds();
  seatPlaced();
  resetCharacter(buildDock, seatPlaced);
  // Phone spawn must open clear of grown canopies, every seed.
  clearScatterAround([char.dir], 0.42);
}
