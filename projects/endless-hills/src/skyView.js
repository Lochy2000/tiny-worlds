// skyView.js: drawing the sky from sky.js numbers.
// Sun and moon discs, stars, clouds with soft ground shadows,
// birds, fireflies, rain and snow. Everything follows the
// character so the sky is endless too, and every opacity or
// colour is eased from the day factor. Nothing snaps.
import * as THREE from 'three';

const rand = (a, b) => a + Math.random() * (b - a);

export function createSkyView(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // Gradient sky dome: zenith to horizon, colours from sky.js.
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      zenith: { value: new THREE.Color('#6FA8C4') },
      horizon: { value: new THREE.Color('#E9DCBB') }
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = position;' +
      ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 zenith; uniform vec3 horizon; varying vec3 vP;' +
      ' void main(){ float h = clamp(normalize(vP).y, 0.0, 1.0);' +
      ' float m = pow(1.0 - h, 1.6);' +
      ' gl_FragColor = vec4(mix(zenith, horizon, m), 1.0); }'
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(260, 24, 16), domeMat);
  dome.frustumCulled = false;
  group.add(dome);

  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(6, 24),
    new THREE.MeshBasicMaterial({ color: '#FFF3D6', fog: false, transparent: true }));
  const sunHalo = new THREE.Mesh(new THREE.CircleGeometry(11, 24),
    new THREE.MeshBasicMaterial({ color: '#FFE9BE', fog: false, transparent: true, opacity: 0.35 }));
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(4.2, 24),
    new THREE.MeshBasicMaterial({ color: '#F3EFE6', fog: false, transparent: true }));
  const moonShade = new THREE.Mesh(new THREE.CircleGeometry(3.8, 24),
    new THREE.MeshBasicMaterial({ color: '#22304A', fog: false, transparent: true }));
  group.add(sunHalo, sunDisc, moonDisc, moonShade);

  // Stars on a shell that travels with the character.
  const starCount = 700;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const y = Math.random() * 0.95 + 0.05;
    const r = Math.sqrt(1 - y * y) * 220;
    starPos.set([Math.cos(a) * r, y * 220, Math.sin(a) * r], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: '#F3EFE6', size: 1.6, sizeAttenuation: false,
    transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  // Clouds: flat-shaded blobs. Each drags a soft dark ellipse
  // along the ground as its shadow, faded at night.
  const cloudMat = new THREE.MeshStandardMaterial({
    color: '#F7F3EA', roughness: 1, flatShading: true, transparent: true, opacity: 0.94 });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#1E2A1E', transparent: true, opacity: 0.16, depthWrite: false });
  const clouds = [];
  for (let i = 0; i < 24; i++) {
    const c = new THREE.Group();
    const puffs = 3 + Math.floor(Math.random() * 3);
    for (let p = 0; p < puffs; p++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(1.6, 3.2), 1), cloudMat);
      s.position.set(p * rand(1.6, 2.4) - puffs, rand(-0.4, 0.5), rand(-1, 1));
      s.scale.y = 0.55;
      c.add(s);
    }
    c.position.set(rand(-130, 130), rand(26, 40), rand(-130, 130));
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(rand(4, 7), 18), shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    group.add(c, shadow);
    clouds.push({ c, shadow, speed: rand(0.7, 1.5) });
  }

  // Birds: two triangles and a flap. One loose flock that circles
  // and drifts, gone at night and in rain.
  const birdMat = new THREE.MeshBasicMaterial({ color: '#1A1714', side: THREE.DoubleSide, transparent: true });
  const birds = [];
  const flock = new THREE.Group();
  group.add(flock);
  for (let i = 0; i < 9; i++) {
    const b = new THREE.Group();
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute(
      [0, 0, 0.16, 0.55, 0, -0.1, 0, 0, -0.16], 3));
    wingGeo.computeVertexNormals();
    const wl = new THREE.Mesh(wingGeo, birdMat);
    const wr = new THREE.Mesh(wingGeo, birdMat);
    wr.scale.x = -1;
    b.add(wl, wr);
    b.position.set(rand(-7, 7), rand(-1.5, 1.5), rand(-7, 7));
    flock.add(b);
    birds.push({ b, wl, wr, phase: Math.random() * 6 });
  }

  // Fireflies near the ground at night.
  const flyCount = 90;
  const flyPos = new Float32Array(flyCount * 3);
  const flySeed = new Float32Array(flyCount * 2);
  for (let i = 0; i < flyCount; i++) {
    flyPos.set([rand(-22, 22), rand(0.4, 2.2), rand(-22, 22)], i * 3);
    flySeed.set([Math.random() * 6.28, rand(0.4, 1.1)], i * 2);
  }
  const flyGeo = new THREE.BufferGeometry();
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
  const flyMat = new THREE.PointsMaterial({
    color: '#FFE9A3', size: 0.14, transparent: true, opacity: 0, depthWrite: false });
  const flies = new THREE.Points(flyGeo, flyMat);
  group.add(flies);

  // Precipitation: one points cloud, rain streaks or snowflakes
  // depending on altitude. Recycled in a box around the character.
  const dropCount = 1400;
  const dropPos = new Float32Array(dropCount * 3);
  for (let i = 0; i < dropCount; i++)
    dropPos.set([rand(-26, 26), rand(0, 26), rand(-26, 26)], i * 3);
  const dropGeo = new THREE.BufferGeometry();
  dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3));
  const dropMat = new THREE.PointsMaterial({
    color: '#BFD4DE', size: 0.09, transparent: true, opacity: 0, depthWrite: false });
  const drops = new THREE.Points(dropGeo, dropMat);
  drops.frustumCulled = false;
  group.add(drops);

  const centre = new THREE.Vector3();
  const tmp = new THREE.Vector3();

  // sky: result of skyAt(). sunDir: unit [x,y,z]. weather state.
  // player: {x, y, z}. snowing: precip falls as snow up high.
  function update(sky, sunDir, weather, player, snowing, dt, t, heightAt) {
    centre.set(player.x, player.y, player.z);
    group.position.set(player.x, 0, player.z);
    dome.position.y = player.y;
    domeMat.uniforms.zenith.value.setRGB(...sky.zenith);
    domeMat.uniforms.horizon.value.setRGB(...sky.horizon);
    stars.position.y = player.y;

    tmp.set(sunDir[0], sunDir[1], sunDir[2]);
    sunDisc.position.copy(tmp).multiplyScalar(230).add(new THREE.Vector3(0, player.y, 0));
    sunHalo.position.copy(sunDisc.position);
    sunDisc.lookAt(centre); sunHalo.lookAt(centre);
    const sunUp = THREE.MathUtils.clamp((sunDir[1] + 0.08) / 0.16, 0, 1);
    sunDisc.material.opacity = sunUp * (1 - weather.cloud * 0.8);
    sunHalo.material.opacity = 0.35 * sunUp * (1 - weather.cloud * 0.8);
    moonDisc.position.copy(tmp).multiplyScalar(-230).add(new THREE.Vector3(0, player.y, 0));
    moonShade.position.copy(moonDisc.position).add(new THREE.Vector3(1.6, 0.7, 0));
    moonDisc.lookAt(centre); moonShade.lookAt(centre);
    const moonUp = THREE.MathUtils.clamp((-sunDir[1] + 0.05) / 0.2, 0, 1);
    moonDisc.material.opacity = moonUp * (1 - weather.cloud * 0.7);
    moonShade.material.opacity = moonDisc.material.opacity;
    moonShade.material.color.setRGB(...sky.sky);

    starMat.opacity = sky.starOpacity;
    cloudMat.opacity = 0.55 + weather.cloud * 0.45;
    cloudMat.color.setRGB(
      0.97 - (1 - sky.day) * 0.55 - weather.cloud * 0.18,
      0.95 - (1 - sky.day) * 0.52 - weather.cloud * 0.16,
      0.92 - (1 - sky.day) * 0.42 - weather.cloud * 0.1);
    shadowMat.opacity = 0.16 * sky.day * (1 - weather.cloud * 0.6);

    for (const cl of clouds) {
      cl.c.position.x += cl.speed * dt * (1 + weather.intensity * 1.5);
      // Wrap in a 260m box around the character (group-local).
      if (cl.c.position.x > 140) cl.c.position.x -= 280;
      if (cl.c.position.x < -140) cl.c.position.x += 280;
      if (cl.c.position.z > 140) cl.c.position.z -= 280;
      if (cl.c.position.z < -140) cl.c.position.z += 280;
      const wx = player.x + cl.c.position.x, wz = player.z + cl.c.position.z;
      cl.shadow.position.set(cl.c.position.x - sunDir[0] * 14,
        heightAt(wx, wz) + 0.06, cl.c.position.z - sunDir[2] * 14);
      const near = Math.hypot(cl.c.position.x, cl.c.position.z);
      cl.shadow.visible = near < 95 && shadowMat.opacity > 0.01;
    }

    // Flock circles slowly, offset from the character.
    const fa = t * 0.045;
    flock.position.set(Math.cos(fa) * 34, player.y + 17 + Math.sin(t * 0.3) * 1.6, Math.sin(fa) * 34);
    flock.rotation.y = -fa;
    birdMat.opacity = sky.day * (1 - weather.intensity) * 0.9;
    flock.visible = birdMat.opacity > 0.03;
    for (const bd of birds) {
      const flap = Math.sin(t * 9 + bd.phase) * 0.75;
      bd.wl.rotation.z = flap; bd.wr.rotation.z = -flap;
      bd.b.position.y += Math.sin(t * 2 + bd.phase) * dt * 0.4;
    }

    flyMat.opacity = sky.firefly * (1 - weather.intensity * 0.7) * 0.95;
    flies.visible = flyMat.opacity > 0.02;
    if (flies.visible) {
      const p = flyGeo.attributes.position.array;
      for (let i = 0; i < flyCount; i++) {
        p[i * 3] += Math.sin(t * flySeed[i * 2 + 1] + flySeed[i * 2]) * dt * 0.7;
        p[i * 3 + 1] += Math.cos(t * 1.3 + flySeed[i * 2]) * dt * 0.25;
        if (p[i * 3] > 24) p[i * 3] = -24; if (p[i * 3] < -24) p[i * 3] = 24;
        p[i * 3 + 1] = THREE.MathUtils.clamp(p[i * 3 + 1], 0.3, 2.6);
      }
      flyGeo.attributes.position.needsUpdate = true;
      flies.position.y = player.y;
    }

    // Rain or snow.
    const falling = weather.intensity;
    dropMat.opacity = falling * (snowing ? 0.95 : 0.55);
    dropMat.size = snowing ? 0.16 : 0.09;
    dropMat.color.set(snowing ? '#F3EFE6' : '#BFD4DE');
    drops.visible = falling > 0.02;
    if (drops.visible) {
      const p = dropGeo.attributes.position.array;
      const speed = snowing ? 2.2 : 17;
      const shown = Math.floor(dropCount * Math.min(1, falling + 0.15));
      dropGeo.setDrawRange(0, shown);
      for (let i = 0; i < shown; i++) {
        p[i * 3 + 1] -= speed * dt * (0.8 + (i % 7) * 0.06);
        if (snowing) p[i * 3] += Math.sin(t * 2 + i) * dt * 0.8;
        if (p[i * 3 + 1] < 0) {
          p[i * 3] = rand(-26, 26); p[i * 3 + 1] = rand(20, 27); p[i * 3 + 2] = rand(-26, 26);
        }
      }
      dropGeo.attributes.position.needsUpdate = true;
      drops.position.y = player.y - 1;
    }
  }

  return { update };
}
