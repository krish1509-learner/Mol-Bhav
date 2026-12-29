import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { playAutoHorn } from "../lib/foley.js";

function canUseWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

// ─── Adaptive Quality Tier Detection ─────────────────────────────────────────
function detectTier() {
  const w = window.innerWidth;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (w < 640 || cores <= 4 || mem <= 4) return w < 640 ? "low" : "medium";
  if (w < 1100) return "medium";
  return "high";
}

const TIER_CONFIG = {
  high: { dpr: 1.75, texSize: 512, particles: 130, segW: 52, segH: 38, autoSeg: 24, droplets: 14, aa: true },
  medium: { dpr: 1.35, texSize: 384, particles: 80, segW: 38, segH: 28, autoSeg: 18, droplets: 10, aa: true },
  low: { dpr: 1.0, texSize: 256, particles: 40, segW: 28, segH: 20, autoSeg: 14, droplets: 7, aa: false },
};

// ─── Global Module-Level Texture Cache (Zero Regen on Switch/Remount) ────────
const texCache = new Map();

function makeCanvas(w, h = w) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, ctx: c.getContext("2d") };
}

function getTomatoTextures(size) {
  const key = `tomato-${size}`;
  if (texCache.has(key)) return texCache.get(key);

  const { c: diffC, ctx: dCtx } = makeCanvas(size);
  const { c: roughC, ctx: rCtx } = makeCanvas(size);

  // Velvety deep heirloom crimson fading softly toward warm russet near the calyx
  const grad = dCtx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, "#66120C");
  grad.addColorStop(0.18, "#9E2115");
  grad.addColorStop(0.4, "#C42A1B");
  grad.addColorStop(0.76, "#A81B12");
  grad.addColorStop(1, "#4A0C08");
  dCtx.fillStyle = grad;
  dCtx.fillRect(0, 0, size, size);

  // Subtle warm upper shoulder lobes (no blown-out orange highlight!)
  for (let i = 0; i < 7; i += 1) {
    const x = (i / 7) * size + size / 14;
    const rg = dCtx.createRadialGradient(x, size * 0.25, 4, x, size * 0.36, size * 0.14);
    rg.addColorStop(0, "rgba(218, 118, 46, 0.16)");
    rg.addColorStop(1, "rgba(180, 28, 18, 0)");
    dCtx.fillStyle = rg;
    dCtx.fillRect(0, 0, size, size);
  }

  // Fast sparse organic lenticel speckles
  dCtx.fillStyle = "rgba(255, 224, 178, 0.08)";
  for (let i = 0; i < 240; i += 1) {
    dCtx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }

  // Waxy variable roughness gradient
  const rg = rCtx.createLinearGradient(0, 0, 0, size);
  rg.addColorStop(0, "#505050");
  rg.addColorStop(0.38, "#2C2C2C");
  rg.addColorStop(0.85, "#424242");
  rg.addColorStop(1, "#585858");
  rCtx.fillStyle = rg;
  rCtx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(diffC);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.CanvasTexture(roughC);
  const res = { map, roughnessMap };
  texCache.set(key, res);
  return res;
}

function getBrassCoinTextures(size) {
  const key = `coin-${size}`;
  if (texCache.has(key)) return texCache.get(key);

  const { c, ctx } = makeCanvas(size);
  const g = ctx.createRadialGradient(size * 0.36, size * 0.32, size * 0.04, size * 0.5, size * 0.5, size * 0.5);
  g.addColorStop(0, "#FFF0C2");
  g.addColorStop(0.55, "#E0A83C");
  g.addColorStop(1, "#7B5114");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "#FFE6A8";
  ctx.lineWidth = Math.max(4, size * 0.03);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.42, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#4A2E07";
  ctx.font = `800 ${Math.round(size * 0.44)}px 'Plus Jakarta Sans', sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("₹", size / 2, size / 2 + size * 0.02);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, map);
  return map;
}

function getCanopyBump() {
  if (texCache.has("canopy-bump")) return texCache.get("canopy-bump");
  const s = 128;
  const { c, ctx } = makeCanvas(s);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = "rgba(255,255,255,0.2)";
  for (let y = 0; y < s; y += 6) ctx.fillRect(0, y, s, 2);
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  for (let x = 0; x < s; x += 6) ctx.fillRect(x, 0, 2, s);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  texCache.set("canopy-bump", tex);
  return tex;
}

function getTireBump() {
  if (texCache.has("tire-bump")) return texCache.get("tire-bump");
  const s = 128;
  const { c, ctx } = makeCanvas(s);
  ctx.fillStyle = "#3E3E3E";
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = "#DEDEDE";
  ctx.lineWidth = 6;
  for (let y = -s; y < s * 2; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(s / 2, y + 16);
    ctx.lineTo(s, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 1);
  texCache.set("tire-bump", tex);
  return tex;
}

function getPlateTexture() {
  if (texCache.has("mh12-plate")) return texCache.get("mh12-plate");
  const { c, ctx } = makeCanvas(384, 128);
  ctx.fillStyle = "#F5C518";
  ctx.fillRect(0, 0, 384, 128);
  ctx.strokeStyle = "#141106";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 374, 118);
  ctx.fillStyle = "#2E2A22";
  [
    [22, 22],
    [362, 22],
    [22, 106],
    [362, 106],
  ].forEach(([rx, ry]) => {
    ctx.beginPath();
    ctx.arc(rx, ry, 5, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = "#110E05";
  ctx.font = "800 50px 'Plus Jakarta Sans', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("MH 12 · PUNE", 192, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set("mh12-plate", tex);
  return tex;
}

function getLeafTexture() {
  if (texCache.has("coriander-leaf")) return texCache.get("coriander-leaf");
  const s = 128;
  const { c, ctx } = makeCanvas(s);
  ctx.clearRect(0, 0, s, s);
  ctx.fillStyle = "#3F8748";
  ctx.beginPath();
  ctx.moveTo(s * 0.5, s * 0.94);
  ctx.bezierCurveTo(s * 0.1, s * 0.72, s * 0.1, s * 0.24, s * 0.5, s * 0.06);
  ctx.bezierCurveTo(s * 0.9, s * 0.24, s * 0.9, s * 0.72, s * 0.5, s * 0.94);
  ctx.fill();
  ctx.strokeStyle = "#76BA7C";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(s * 0.5, s * 0.9);
  ctx.lineTo(s * 0.5, s * 0.16);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set("coriander-leaf", tex);
  return tex;
}

// ─── One Shared Lightweight Studio HDRI Environment ──────────────────────────
function createStudioEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x110a08);

  const panels = [
    { pos: [0, 6.0, 1.0], size: [14, 4], color: [3.2, 2.5, 1.8], rot: [Math.PI / 2, 0, 0] },
    { pos: [6.5, 2.5, 3.5], size: [6.5, 6.5], color: [2.8, 2.0, 1.1], look: true },
    { pos: [-6.8, 2.4, 2.0], size: [8.5, 6.0], color: [0.7, 0.85, 1.15], look: true },
    { pos: [0, 1.8, -7.0], size: [10, 2.5], color: [2.0, 1.4, 0.8], look: true },
  ];

  panels.forEach((p) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(p.size[0], p.size[1]),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(...p.color), side: THREE.DoubleSide }),
    );
    m.position.set(...p.pos);
    if (p.rot) m.rotation.set(...p.rot);
    if (p.look) m.lookAt(0, 0, 0);
    envScene.add(m);
  });

  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  envScene.traverse((o) => {
    o.geometry?.dispose?.();
    o.material?.dispose?.();
  });
  return envRT;
}

// ─── Bigger Oblate Heirloom Tomato Geometry Helper ───────────────────────────
const TOMATO_R = 1.24;

function evalTomato(nx, ny, nz) {
  const theta = Math.atan2(nz, nx);
  const rH = Math.sqrt(nx * nx + nz * nz);
  const lobe = 1 + 0.058 * Math.cos(theta * 7) * Math.pow(rH, 0.88) + 0.018 * Math.sin(theta * 3 + 0.4);
  let y = ny * 0.78;
  if (ny > 0.62) y -= Math.exp(-rH * rH * 14.0) * 0.13;
  if (ny < -0.64) y += (-0.64 - ny) * 0.44;
  return new THREE.Vector3(nx * TOMATO_R * lobe, y * TOMATO_R, nz * TOMATO_R * lobe);
}

// ─── Build Scene A: Heirloom Tomato Hero ─────────────────────────────────────
function buildTomatoGroup(cfg) {
  const group = new THREE.Group();
  const rotateGroup = new THREE.Group();
  group.add(rotateGroup);

  const tomTex = getTomatoTextures(cfg.texSize);
  const geo = new THREE.SphereGeometry(1, cfg.segW, cfg.segH);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const p = evalTomato(pos.getX(i), pos.getY(i), pos.getZ(i));
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const offsetY = -geo.boundingBox.min.y;

  const mat = new THREE.MeshPhysicalMaterial({
    map: tomTex.map,
    roughnessMap: tomTex.roughnessMap,
    roughness: 0.28,
    metalness: 0.02,
    clearcoat: 0.82,
    clearcoatRoughness: 0.18,
    envMapIntensity: 0.92,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = offsetY;
  rotateGroup.add(mesh);

  // Fast single-pass subsurface ruby Fresnel rim shell
  const sss = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          float rim = pow(1.0 - max(0.0, dot(vN, vV)), 3.2);
          gl_FragColor = vec4(mix(vec3(0.92, 0.2, 0.12), vec3(1.0, 0.65, 0.26), rim), rim * 0.42);
        }
      `,
    }),
  );
  sss.position.y = offsetY;
  sss.scale.setScalar(1.018);
  rotateGroup.add(sss);

  // Flush 6-pointed calyx sepals hugging the displaced tomato skin
  const calyxMat = new THREE.MeshStandardMaterial({ color: 0x3b7642, roughness: 0.56 });
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.12;
    const pts = [0.05, 0.22, 0.42, 0.62].map((r) => {
      const p = evalTomato(Math.cos(a) * r, Math.sqrt(Math.max(0.02, 1 - r * r)), Math.sin(a) * r);
      p.y += offsetY + 0.024;
      return p;
    });
    rotateGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.04, 6, false), calyxMat));
  }

  // Short tapered woody stem tilted naturally
  const sb = evalTomato(0, 1, 0);
  sb.y += offsetY;
  rotateGroup.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, sb.y - 0.02, 0),
          new THREE.Vector3(0.04, sb.y + 0.2, 0.02),
          new THREE.Vector3(0.11, sb.y + 0.38, -0.02),
        ]),
        8,
        0.06,
        7,
        false,
      ),
      new THREE.MeshStandardMaterial({ color: 0x4b6132, roughness: 0.72 }),
    ),
  );

  // Sparse, realistic translucent clearcoat dewdrop glints (no milky white specks!)
  const dropGeo = new THREE.SphereGeometry(0.018, 7, 6);
  const dropMat = new THREE.MeshPhysicalMaterial({
    color: 0xffe4d6,
    roughness: 0.03,
    metalness: 0.0,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    envMapIntensity: 1.65,
  });
  const drops = new THREE.InstancedMesh(dropGeo, dropMat, cfg.droplets);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < cfg.droplets; i += 1) {
    const phi = Math.acos(0.24 + Math.random() * 0.56);
    const theta = Math.random() * Math.PI * 2;
    const p = evalTomato(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta));
    p.y += offsetY + 0.004;
    dummy.position.copy(p);
    const s = 0.65 + Math.random() * 0.7;
    dummy.scale.set(s, s * 0.62, s);
    dummy.updateMatrix();
    drops.setMatrixAt(i, dummy.matrix);
  }
  rotateGroup.add(drops);

  // Horizontal glossy green mirchi resting cleanly flat on the damp stone (y = 0)
  const mirchi = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.92, 0.048, 0.92),
        new THREE.Vector3(1.18, 0.045, 0.72),
        new THREE.Vector3(1.38, 0.038, 0.44),
        new THREE.Vector3(1.48, 0.028, 0.16),
      ]),
      14,
      0.056,
      8,
      false,
    ),
    new THREE.MeshPhysicalMaterial({ color: 0x3b7d45, roughness: 0.22, clearcoat: 0.72 }),
  );
  group.add(mirchi);

  // Layered coriander leaves resting flush on the stone near the base
  const leafMat = new THREE.MeshStandardMaterial({
    map: getLeafTexture(),
    transparent: true,
    alphaTest: 0.2,
    side: THREE.DoubleSide,
    roughness: 0.55,
  });
  const leafGeo = new THREE.PlaneGeometry(0.56, 0.56);
  [
    { pos: [-1.06, 0.015, 0.88], rot: [-Math.PI / 2, 0, 0.55] },
    { pos: [-0.78, 0.022, 1.1], rot: [-Math.PI / 2, 0, -0.45] },
  ].forEach((c) => {
    const lm = new THREE.Mesh(leafGeo, leafMat);
    lm.position.set(...c.pos);
    lm.rotation.set(...c.rot);
    group.add(lm);
  });

  // Grounded brushed-brass ₹ coins resting neatly beside the base (zero floating debris!)
  const coinTex = getBrassCoinTextures(Math.min(cfg.texSize, 256));
  const coinEdge = new THREE.MeshStandardMaterial({ color: 0x9c7028, metalness: 0.9, roughness: 0.3 });
  const coinFace = new THREE.MeshStandardMaterial({
    map: coinTex,
    metalness: 0.86,
    roughness: 0.26,
    envMapIntensity: 1.2,
  });
  const coinGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.048, 22);
  const coins = [
    { pos: [-1.42, 0.025, 0.36], rot: [0, 0.6, 0], float: false },
    { pos: [1.46, 0.025, -0.32], rot: [0, -0.4, 0], float: false },
  ].map((c) => {
    const m = new THREE.Mesh(coinGeo, [coinEdge, coinFace, coinFace]);
    m.position.set(...c.pos);
    m.rotation.set(...c.rot);
    m.userData = c;
    group.add(m);
    return m;
  });

  return { group, rotateGroup, coins, coinEdge, coinFace };
}

// ─── Build Scene B: Sculpted Solid Classic Pune Bajaj RE Auto-Rickshaw ───────
function buildAutoGroup(cfg) {
  const autoGroup = new THREE.Group();
  const chassisGroup = new THREE.Group();
  autoGroup.add(chassisGroup);

  const greenPaint = new THREE.MeshPhysicalMaterial({
    color: 0x185a43,
    roughness: 0.2,
    metalness: 0.32,
    clearcoat: 0.92,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.42,
  });
  const canopyYellow = new THREE.MeshStandardMaterial({
    color: 0xf2c21a,
    bumpMap: getCanopyBump(),
    bumpScale: 0.025,
    roughness: 0.82,
    metalness: 0.04,
  });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe9ecee, metalness: 0.96, roughness: 0.14, envMapIntensity: 1.7 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x151718, roughness: 0.86, metalness: 0.06 });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x161819,
    bumpMap: getTireBump(),
    bumpScale: 0.03,
    roughness: 0.9,
  });
  const vinylSeat = new THREE.MeshStandardMaterial({ color: 0x221c16, roughness: 0.78 });

  const WHEEL_R = 0.34;

  // ── 1. Sculpted Side-Profile Extruded Lower Body Tub (NOT a plain box!) ──
  const tubShape = new THREE.Shape();
  tubShape.moveTo(-1.05, 0.38);
  tubShape.lineTo(0.88, 0.38);
  tubShape.quadraticCurveTo(1.16, 0.42, 1.12, 0.72); // swept front nose
  tubShape.lineTo(0.92, 1.04); // front cowl top
  tubShape.lineTo(0.56, 1.04);
  tubShape.lineTo(0.5, 0.56); // side step entry dip
  tubShape.lineTo(-0.18, 0.56);
  tubShape.lineTo(-0.26, 0.98); // passenger hip rise
  tubShape.lineTo(-0.96, 0.98);
  tubShape.quadraticCurveTo(-1.16, 0.94, -1.16, 0.54); // rounded rear engine tail
  tubShape.quadraticCurveTo(-1.16, 0.38, -1.05, 0.38);

  const tubGeo = new THREE.ExtrudeGeometry(tubShape, {
    depth: 1.24,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.045,
    bevelSegments: 3,
  });
  // Rotate so X->+Z (front nose at +Z), depth along X centered at 0
  tubGeo.center();
  tubGeo.rotateY(-Math.PI / 2);
  // Align bottom cleanly at y = 0.36
  tubGeo.computeBoundingBox();
  const tub = new THREE.Mesh(tubGeo, greenPaint);
  tub.position.set(0, 0.36 - tubGeo.boundingBox.min.y, -0.02);
  chassisGroup.add(tub);

  // Classic yellow beltline trim stripe wrapping body
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.09, 1.88), canopyYellow);
  stripe.position.set(0, 0.64, -0.14);
  chassisGroup.add(stripe);

  // Rounded front cowl shield + black rubber trim rails
  const cowlShield = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.65, 0.62, cfg.autoSeg, 1, false, -Math.PI * 0.5, Math.PI),
    greenPaint,
  );
  cowlShield.position.set(0, 0.72, 0.72);
  chassisGroup.add(cowlShield);

  // Rear engine bay cooling louvers + chrome exhaust stub + black tubular rear bumper
  for (let i = 0; i < 4; i += 1) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.036, 0.06), rubber);
    slat.position.set(0, 0.66 + i * 0.095, -1.23);
    chassisGroup.add(slat);
  }
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.34, 8), chrome);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(0.32, 0.32, -1.22);
  chassisGroup.add(exhaust);

  const rearBumper = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.38, 10), rubber);
  rearBumper.rotation.z = Math.PI / 2;
  rearBumper.position.set(0, 0.4, -1.3);
  chassisGroup.add(rearBumper);

  // ── 2. Full Wrapped Yellow Canvas Canopy Roof + Sloped Rear Wall + Vinyl Window ──
  const roofGeo = new THREE.CylinderGeometry(0.69, 0.69, 2.02, cfg.autoSeg, 1, false, 0, Math.PI);
  roofGeo.rotateZ(Math.PI / 2);
  roofGeo.rotateY(Math.PI / 2);
  const roof = new THREE.Mesh(roofGeo, canopyYellow);
  roof.position.set(0, 1.56, -0.14);
  roof.scale.set(0.99, 0.42, 1.0);
  chassisGroup.add(roof);

  // Black rubber seam piping edge
  const rim = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.052, 2.06), rubber);
  rim.position.set(0, 1.56, -0.14);
  chassisGroup.add(rim);

  // FULL sloped yellow canvas rear wall bridging roof seamlessly to engine tail
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.64, 0.09), canopyYellow);
  rearWall.position.set(0, 1.27, -1.1);
  rearWall.rotation.x = 0.08;
  chassisGroup.add(rearWall);

  // Translucent smoked-vinyl rear window strip
  const vinylWindow = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.22, 0.11),
    new THREE.MeshPhysicalMaterial({ color: 0xcfe2dc, roughness: 0.18, transparent: true, opacity: 0.56 }),
  );
  vinylWindow.position.set(0, 1.29, -1.11);
  vinylWindow.rotation.x = 0.08;
  chassisGroup.add(vinylWindow);

  // Curved rear corner side canvas drapes
  [-0.64, 0.64].forEach((sx) => {
    const drape = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.58), canopyYellow);
    drape.position.set(sx, 1.26, -0.84);
    chassisGroup.add(drape);
  });

  // Thick angled dark-steel pillars curving from cowl corners up into roof corners
  const pillarGeo = new THREE.CylinderGeometry(0.036, 0.04, 0.72, 10);
  [
    [-0.6, 1.24, 0.72],
    [0.6, 1.24, 0.72],
  ].forEach(([px, py, pz]) => {
    const p = new THREE.Mesh(pillarGeo, rubber);
    p.position.set(px, py, pz);
    p.rotation.x = -0.16;
    chassisGroup.add(p);
  });

  // ── 3. Raked Split Glass Windshield (NO transmission lag!) + Mirrors + Wiper ──
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff5ee,
    roughness: 0.05,
    metalness: 0.12,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.46,
    envMapIntensity: 2.0,
  });
  const wsGroup = new THREE.Group();
  wsGroup.position.set(0, 1.3, 0.78);
  wsGroup.rotation.x = -0.16;
  chassisGroup.add(wsGroup);
  wsGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.54, 0.03), glassMat));
  wsGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.56, 0.055), chrome)); // center divider
  wsGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.045, 0.06), rubber)).position.y = -0.27;
  wsGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.045, 0.06), rubber)).position.y = 0.27;
  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.38, 0.04), rubber);
  wiper.position.set(-0.12, -0.02, 0.038);
  wiper.rotation.z = -0.34;
  wsGroup.add(wiper);

  // Twin round side mirrors on bent stalks
  [-0.76, 0.76].forEach((mx) => {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 6), chrome);
    stalk.rotation.z = Math.PI / 2;
    stalk.position.set(mx * 0.88, 1.28, 0.76);
    chassisGroup.add(stalk);
    const mir = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 14), chrome);
    mir.rotation.x = Math.PI / 2;
    mir.position.set(mx, 1.28, 0.76);
    chassisGroup.add(mir);
  });

  // ── 4. Rich Visible Interior ──
  const floorMat = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.04, 1.38), rubber);
  floorMat.position.set(0, 0.44, -0.02);
  chassisGroup.add(floorMat);

  const rearBench = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.16, 0.44), vinylSeat);
  rearBench.position.set(0, 0.76, -0.52);
  chassisGroup.add(rearBench);
  const rearBack = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.32, 0.1), vinylSeat);
  rearBack.position.set(0, 0.96, -0.76);
  chassisGroup.add(rearBack);

  const driverSeat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.36), vinylSeat);
  driverSeat.position.set(0, 0.74, 0.22);
  chassisGroup.add(driverSeat);
  const driverBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.08), vinylSeat);
  driverBack.position.set(0, 0.9, 0.02);
  chassisGroup.add(driverBack);

  // Inner dash + glowing amber speedometer + brass fare meter with red flag
  const speedo = new THREE.Mesh(
    new THREE.CircleGeometry(0.06, 14),
    new THREE.MeshStandardMaterial({ color: 0x201c16, emissive: 0xffe169, emissiveIntensity: 0.9 }),
  );
  speedo.position.set(0, 1.01, 0.7);
  chassisGroup.add(speedo);

  const meter = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.17, 0.13),
    new THREE.MeshStandardMaterial({ color: 0x201e1a, metalness: 0.75, roughness: 0.3 }),
  );
  meter.position.set(0.44, 1.03, 0.68);
  chassisGroup.add(meter);
  const meterFlag = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.14, 0.09),
    new THREE.MeshStandardMaterial({ color: 0xd6453a, emissive: 0x701612, emissiveIntensity: 0.65 }),
  );
  meterFlag.position.set(0.54, 1.11, 0.68);
  chassisGroup.add(meterFlag);

  // Hanging nimbu-mirchi charm inside windshield center
  const charmPivot = new THREE.Group();
  charmPivot.position.set(0, 1.54, 0.66);
  chassisGroup.add(charmPivot);
  const nimbu = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 8, 7),
    new THREE.MeshStandardMaterial({ color: 0xf0d646, roughness: 0.48 }),
  );
  nimbu.position.set(0, -0.14, 0);
  charmPivot.add(nimbu);
  const cMirchi = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.008, 0.13, 6),
    new THREE.MeshStandardMaterial({ color: 0x3b8c48, roughness: 0.36 }),
  );
  cMirchi.position.set(0.015, -0.23, 0);
  cMirchi.rotation.z = 0.2;
  charmPivot.add(cMirchi);

  // ── 5. Lighting: Round Chrome Headlight + Amber Blinkers + Ruby Tail-Lights ──
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.034, 10, 22), chrome);
  bezel.position.set(0, 0.88, 1.37);
  chassisGroup.add(bezel);
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xfff4cc,
    emissive: 0xffe169,
    emissiveIntensity: 1.7,
    roughness: 0.12,
  });
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.165, 22), lensMat);
  lens.position.set(0, 0.88, 1.385);
  chassisGroup.add(lens);

  const blinkerMat = new THREE.MeshStandardMaterial({ color: 0xffb326, emissive: 0xffb326, emissiveIntensity: 0.8 });
  [-0.4, 0.4].forEach((bx) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.068, 0.05), blinkerMat);
    b.position.set(bx, 0.86, 1.27);
    chassisGroup.add(b);
  });

  // Clean FLAT MH 12 · PUNE plate mounted squarely BELOW headlight & ABOVE front fender lip
  const plateBracket = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.19, 0.04), rubber);
  plateBracket.position.set(0, 0.61, 1.385);
  chassisGroup.add(plateBracket);
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.16),
    new THREE.MeshStandardMaterial({ map: getPlateTexture(), roughness: 0.4 }),
  );
  plate.position.set(0, 0.61, 1.41);
  chassisGroup.add(plate);

  // Ruby rear tail-lights
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xd6453a, emissive: 0xd6453a, emissiveIntensity: 1.45 });
  [-0.44, 0.44].forEach((tx) => {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.085, 0.05), tailMat);
    t.position.set(tx, 0.56, -1.24);
    chassisGroup.add(t);
  });

  // Volumetric GLSL amber-yellow headlight beam cone
  const beamUniforms = {
    uColor: { value: new THREE.Color(0xffe169) },
    uIntensity: { value: 0.34 },
    uTime: { value: 0 },
  };
  const beamGeo = new THREE.ConeGeometry(1.3, 3.8, 22, 1, true);
  beamGeo.translate(0, -1.9, 0);
  beamGeo.rotateX(-Math.PI / 2);
  const headlightBeam = new THREE.Mesh(
    beamGeo,
    new THREE.ShaderMaterial({
      uniforms: beamUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          vUv = uv;
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uIntensity;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          float edge = pow(abs(dot(vN, vV)), 1.45);
          float distFade = pow(vUv.y, 1.65);
          float dust = 0.88 + 0.12 * sin(vUv.y * 24.0 - uTime * 3.0);
          gl_FragColor = vec4(uColor, edge * distFade * uIntensity * dust);
        }
      `,
    }),
  );
  headlightBeam.position.set(0, 0.86, 1.4);
  headlightBeam.rotation.x = 0.18;
  chassisGroup.add(headlightBeam);

  // ── 6. Exact Grounded 3-Wheel Assembly (ALL kissing y = 0!) ──
  const tireGeo = new THREE.TorusGeometry(0.255, 0.085, 12, cfg.autoSeg);
  tireGeo.rotateY(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.175, 0.175, 0.1, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.14, 10);
  hubGeo.rotateZ(Math.PI / 2);

  const makeWheel = () => {
    const wg = new THREE.Group();
    wg.add(new THREE.Mesh(tireGeo, tireMat));
    wg.add(new THREE.Mesh(rimGeo, canopyYellow));
    wg.add(new THREE.Mesh(hubGeo, chrome));
    return wg;
  };

  // Front steering assembly (wheel + fork + mudguard + handlebar steer together!)
  const frontWheelPivot = new THREE.Group();
  frontWheelPivot.position.set(0, WHEEL_R, 1.02);
  const frontWheel = makeWheel();
  frontWheelPivot.add(frontWheel);

  const fenderGeo = new THREE.CylinderGeometry(0.41, 0.41, 0.24, 14, 1, true, -0.5, Math.PI * 0.65);
  fenderGeo.rotateZ(Math.PI / 2);
  const fender = new THREE.Mesh(fenderGeo, greenPaint);
  fender.position.set(0, 0.02, 0);
  frontWheelPivot.add(fender);

  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.56, 8), chrome);
  fork.position.set(0, 0.34, -0.14);
  frontWheelPivot.add(fork);

  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.66, 8), rubber);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 0.62, -0.26);
  frontWheelPivot.add(handlebar);

  autoGroup.add(frontWheelPivot);

  const rearL = makeWheel();
  rearL.position.set(-0.58, WHEEL_R, -0.76);
  autoGroup.add(rearL);
  const rearR = makeWheel();
  rearR.position.set(0.58, WHEEL_R, -0.76);
  autoGroup.add(rearR);

  return {
    group: autoGroup,
    chassisGroup,
    frontWheelPivot,
    frontWheel,
    rearL,
    rearR,
    charmPivot,
    headlightBeam,
    beamUniforms,
    lensMat,
  };
}

function StageFallback({ sceneId }) {
  const isAuto = sceneId === "auto-driver";
  return (
    <div aria-hidden="true" className="pointer-events-none flex h-full w-full items-center justify-center">
      <div
        className="h-72 w-72 rounded-full opacity-35 blur-3xl"
        style={{
          background: isAuto
            ? "radial-gradient(circle, #F5C518, #185A43 60%, transparent 80%)"
            : "radial-gradient(circle, #E03126, #6E100D 60%, transparent 80%)",
        }}
      />
    </div>
  );
}

const MarketStage3D = forwardRef(function MarketStage3D(
  {
    sceneId = "vegetable-stall",
    mode = "idle",
    priceDropTrigger = 0,
    reactionPulse = null,
    ambientActive = false,
    muted = false,
    scrollProgressRef,
    onInteract,
  },
  ref,
) {
  const mountRef = useRef(null);
  const [fallback, setFallback] = useState(false);

  const sceneIdRef = useRef(sceneId);
  const modeRef = useRef(mode);
  const ambientRef = useRef(ambientActive);
  const mutedRef = useRef(muted);
  const bounceFnRef = useRef(null);
  const dealBurstRef = useRef(null);
  const reactFnRef = useRef(null);
  const swapRef = useRef(null);

  useImperativeHandle(ref, () => ({
    triggerBounce: () => bounceFnRef.current?.(),
  }));

  useEffect(() => {
    modeRef.current = mode;
    if (mode === "deal") dealBurstRef.current?.();
  }, [mode]);

  useEffect(() => {
    ambientRef.current = ambientActive;
  }, [ambientActive]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    if (priceDropTrigger > 0) dealBurstRef.current?.();
  }, [priceDropTrigger]);

  useEffect(() => {
    if (reactionPulse?.id) reactFnRef.current?.(reactionPulse.mood);
  }, [reactionPulse]);

  useEffect(() => {
    sceneIdRef.current = sceneId;
    swapRef.current?.(sceneId);
  }, [sceneId]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;
    if (!canUseWebGL()) {
      setFallback(true);
      return undefined;
    }

    const tier = detectTier();
    const cfg = TIER_CONFIG[tier];
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: cfg.aa,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setFallback(true);
      return undefined;
    }

    let currentDpr = Math.min(window.devicePixelRatio || 1, cfg.dpr);
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envRT = createStudioEnvMap(renderer);
    scene.environment = envRT.texture;

    const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.1, 60);

    // ─── Restrained Studio Lighting Rig ──────────────────────────────────────
    const isAutoStart = sceneIdRef.current === "auto-driver";
    scene.add(new THREE.HemisphereLight(0xfff1dc, 0x1a1410, 0.62));

    const keyLight = new THREE.PointLight(isAutoStart ? 0xe8c474 : 0xebc488, 28, 26);
    keyLight.position.set(3.2, 4.4, 4.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(isAutoStart ? 0xd69f4e : 0xc44d3a, 1.35);
    rimLight.position.set(-4.5, 2.8, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xd4e2f2, 0.68);
    fillLight.position.set(-3.5, 3.8, 2.8);
    scene.add(fillLight);

    // ─── Single-Pass Wet Fresnel Floor with Analytic Contact AO ──────────────
    const floorUniforms = {
      uTime: { value: 0 },
      uRipple: { value: 0 },
      uTint: { value: new THREE.Color(isAutoStart ? 0xf5c518 : 0xe03126) },
      uGlow: { value: new THREE.Color(isAutoStart ? 0xffe169 : 0xf2b866) },
    };
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.ShaderMaterial({
        uniforms: floorUniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: `
          varying vec3 vW;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vW = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uRipple;
          uniform vec3 uTint;
          uniform vec3 uGlow;
          varying vec3 vW;
          void main() {
            float d = length(vW.xz);
            float fade = smoothstep(8.0, 0.35, d);
            float ao = exp(-d * d * 0.65) * 0.52;
            float pool = exp(-d * d * 0.24) * 0.48;
            float clickWave = sin((d - uRipple * 4.5) * 13.0) * exp(-abs(d - uRipple * 4.5) * 2.8) * (1.0 - smoothstep(0.0, 1.0, uRipple));
            vec3 col = mix(vec3(0.03, 0.02, 0.02), uTint * 0.48, pool);
            col += uGlow * (max(0.0, clickWave) * 0.42);
            gl_FragColor = vec4(col, clamp(fade * (0.28 + ao + max(0.0, clickWave) * 0.52), 0.0, 0.85));
          }
        `,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    // ─── GPU Particles (ruby-gold mist ↔ diagonal monsoon rain) ──────────────
    const pPos = new Float32Array(cfg.particles * 3);
    const pSeed = new Float32Array(cfg.particles);
    for (let i = 0; i < cfg.particles; i += 1) {
      pPos[i * 3] = (Math.random() - 0.5) * 12;
      pPos[i * 3 + 1] = Math.random() * 5.2;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 6;
      pSeed[i] = Math.random() * 100;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute("aSeed", new THREE.BufferAttribute(pSeed, 1));
    const pUniforms = {
      uTime: { value: 0 },
      uCursor: { value: new THREE.Vector2(0, 0) },
      uRain: { value: isAutoStart ? 1.0 : 0.0 },
      uColor: { value: new THREE.Color(isAutoStart ? 0xffe169 : 0xf2b866) },
    };
    scene.add(
      new THREE.Points(
        pGeo,
        new THREE.ShaderMaterial({
          uniforms: pUniforms,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: `
            attribute float aSeed;
            uniform float uTime;
            uniform vec2 uCursor;
            uniform float uRain;
            varying float vA;
            void main() {
              vec3 pos = position;
              float moteY = mod(pos.y + uTime * 0.14, 5.2);
              float rainY = mod(pos.y - uTime * (2.6 + fract(aSeed) * 1.3), 5.2);
              pos.y = mix(moteY, rainY, uRain);
              pos.x += mix(sin(uTime * 0.6 + aSeed) * 0.22, -rainY * 0.15, uRain);
              vec2 delta = pos.xy - uCursor * 2.4;
              pos.xy += normalize(delta) * (0.28 / (length(delta) + 0.45));
              vec4 mv = modelViewMatrix * vec4(pos, 1.0);
              gl_PointSize = mix(11.0, 19.0, fract(aSeed * 1.7)) / max(-mv.z, 1.8);
              vA = 0.24 + 0.24 * sin(uTime * 1.8 + aSeed);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: `
            uniform vec3 uColor;
            varying float vA;
            void main() {
              float d = length(gl_PointCoord - vec2(0.5));
              gl_FragColor = vec4(uColor, smoothstep(0.5, 0.08, d) * vA);
            }
          `,
        }),
      ),
    );

    // ─── Hero Group & Lazy Scene Building (Pre-build ONLY active scene!) ────
    const heroGroup = new THREE.Group();
    scene.add(heroGroup);

    const vegData = buildTomatoGroup(cfg);
    heroGroup.add(vegData.group);
    let autoData = null;

    const ensureAutoBuilt = () => {
      if (autoData) return autoData;
      autoData = buildAutoGroup(cfg);
      autoData.group.visible = false;
      autoData.group.scale.setScalar(0.001);
      heroGroup.add(autoData.group);
      return autoData;
    };

    // Build & pre-compile Auto silently on idle so switching is 100% stutter-free
    const idleTimer = window.setTimeout(() => {
      const ad = ensureAutoBuilt();
      const prevVis = ad.group.visible;
      ad.group.visible = true;
      try {
        renderer.compile(scene, camera);
      } catch {
        // ignore
      }
      ad.group.visible = prevVis;
    }, 320);

    // Burst coin pool
    const burstCount = tier === "low" ? 6 : 12;
    const burstGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.03, 12);
    const burstPool = Array.from({ length: burstCount }, () => {
      const m = new THREE.Mesh(burstGeo, [vegData.coinEdge, vegData.coinFace, vegData.coinFace]);
      m.visible = false;
      heroGroup.add(m);
      return m;
    });

    const fireBurst = () => {
      if (reduced) return;
      burstPool.forEach((c, i) => {
        const ang = (i / burstCount) * Math.PI * 2 + Math.random() * 0.35;
        const dist = 1.45 + Math.random() * 1.1;
        c.visible = true;
        c.position.set(0, 0.9, 0.2);
        c.scale.setScalar(0.1);
        gsap.killTweensOf(c.position);
        gsap.killTweensOf(c.rotation);
        gsap.killTweensOf(c.scale);
        gsap.to(c.scale, { x: 1, y: 1, z: 1, duration: 0.15, ease: "back.out(2)" });
        gsap.to(c.position, {
          x: Math.cos(ang) * dist,
          y: 0.9 + Math.abs(Math.sin(ang)) * dist,
          z: (Math.random() - 0.3) * 1.3,
          duration: 0.8,
          ease: "power2.out",
        });
        gsap.to(c.rotation, { x: 6, y: 5, duration: 0.82 });
        gsap.to(c.scale, {
          x: 0.001,
          y: 0.001,
          z: 0.001,
          duration: 0.2,
          delay: 0.6,
          onComplete: () => {
            c.visible = false;
          },
        });
      });
    };
    dealBurstRef.current = fireBurst;

    // ─── Tactile Bounce / Auto Horn + Double Headlight Flash ─────────────────
    const triggerBounce = () => {
      onInteract?.();
      gsap.fromTo(floorUniforms.uRipple, { value: 0 }, { value: 1, duration: 1.05, ease: "power2.out" });

      if (sceneIdRef.current === "auto-driver" && autoData) {
        playAutoHorn(mutedRef.current);
        gsap.fromTo(autoData.chassisGroup.position, { y: 0 }, { y: 0.14, duration: 0.12, yoyo: true, repeat: 3 });
        gsap
          .timeline()
          .to(autoData.beamUniforms.uIntensity, { value: 0.86, duration: 0.07 })
          .to(autoData.lensMat, { emissiveIntensity: 3.4, duration: 0.07 }, "<")
          .to(autoData.beamUniforms.uIntensity, { value: 0.24, duration: 0.08 })
          .to(autoData.lensMat, { emissiveIntensity: 1.2, duration: 0.08 }, "<")
          .to(autoData.beamUniforms.uIntensity, { value: 0.9, duration: 0.07 })
          .to(autoData.lensMat, { emissiveIntensity: 3.6, duration: 0.07 }, "<")
          .to(autoData.beamUniforms.uIntensity, { value: 0.34, duration: 0.32 })
          .to(autoData.lensMat, { emissiveIntensity: 1.7, duration: 0.32 }, "<");
      } else {
        gsap
          .timeline()
          .to(vegData.rotateGroup.scale, { x: 1.14, y: 0.84, z: 1.14, duration: 0.1, ease: "power2.out" })
          .to(vegData.rotateGroup.scale, { x: 0.94, y: 1.12, z: 0.94, duration: 0.13, ease: "power2.out" })
          .to(vegData.rotateGroup.scale, { x: 1, y: 1, z: 1, duration: 0.4, ease: "elastic.out(1.2, 0.42)" });
        fireBurst();
      }
    };
    bounceFnRef.current = triggerBounce;

    reactFnRef.current = (mood) => {
      if (reduced) return;
      if (mood === "deal") {
        fireBurst();
        triggerBounce();
      } else if (mood === "firm") {
        gsap.fromTo(heroGroup.rotation, { z: 0 }, { z: 0.055, duration: 0.09, yoyo: true, repeat: 3 });
      } else {
        gsap.fromTo(heroGroup.scale, { x: 1, y: 1, z: 1 }, { x: 1.06, y: 1.06, z: 1.06, duration: 0.18, yoyo: true, repeat: 1 });
      }
    };

    // ─── BIGGER Hero Presence + Guaranteed Zero-Clip Box3 Framing Solver ─────
    let frame = { z: 6.5, targetY: 0.8, heroX: 0 };
    const smoothFrame = { z: 6.5, targetY: 0.8, heroX: 0 };
    let hasInitialFrame = false;

    const solveFraming = (activeId = sceneIdRef.current) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);

      const group = activeId === "auto-driver" ? ensureAutoBuilt().group : vegData.group;
      const prevVis = group.visible;
      const prevScale = group.scale.clone();
      const prevPos = group.position.clone();
      group.visible = true;
      group.scale.setScalar(1);
      group.position.set(0, 0, 0);
      group.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(group);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      group.visible = prevVis;
      group.scale.copy(prevScale);
      group.position.copy(prevPos);

      const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      const tanHalfH = tanHalfV * camera.aspect;

      const isPortraitTablet = w >= 640 && w < 1024 && h > w;
      let safeFracW = 0.45;
      let safeFracH = 0.7; // BIGGER 66–74% right-half desktop presence!
      let shiftFracX = 0.24;
      let targetY = center.y;

      if (w < 640 || isPortraitTablet) {
        // Mobile Phone & iPad Portrait: generous centered upper showcase band!
        safeFracW = 0.76;
        safeFracH = 0.44;
        shiftFracX = 0;
        targetY = center.y - size.y * 0.42;
      } else if (w < 1100) {
        // Split-screen & Tablet Landscape (820px, 860px, 1024px) — ZERO right-edge clipping!
        safeFracW = 0.39;
        safeFracH = 0.6;
        shiftFracX = 0.23;
      }

      const distH = size.y / (2 * tanHalfV * safeFracH);
      const distW = size.x / (2 * tanHalfH * safeFracW);
      const dist = Math.max(distH, distW, 4.0) * 1.1;

      frame = {
        z: dist,
        targetY,
        heroX: shiftFracX * 2 * dist * tanHalfH,
      };
      if (!hasInitialFrame) {
        smoothFrame.z = frame.z;
        smoothFrame.targetY = frame.targetY;
        smoothFrame.heroX = frame.heroX;
        hasInitialFrame = true;
      }
    };

    if (isAutoStart) {
      vegData.group.visible = false;
      vegData.group.scale.setScalar(0.001);
      const ad = ensureAutoBuilt();
      ad.group.visible = true;
      ad.group.scale.setScalar(1);
    }
    solveFraming(sceneIdRef.current);

    // Pre-compile active shaders during intro playback for 0-stutter reveal
    try {
      renderer.compile(scene, camera);
    } catch {
      // ignore
    }

    swapRef.current = (nextSceneId) => {
      const toAuto = nextSceneId === "auto-driver";
      const ad = toAuto ? ensureAutoBuilt() : autoData;
      const incoming = toAuto ? ad.group : vegData.group;
      const outgoing = toAuto ? vegData.group : ad?.group;

      gsap.to(floorUniforms.uTint.value, {
        r: new THREE.Color(toAuto ? 0xd69f4e : 0xc44d3a).r,
        g: new THREE.Color(toAuto ? 0xd69f4e : 0xc44d3a).g,
        b: new THREE.Color(toAuto ? 0xd69f4e : 0xc44d3a).b,
        duration: 0.65,
      });
      gsap.to(floorUniforms.uGlow.value, {
        r: new THREE.Color(toAuto ? 0xe3b266 : 0xe3b266).r,
        g: new THREE.Color(toAuto ? 0xe3b266 : 0xe3b266).g,
        b: new THREE.Color(toAuto ? 0xe3b266 : 0xe3b266).b,
        duration: 0.65,
      });
      gsap.to(rimLight.color, {
        r: new THREE.Color(toAuto ? 0xd69f4e : 0xc44d3a).r,
        g: new THREE.Color(toAuto ? 0xd69f4e : 0xc44d3a).g,
        b: new THREE.Color(toAuto ? 0xd69f4e : 0xc44d3a).b,
        duration: 0.65,
      });
      gsap.to(keyLight.color, {
        r: new THREE.Color(toAuto ? 0xe8c474 : 0xebc488).r,
        g: new THREE.Color(toAuto ? 0xe8c474 : 0xebc488).g,
        b: new THREE.Color(toAuto ? 0xe8c474 : 0xebc488).b,
        duration: 0.65,
      });
      gsap.to(pUniforms.uRain, { value: toAuto ? 1.0 : 0.0, duration: 0.65 });
      gsap.to(pUniforms.uColor.value, {
        r: new THREE.Color(toAuto ? 0xffe169 : 0xf2b866).r,
        g: new THREE.Color(toAuto ? 0xffe169 : 0xf2b866).g,
        b: new THREE.Color(toAuto ? 0xffe169 : 0xf2b866).b,
        duration: 0.65,
      });

      solveFraming(nextSceneId);

      if (reduced || !outgoing) {
        if (outgoing) {
          outgoing.visible = false;
          outgoing.scale.setScalar(0.001);
          outgoing.position.set(0, 0, 0);
        }
        incoming.visible = true;
        incoming.scale.setScalar(1);
        incoming.position.set(0, 0, 0);
        return;
      }

      gsap.killTweensOf(outgoing.scale);
      gsap.killTweensOf(outgoing.position);
      gsap.killTweensOf(incoming.scale);
      gsap.killTweensOf(incoming.position);

      // Smooth directional exit arc (no abrupt pop!)
      gsap.to(outgoing.position, {
        x: toAuto ? -2.2 : -2.6,
        z: -0.6,
        duration: 0.42,
        ease: "power2.in",
      });
      gsap.to(outgoing.scale, {
        x: 0.001,
        y: 0.001,
        z: 0.001,
        duration: 0.42,
        ease: "power2.in",
        onComplete: () => {
          outgoing.visible = false;
          outgoing.position.set(0, 0, 0);
        },
      });

      // Smooth directional entrance roll-in
      incoming.visible = true;
      incoming.position.set(toAuto ? 2.8 : 2.2, 0, 0.2);
      incoming.scale.setScalar(0.62);
      gsap.to(incoming.position, {
        x: 0,
        z: 0,
        duration: 0.78,
        delay: 0.14,
        ease: "power3.out",
      });
      gsap.to(incoming.scale, {
        x: 1,
        y: 1,
        z: 1,
        duration: 0.74,
        delay: 0.14,
        ease: "back.out(1.2)",
        onComplete: () => {
          if (toAuto) triggerBounce();
        },
      });
    };

    // ─── Pointer, Resize, Visibility & Live FPS Watchdog ─────────────────────
    const target = { x: 0, y: 0 };
    const spring = { x: 0, y: 0, vx: 0, vy: 0 };
    const onPointerMove = (e) => {
      target.x = (e.clientX / window.innerWidth - 0.5) * 2;
      target.y = -(e.clientY / window.innerHeight - 0.5) * 2;
      pUniforms.uCursor.value.set(target.x, target.y);
      onInteract?.();
    };
    const onResize = () => solveFraming(sceneIdRef.current);
    let paused = document.hidden;
    const onVis = () => {
      paused = document.hidden;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVis);

    let frameId = 0;
    const clock = new THREE.Clock();
    let sampleCount = 0;
    let accumMs = 0;
    let lastNow = performance.now();

    const animate = (now) => {
      frameId = requestAnimationFrame(animate);
      if (paused) return;

      // Live FPS watchdog: silently lower DPR if rolling avg frame time > 28ms
      const dtMs = now - lastNow;
      lastNow = now;
      if (dtMs > 0 && dtMs < 200) {
        accumMs += dtMs;
        sampleCount += 1;
        if (sampleCount >= 60) {
          if (accumMs / sampleCount > 28 && currentDpr > 1.0) {
            currentDpr = Math.max(1.0, currentDpr - 0.25);
            renderer.setPixelRatio(currentDpr);
          }
          accumMs = 0;
          sampleCount = 0;
        }
      }

      const t = clock.getElapsedTime();
      const scrollP = scrollProgressRef?.current ?? 0;

      floorUniforms.uTime.value = t;
      pUniforms.uTime.value = t;
      if (autoData) autoData.beamUniforms.uTime.value = t;

      const k = 0.085;
      const damp = 0.78;
      spring.vx = (spring.vx + (target.x - spring.x) * k) * damp;
      spring.vy = (spring.vy + (target.y - spring.y) * k) * damp;
      spring.x += spring.vx;
      spring.y += spring.vy;

      keyLight.position.x = 2.8 + spring.x * 2.2;
      keyLight.position.y = 4.0 + spring.y * 1.4;
      keyLight.intensity = ambientRef.current ? 28 * (1 + Math.sin(t * 7.5) * 0.14) : 28;

      if (!reduced) {
        // Smooth exponential damping for camera & hero framing (eliminates scene-switch camera snap!)
        const dtSec = Math.min(0.05, Math.max(0.001, dtMs / 1000));
        const frameEase = 1 - Math.exp(-7.5 * dtSec);
        smoothFrame.z += (frame.z - smoothFrame.z) * frameEase;
        smoothFrame.targetY += (frame.targetY - smoothFrame.targetY) * frameEase;
        smoothFrame.heroX += (frame.heroX - smoothFrame.heroX) * frameEase;

        heroGroup.position.x = THREE.MathUtils.lerp(smoothFrame.heroX, smoothFrame.heroX * 1.14, scrollP);
        camera.position.set(0, smoothFrame.targetY + 0.52 + scrollP * 0.3, smoothFrame.z + scrollP * 2.0);
        camera.lookAt(0, smoothFrame.targetY, 0);

        vegData.rotateGroup.rotation.y = t * 0.18 + spring.x * 0.72;
        vegData.rotateGroup.rotation.x = spring.y * -0.16;
        vegData.coins.forEach((c) => {
          if (c.userData.float) {
            c.position.y = c.userData.baseY + Math.sin(t * 1.5) * 0.12;
            c.rotation.y += 0.012;
          }
        });

        if (autoData) {
          autoData.group.rotation.y = -0.58 + spring.x * 0.36 + Math.sin(t * 0.35) * 0.04;
          autoData.frontWheelPivot.rotation.y = spring.x * 0.38;
          autoData.chassisGroup.rotation.z = -spring.x * 0.04;
          autoData.chassisGroup.position.y = Math.sin(t * 15) * 0.005;
          autoData.headlightBeam.rotation.y = spring.x * 0.22;
          autoData.charmPivot.rotation.z = -spring.vx * 2.3 + Math.sin(t * 2.6) * 0.08;
          autoData.frontWheel.rotation.x += 0.01;
          autoData.rearL.rotation.x += 0.01;
          autoData.rearR.rotation.x += 0.01;
        }

        if (modeRef.current === "speaking") {
          heroGroup.scale.setScalar(1 + Math.sin(t * 8.5) * 0.018);
        } else {
          heroGroup.scale.lerp(new THREE.Vector3(1, 1, 1), 0.1);
        }
      } else {
        heroGroup.position.x = frame.heroX;
        camera.position.set(0, frame.targetY + 0.52, frame.z);
        camera.lookAt(0, frame.targetY, 0);
      }

      renderer.render(scene, camera);
    };

    frameId = requestAnimationFrame(animate);

    return () => {
      window.clearTimeout(idleTimer);
      cancelAnimationFrame(frameId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVis);
      bounceFnRef.current = null;
      dealBurstRef.current = null;
      reactFnRef.current = null;
      swapRef.current = null;
      envRT.dispose();
      try {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
      } catch {
        // ignore
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (fallback) return <StageFallback sceneId={sceneId} />;
  return <div ref={mountRef} className="h-full w-full" aria-hidden="true" />;
});

export default MarketStage3D;
