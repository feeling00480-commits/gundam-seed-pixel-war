import { fetchModel } from './fetch_model.js';
// Full glTF 2.0 Skinned + Textured + Auto-Articulated Limb Loader for UC 0079 Hero Mobile Suits
// Supports:
//   - 30-bone GPU Skinning + Animation Playback + Additive Waist Aim / Heavy Walking Stride (hero_zaku.glb)
//   - Connected-Component Island Auto-Splitting into Articulated Limbs (pelvis, legR, legL, torso, armR, armL)
//     for static high-detail low-poly GLBs (hero_gouf.glb, hero_gm.glb, hero_gundam.glb)
//   - On-load Canvas2D Palette Harmonization (exact Zaku II olive-moss, deep Gouf steel-blue, desert GM)

function linToSrgb(c) {
  return c <= 0.0031308 ? Math.max(0, c * 12.92) : Math.min(1, 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
}

function mulM4(a, b, out = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function trsToM4(t, r, s, out = new Float32Array(16)) {
  const [tx, ty, tz] = t, [qx, qy, qz, qw] = r, [sx, sy, sz] = s;
  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
  const xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2;
  const wx = qw * x2, wy = qw * y2, wz = qw * z2;
  out[0] = (1 - (yy + zz)) * sx; out[1] = (xy + wz) * sx;     out[2] = (xz - wy) * sx;     out[3] = 0;
  out[4] = (xy - wz) * sy;       out[5] = (1 - (xx + zz)) * sy; out[6] = (yz + wx) * sy;   out[7] = 0;
  out[8] = (xz + wy) * sz;       out[9] = (yz - wx) * sz;     out[10] = (1 - (xx + yy)) * sz; out[11] = 0;
  out[12] = tx;                  out[13] = ty;                out[14] = tz;                out[15] = 1;
  return out;
}

function mulQuat(a, b) {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function axisAngleQuat(ax, ay, az, rad) {
  const h = rad * 0.5, s = Math.sin(h);
  return [ax * s, ay * s, az * s, Math.cos(h)];
}

function slerpQuat(a, b, t) {
  let ax = a[0], ay = a[1], az = a[2], aw = a[3];
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) { dot = -dot; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let s0, s1;
  if (1 - dot > 1e-4) {
    const om = Math.acos(Math.min(1, dot)), sinOm = Math.sin(om);
    s0 = Math.sin((1 - t) * om) / sinOm;
    s1 = Math.sin(t * om) / sinOm;
  } else { s0 = 1 - t; s1 = t; }
  const rx = ax * s0 + bx * s1, ry = ay * s0 + by * s1, rz = az * s0 + bz * s1, rw = aw * s0 + bw * s1;
  const l = Math.hypot(rx, ry, rz, rw) || 1;
  return [rx / l, ry / l, rz / l, rw / l];
}

function make1x1Tex(gl, rgba) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return t;
}

// Color-grade embedded PNG textures on load so all 4 UC 0079 MS share one cohesive arcade military palette!
function gradeTextureBitmap(bmp, gradeMode) {
  if (!gradeMode) return bmp;
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(bmp, 0, 0);
  const imgData = ctx.getImageData(0, 0, c.width, c.height);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 20) continue;
    let r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    const luma = r * 0.299 + g * 0.587 + b * 0.114;
    const maxC = Math.max(r, g, b), minC = Math.min(r, g, b), sat = maxC - minC;

    if (gradeMode === 'rxArmor') {
      // Match RX red (224–225,23,23) to GM (208,35,32), retaining panel shading.
      if(r>g*2 && r>b*2 && Math.abs(g-b)<.1){
        const k=Math.min(1,r*255/224);
        r=k*208/255; g=k*35/255; b=k*32/255;
      }
    } else if (gradeMode === 'zakuOlive') {
      // Preserve glowing magenta mono-eye / scope & glowing yellow Heat Hawk edge!
      const isPink = (r > 0.65 && b > 0.35 && r > g + 0.18);
      const isYellow = (r > 0.72 && g > 0.55 && b < 0.35);
      if (!isPink && !isYellow) {
        if (luma > 0.44 && g >= r * 0.96 && g >= b * 0.96) {
          // Pale whitish-mint Zaku limbs/head/shield -> rich classic MS-06J sage-olive green (#728f52..#8ba866)!
          const k = Math.min(1.15, luma / 0.74);
          r = 0.46 * k;
          g = 0.58 * k;
          b = 0.31 * k;
        } else if (luma > 0.18 && g > r * 1.05 && g > b * 1.05) {
          // Dark green torso/skirt -> rich olive-moss (#3c522c)
          const k = Math.min(1.15, luma / 0.36);
          r = 0.27 * k;
          g = 0.37 * k;
          b = 0.19 * k;
        } else if (luma < 0.26) {
          // Deepen charcoal chest/knees/feet slightly
          r *= 0.92; g *= 0.95; b *= 1.02;
        }
      }
    } else if (gradeMode === 'goufSteel') {
      // Tone down bright cyan-white Gouf highlights into deeper RFV steel-blue (#4b6b88)
      const isWarmEm = (r > 0.75 && r > b + 0.30);
      if (!isWarmEm && b > r * 1.08 && luma > 0.42) {
        r *= 0.74;
        g *= 0.80;
        b *= 0.88;
      }
    } else if (gradeMode === 'gundamClean') {
      // Slightly soften ultra-bright white highlights so 1px ink & panel shading stay crisp
      if (sat < 0.12 && luma > 0.72) {
        r *= 0.92; g *= 0.94; b *= 0.96;
      }
    } else if (gradeMode === 'gmGear') {
      // Recolor Ground Gundam's 08 Short Shield & Rifle into RGM-79[G] Desert-Sand (#d9c49a) + Brick-Red (#9b2c24) + Gunmetal!
      if (sat < 0.14 && luma > 0.56) {
        // White armor -> warm RGM-79[G] desert-sand khaki
        const k = Math.min(1.12, luma / 0.80);
        r = 0.85 * k;
        g = 0.77 * k;
        b = 0.59 * k;
      } else if (b > r * 1.15 && luma > 0.14 && luma < 0.52) {
        // Navy-blue shield lower plate -> RGM-79[G] brick-red trim
        const k = Math.min(1.15, luma / 0.28);
        r = 0.62 * k;
        g = 0.20 * k;
        b = 0.17 * k;
      }
    }
    d[i]     = Math.max(0, Math.min(255, Math.round(r * 255)));
    d[i + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
    d[i + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
  }
  ctx.putImageData(imgData, 0, 0);
  return c;
}

async function parseGlbCore(gl, url, gradeMode = null) {
  const buf = await fetchModel(url);
  const dv = new DataView(buf);
  let off = 12, gltf = null, bin = null;
  while (off + 8 <= buf.byteLength) {
    const len = dv.getUint32(off, true);
    const typ = dv.getUint32(off + 4, true);
    off += 8;
    if (typ === 0x4E4F534A) gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off, len)));
    else if (typ === 0x004E4942) bin = new Uint8Array(buf, off, len);
    off += len;
  }

  function readAcc(accIdx) {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const comps = acc.type === 'MAT4' ? 16 : acc.type === 'VEC4' ? 4 : acc.type === 'VEC3' ? 3 : acc.type === 'VEC2' ? 2 : 1;
    const base = bin.byteOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || 0;
    const elemSize = acc.componentType === 5126 ? 4 : acc.componentType === 5125 ? 4 : acc.componentType === 5123 ? 2 : 1;
    if (!stride || stride === comps * elemSize) {
      const count = acc.count * comps;
      if (acc.componentType === 5126) return new Float32Array(bin.buffer, base, count);
      if (acc.componentType === 5123) return new Uint16Array(bin.buffer, base, count);
      if (acc.componentType === 5125) return new Uint32Array(bin.buffer, base, count);
      return new Uint8Array(bin.buffer, base, count);
    }
    const out = acc.componentType === 5126 ? new Float32Array(acc.count * comps) : new Uint32Array(acc.count * comps);
    const bdv = new DataView(bin.buffer, bin.byteOffset);
    for (let i = 0; i < acc.count; i++) {
      const row = (bv.byteOffset || 0) + (acc.byteOffset || 0) + i * stride;
      for (let c = 0; c < comps; c++) {
        const o = row + c * elemSize;
        if (acc.componentType === 5126) out[i * comps + c] = bdv.getFloat32(o, true);
        else if (acc.componentType === 5123) out[i * comps + c] = bdv.getUint16(o, true);
        else if (acc.componentType === 5125) out[i * comps + c] = bdv.getUint32(o, true);
        else out[i * comps + c] = bdv.getUint8(o);
      }
    }
    return out;
  }

  // Track which texture indices are emissive so we don't color-grade emissive glow maps
  const emissiveTexSet = new Set();
  for (const m of (gltf.materials || [])) {
    if (m.emissiveTexture !== undefined) emissiveTexSet.add(m.emissiveTexture.index);
  }

  const glTextures = [];
  for (let ti = 0; ti < (gltf.textures || []).length; ti++) {
    const t = gltf.textures[ti];
    const img = gltf.images[t.source];
    const bv = gltf.bufferViews[img.bufferView];
    const blob = new Blob([bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)], { type: img.mimeType || 'image/png' });
    const bmp = await createImageBitmap(blob);
    const src = emissiveTexSet.has(ti) ? bmp : gradeTextureBitmap(bmp, gradeMode);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    glTextures.push(tex);
  }

  const whiteTex = make1x1Tex(gl, [255, 255, 255, 255]);
  const blackTex = make1x1Tex(gl, [0, 0, 0, 255]);

  return { gltf, bin, readAcc, glTextures, whiteTex, blackTex };
}

function buildTexVao(gl, verts) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  // Stride = 17 floats: pos3(0), norm3(12), uv2(24), partId1(32), joints4(36), weights4(52)
  const stride = 17 * 4;
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 32);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, 36);
  gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, stride, 52);
  gl.bindVertexArray(null);
  return vao;
}

// =========================================================================
// 1. FULL glTF 2.0 SKINNED & ANIMATED HERO RIG (e.g. hero_zaku.glb)
// =========================================================================
export async function loadSkinnedGlb(gl, url, opts = {}) {
  const targetHeight = opts.targetHeight || 42.5;
  const detailLevel = opts.detailLevel ?? 0.65;
  const core = await parseGlbCore(gl, url, opts.gradeMode || null);
  const { gltf, readAcc, glTextures, whiteTex, blackTex } = core;
  const inspection = opts.bindId ? buildInspection(gl, core, opts.bindId, detailLevel) : null;

  const numNodes = gltf.nodes.length;
  const parentOf = new Int32Array(numNodes).fill(-1);
  gltf.nodes.forEach((n, i) => (n.children || []).forEach(c => parentOf[c] = i));

  const topo = [];
  const visited = new Uint8Array(numNodes);
  function visit(i) {
    if (visited[i]) return;
    if (parentOf[i] >= 0) visit(parentOf[i]);
    visited[i] = 1; topo.push(i);
  }
  for (let i = 0; i < numNodes; i++) visit(i);

  const baseLocal = gltf.nodes.map(n => ({
    mat: n.matrix ? new Float32Array(n.matrix) : null,
    t: n.translation ? [...n.translation] : [0, 0, 0],
    r: n.rotation ? [...n.rotation] : [0, 0, 0, 1],
    s: n.scale ? [...n.scale] : [1, 1, 1],
  }));
  const curLocalMats = Array.from({ length: numNodes }, () => new Float32Array(16));
  const worldMats = Array.from({ length: numNodes }, () => new Float32Array(16));

  const skin = gltf.skins[0];
  const ibms = readAcc(skin.inverseBindMatrices);
  const jointMats = new Float32Array(56 * 16);

  // Locate key semantic bone indices by name substring for procedural walking, waist aim & T-Pose!
  const findBone = (sub) => gltf.nodes.findIndex(n => (n.name || '').toLowerCase().includes(sub));
  const bones = {
    hips: findBone('hips'),
    spine: findBone('spine'),
    chest: findBone('chest'),
    upArmL: findBone('upper_arm.l'),
    loArmL: findBone('lower_arm.l'),
    upArmR: findBone('upper_arm.r'),
    loArmR: findBone('lower_arm.r'),
    upLegL: findBone('upper_leg.l'),
    loLegL: findBone('lower_leg.l'),
    footL: findBone('foot.l'),
    upLegR: findBone('upper_leg.r'),
    loLegR: findBone('lower_leg.r'),
    footR: findBone('foot.r'),
  };

  const anims = (gltf.animations || []).map(a => {
    let duration = 0;
    const channels = a.channels.map(ch => {
      const samp = a.samplers[ch.sampler];
      const times = readAcc(samp.input);
      const vals = readAcc(samp.output);
      if (times.length) duration = Math.max(duration, times[times.length - 1]);
      return { node: ch.target.node, path: ch.target.path, times, vals };
    });
    return { name: a.name, duration: Math.max(duration, 0.001), channels };
  });

  // Pre-sample upright standing pose (anim 0 = 00-POSE1) for lower-body Game Walk Skeleton Template!
  const lowerBoneSet = new Set([
    bones.hips, bones.upLegL, bones.loLegL, bones.footL, bones.upLegR, bones.loLegR, bones.footR,
  ].filter(i => i >= 0));
  const neutralLower = new Map();
  if (anims.length > 0) {
    const a0 = anims[0];
    for (const ch of a0.channels) {
      if (!lowerBoneSet.has(ch.node) || !ch.times.length) continue;
      let entry = neutralLower.get(ch.node);
      if (!entry) {
        const b = baseLocal[ch.node];
        entry = { t: [...b.t], r: [...b.r], s: [...b.s] };
        neutralLower.set(ch.node, entry);
      }
      if (ch.path === 'rotation') entry.r = [ch.vals[0], ch.vals[1], ch.vals[2], ch.vals[3]];
      else if (ch.path === 'translation') entry.t = [ch.vals[0], ch.vals[1], ch.vals[2]];
      else if (ch.path === 'scale') entry.s = [ch.vals[0], ch.vals[1], ch.vals[2]];
    }
  }

  function evalPose(animIdx, timeSec, overrides = null) {
    const trs = baseLocal.map(b => ({ mat: b.mat, t: [...b.t], r: [...b.r], s: [...b.s] }));
    if (animIdx >= 0 && anims[animIdx]) {
      const a = anims[animIdx];
      const t = a.duration > 0.05 ? (((timeSec % a.duration) + a.duration) % a.duration) : 0;
      for (const ch of a.channels) {
        const ts = ch.times;
        if (!ts.length) continue;
        let k = 0;
        while (k + 1 < ts.length && ts[k + 1] <= t) k++;
        const k1 = Math.min(k + 1, ts.length - 1);
        const span = ts[k1] - ts[k];
        const f = span > 1e-6 ? (t - ts[k]) / span : 0;
        const target = trs[ch.node];
        target.mat = null;
        if (ch.path === 'rotation') {
          const a0 = [ch.vals[k * 4], ch.vals[k * 4 + 1], ch.vals[k * 4 + 2], ch.vals[k * 4 + 3]];
          const b0 = [ch.vals[k1 * 4], ch.vals[k1 * 4 + 1], ch.vals[k1 * 4 + 2], ch.vals[k1 * 4 + 3]];
          target.r = slerpQuat(a0, b0, f);
        } else if (ch.path === 'translation') {
          for (let j = 0; j < 3; j++) target.t[j] = ch.vals[k * 3 + j] + (ch.vals[k1 * 3 + j] - ch.vals[k * 3 + j]) * f;
        } else if (ch.path === 'scale') {
          for (let j = 0; j < 3; j++) target.s[j] = ch.vals[k * 3 + j] + (ch.vals[k1 * 3 + j] - ch.vals[k * 3 + j]) * f;
        }
      }
    }

    // Unified Game Skeleton Template override:
    // Keeps the model's upper-body weapon posture (e.g. 02-MACHINEGUN / 04-HEATHAWK) while driving
    // lower-body legs & hips from clean upright 00-POSE1 + deterministic bipedal walk / aerial hover tuck!
    if (overrides) {
      const {
        waistYaw = 0, stridePhase = 0, walkBlend = 0, recoil = 0,
        useWalkTemplate = false, grounded = true, isBoosting = false,
        tPose = false,
      } = overrides;

      if (tPose) {
        // Textbook T-Pose verification:
        // 1. Stand legs straight at attention (reset hips/thighs/shins/feet to pure upright bind pose!)
        for (const legBone of [bones.hips, bones.upLegL, bones.loLegL, bones.footL, bones.upLegR, bones.loLegR, bones.footR]) {
          if (legBone >= 0) {
            trs[legBone].r = [...baseLocal[legBone].r];
            trs[legBone].t = [...baseLocal[legBone].t];
          }
        }
        // 2. Raise both arms straight out horizontally
        if (bones.upArmL >= 0) trs[bones.upArmL].r = mulQuat(axisAngleQuat(0, 0, 1,  1.18), trs[bones.upArmL].r);
        if (bones.upArmR >= 0) trs[bones.upArmR].r = mulQuat(axisAngleQuat(0, 0, 1, -1.18), trs[bones.upArmR].r);
        if (bones.loArmL >= 0) trs[bones.loArmL].r = [0, 0, 0, 1];
        if (bones.loArmR >= 0) trs[bones.loArmR].r = [0, 0, 0, 1];
        // 3. Hide detached weapon bones (joints >= 26 on Zaku: 120mm MG & Heat Hawk) so zero weapons float in mid-air!
        for (let j = 26; j < skin.joints.length; j++) {
          const jn = skin.joints[j];
          trs[jn].mat = null;
          trs[jn].s = [0, 0, 0];
        }
      } else if (useWalkTemplate) {
        // Reset hips & legs to clean upright standing neutral (eliminates frozen lunge-crouch legs!)
        for (const [nodeIdx, nTrs] of neutralLower.entries()) {
          trs[nodeIdx].mat = null;
          trs[nodeIdx].t = [...nTrs.t];
          trs[nodeIdx].r = [...nTrs.r];
          trs[nodeIdx].s = [...nTrs.s];
        }
        if (!grounded || isBoosting) {
          // Heroic Gundam aerial hover leg tuck
          if (bones.upLegR >= 0) trs[bones.upLegR].r = mulQuat(axisAngleQuat(1, 0, 0, -0.22), trs[bones.upLegR].r);
          if (bones.loLegR >= 0) trs[bones.loLegR].r = mulQuat(axisAngleQuat(1, 0, 0,  0.34), trs[bones.loLegR].r);
          if (bones.upLegL >= 0) trs[bones.upLegL].r = mulQuat(axisAngleQuat(1, 0, 0,  0.32), trs[bones.upLegL].r);
          if (bones.loLegL >= 0) trs[bones.loLegL].r = mulQuat(axisAngleQuat(1, 0, 0,  0.48), trs[bones.loLegL].r);
        } else if (walkBlend > 0.02) {
          const sn = Math.sin(stridePhase);
          const cs = Math.cos(stridePhase);
          const swingR = sn * 0.42 * walkBlend;
          const swingL = -sn * 0.42 * walkBlend;
          const kneeR = Math.max(0, cs) * 0.52 * walkBlend;
          const kneeL = Math.max(0, -cs) * 0.52 * walkBlend;
          if (bones.hips >= 0)   trs[bones.hips].r   = mulQuat(axisAngleQuat(0, 1, 0, -sn * 0.08 * walkBlend), trs[bones.hips].r);
          if (bones.upLegR >= 0) trs[bones.upLegR].r = mulQuat(axisAngleQuat(1, 0, 0, -swingR), trs[bones.upLegR].r);
          if (bones.upLegL >= 0) trs[bones.upLegL].r = mulQuat(axisAngleQuat(1, 0, 0, -swingL), trs[bones.upLegL].r);
          if (bones.loLegR >= 0) trs[bones.loLegR].r = mulQuat(axisAngleQuat(1, 0, 0,  kneeR), trs[bones.loLegR].r);
          if (bones.loLegL >= 0) trs[bones.loLegL].r = mulQuat(axisAngleQuat(1, 0, 0,  kneeL), trs[bones.loLegL].r);
          if (bones.footR >= 0)  trs[bones.footR].r  = mulQuat(axisAngleQuat(1, 0, 0,  swingR * 0.45 - kneeR * 0.45), trs[bones.footR].r);
          if (bones.footL >= 0)  trs[bones.footL].r  = mulQuat(axisAngleQuat(1, 0, 0,  swingL * 0.45 - kneeL * 0.45), trs[bones.footL].r);
        }
      }

      if (Math.abs(waistYaw) > 0.001) {
        if (bones.spine >= 0) trs[bones.spine].r = mulQuat(axisAngleQuat(0, 1, 0, waistYaw * 0.45), trs[bones.spine].r);
        if (bones.chest >= 0) trs[bones.chest].r = mulQuat(axisAngleQuat(0, 1, 0, waistYaw * 0.55), trs[bones.chest].r);
      }
      if (recoil > 0.005 && bones.chest >= 0) {
        trs[bones.chest].r = mulQuat(axisAngleQuat(1, 0, 0, -recoil * 0.14), trs[bones.chest].r);
      }
    }

    for (const i of topo) {
      const l = trs[i];
      if (l.mat) curLocalMats[i].set(l.mat);
      else trsToM4(l.t, l.r, l.s, curLocalMats[i]);
      if (parentOf[i] >= 0) mulM4(worldMats[parentOf[i]], curLocalMats[i], worldMats[i]);
      else worldMats[i].set(curLocalMats[i]);
    }
    const tmp = new Float32Array(16);
    for (let j = 0; j < skin.joints.length && j < 56; j++) {
      const jNode = skin.joints[j];
      const ibm = ibms.subarray(j * 16, j * 16 + 16);
      mulM4(worldMats[jNode], ibm, tmp);
      jointMats.set(tmp, j * 16);
    }
  }

  // Evaluate reference standing pose to normalize height & foot ground contact
  const refAnimIdx = opts.refAnimIdx ?? 0;
  evalPose(refAnimIdx < anims.length ? refAnimIdx : 0, 0);

  const parts = [];
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
  let nextPart = 1;
  let totalTris = 0;

  for (let ni = 0; ni < numNodes; ni++) {
    const n = gltf.nodes[ni];
    if (n.mesh === undefined) continue;
    const mesh = gltf.meshes[n.mesh];
    for (const pr of mesh.primitives) {
      const pos = readAcc(pr.attributes.POSITION);
      const nrm = pr.attributes.NORMAL !== undefined ? readAcc(pr.attributes.NORMAL) : null;
      const uv  = pr.attributes.TEXCOORD_0 !== undefined ? readAcc(pr.attributes.TEXCOORD_0) : null;
      const jnt = pr.attributes.JOINTS_0 !== undefined ? readAcc(pr.attributes.JOINTS_0) : null;
      const wgt = pr.attributes.WEIGHTS_0 !== undefined ? readAcc(pr.attributes.WEIGHTS_0) : null;
      const idx = pr.indices !== undefined ? readAcc(pr.indices) : null;
      const mat = pr.material !== undefined ? gltf.materials[pr.material] : null;
      const bcTexIdx = mat?.pbrMetallicRoughness?.baseColorTexture?.index;
      const emTexIdx = mat?.emissiveTexture?.index;
      const tex = bcTexIdx !== undefined ? glTextures[bcTexIdx] : whiteTex;
      const emTex = emTexIdx !== undefined ? glTextures[emTexIdx] : blackTex;

      // Connected components -> unique PartID per armor piece!
      const keyMap = new Map();
      const vRep = new Int32Array(pos.length / 3);
      let nextRep = 0;
      for (let i = 0; i < pos.length / 3; i++) {
        const k = Math.round(pos[i * 3] * 100) + ',' + Math.round(pos[i * 3 + 1] * 100) + ',' + Math.round(pos[i * 3 + 2] * 100);
        let id = keyMap.get(k);
        if (id === undefined) { id = nextRep++; keyMap.set(k, id); }
        vRep[i] = id;
      }
      const par = new Int32Array(nextRep).map((_, i) => i);
      const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
      const triCount = idx ? idx.length / 3 : pos.length / 9;
      for (let t = 0; t < triCount; t++) {
        const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
        const a = find(vRep[i0]), b = find(vRep[i1]), c = find(vRep[i2]);
        if (a !== b) par[a] = b;
        if (find(c) !== find(b)) par[find(c)] = find(b);
      }
      const rootToPart = new Map();

      const verts = new Float32Array(triCount * 3 * 17);
      let ptr = 0;
      for (let t = 0; t < triCount; t++) {
        const ids = [idx ? idx[t * 3] : t * 3, idx ? idx[t * 3 + 1] : t * 3 + 1, idx ? idx[t * 3 + 2] : t * 3 + 2];
        const root = find(vRep[ids[0]]);
        let pid = rootToPart.get(root);
        if (!pid) { pid = nextPart; nextPart = (nextPart % 240) + 1; rootToPart.set(root, pid); }
        for (const vi of ids) {
          const x = pos[vi * 3], y = pos[vi * 3 + 1], z = pos[vi * 3 + 2];
          // Measure skinned Y-up bounds
          let rx = 0, ry = 0, rz = 0;
          for (let k = 0; k < 4; k++) {
            const w = wgt ? wgt[vi * 4 + k] : (k === 0 ? 1 : 0);
            if (w <= 0) continue;
            const o = (jnt ? jnt[vi * 4 + k] : 0) * 16;
            rx += (jointMats[o] * x + jointMats[o + 4] * y + jointMats[o + 8] * z + jointMats[o + 12]) * w;
            ry += (jointMats[o + 1] * x + jointMats[o + 5] * y + jointMats[o + 9] * z + jointMats[o + 13]) * w;
            rz += (jointMats[o + 2] * x + jointMats[o + 6] * y + jointMats[o + 10] * z + jointMats[o + 14]) * w;
          }
          minX = Math.min(minX, rx); maxX = Math.max(maxX, rx);
          minY = Math.min(minY, ry); maxY = Math.max(maxY, ry);
          minZ = Math.min(minZ, rz); maxZ = Math.max(maxZ, rz);

          verts[ptr++] = x; verts[ptr++] = y; verts[ptr++] = z;
          verts[ptr++] = nrm ? nrm[vi * 3] : 0;
          verts[ptr++] = nrm ? nrm[vi * 3 + 1] : 1;
          verts[ptr++] = nrm ? nrm[vi * 3 + 2] : 0;
          verts[ptr++] = uv ? uv[vi * 2] : 0;
          verts[ptr++] = uv ? uv[vi * 2 + 1] : 0;
          verts[ptr++] = pid;
          verts[ptr++] = jnt ? jnt[vi * 4] : 0;   verts[ptr++] = jnt ? jnt[vi * 4 + 1] : 0;
          verts[ptr++] = jnt ? jnt[vi * 4 + 2] : 0; verts[ptr++] = jnt ? jnt[vi * 4 + 3] : 0;
          verts[ptr++] = wgt ? wgt[vi * 4] : 1;   verts[ptr++] = wgt ? wgt[vi * 4 + 1] : 0;
          verts[ptr++] = wgt ? wgt[vi * 4 + 2] : 0; verts[ptr++] = wgt ? wgt[vi * 4 + 3] : 0;
        }
      }
      totalTris += triCount;
      parts.push({
        vao: buildTexVao(gl, verts),
        count: triCount * 3,
        tex, emTex,
        baseColor: [1, 1, 1, 1],
        forceEmissive: 0,
      });
    }
  }

  const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
  const h = Math.max(0.001, maxY - minY);
  const scale = targetHeight / h;

  return {
    isTexMesh: true,
    isSkinned: true, inspection,
    parts,
    totalTris,
    jointMats,
    anims,
    evalPose,
    normOffset: [-cx, -minY, -cz],
    normScale: scale,
    detailLevel,
  };
}

// =========================================================================
// The four combat units share the reviewed rigid rest skeleton.
export async function loadCombatRig(gl,url,opts){
  const core=await parseGlbCore(gl,url,opts.gradeMode);
  const inspection=buildInspection(gl,core,opts.bindId,opts.detailLevel);
  const totalTris=Object.values(inspection.limbs).flatMap(m=>m.parts).reduce((n,p)=>n+p.count/3,0);
  return {inspection,totalTris};
}

import { components, bind, skeleton, skeletonFromConfig } from './bind.js';

export async function loadSdUnitRig(gl, code, opts = {}) {
  const glbUrl = `./assets/models/sd/${code}.glb?v=2.2`;
  const rigUrl = `./assets/models/sd/${code}.rig.json?v=2.2`;
  const [core, rigMeta] = await Promise.all([
    parseGlbCore(gl, glbUrl, null),
    fetch(rigUrl, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error(`Missing rig metadata ${rigUrl}: ${r.status}`);
      return r.json();
    }),
  ]);
  const { gltf, readAcc, glTextures, whiteTex, blackTex } = core;

  // Build full scene node hierarchy preserving exact local TRS and animation targets
  const rawNodes = gltf.nodes || [];
  const numNodes = rawNodes.length;
  const parentOf = new Int32Array(numNodes).fill(-1);
  for (let i = 0; i < numNodes; i++) {
    for (const c of (rawNodes[i].children || [])) parentOf[c] = i;
  }
  const topo = [];
  const visited = new Uint8Array(numNodes);
  function visit(i) {
    if (visited[i]) return;
    if (parentOf[i] >= 0) visit(parentOf[i]);
    visited[i] = 1;
    topo.push(i);
  }
  for (let i = 0; i < numNodes; i++) visit(i);

  const nodeByName = new Map();
  const nodeByLower = new Map();
  const nodes = [];
  let nextPartId = 1;
  let totalTris = 0;

  for (let i = 0; i < numNodes; i++) {
    const n = rawNodes[i];
    const name = (n.name || '').trim();
    if (name && !nodeByName.has(name)) nodeByName.set(name, i);
    if (name && !nodeByLower.has(name.toLowerCase())) nodeByLower.set(name.toLowerCase(), i);

    let meshObj = null;
    if (n.mesh !== undefined && gltf.meshes?.[n.mesh]) {
      const m = gltf.meshes[n.mesh];
      const partId = nextPartId;
      nextPartId = (nextPartId % 240) + 1;
      const parts = [];
      for (const pr of (m.primitives || [])) {
        const a = pr.attributes;
        if (a.POSITION === undefined) continue;
        const pos = readAcc(a.POSITION);
        const nrm = a.NORMAL !== undefined ? readAcc(a.NORMAL) : null;
        const uv = a.TEXCOORD_0 !== undefined ? readAcc(a.TEXCOORD_0) : null;
        const idx = pr.indices !== undefined ? readAcc(pr.indices) : null;
        const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(pos.length / 9);
        if (triCount === 0) continue;

        const data = new Float32Array(triCount * 3 * 17);
        let ptr = 0;
        for (let t = 0; t < triCount; t++) {
          const i0 = idx ? idx[t * 3 + 0] : t * 3 + 0;
          const i1 = idx ? idx[t * 3 + 1] : t * 3 + 1;
          const i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
          const corners = [i0, i1, i2];
          for (let c = 0; c < 3; c++) {
            const vi = corners[c];
            // glTF Y-up [x, y, z] -> engine Z-up [x, z, y]
            data[ptr++] = pos[vi * 3 + 0];
            data[ptr++] = pos[vi * 3 + 2];
            data[ptr++] = pos[vi * 3 + 1];
            if (nrm) {
              data[ptr++] = nrm[vi * 3 + 0];
              data[ptr++] = nrm[vi * 3 + 2];
              data[ptr++] = nrm[vi * 3 + 1];
            } else {
              data[ptr++] = 0; data[ptr++] = 0; data[ptr++] = 1;
            }
            data[ptr++] = uv ? uv[vi * 2 + 0] : 0;
            data[ptr++] = uv ? uv[vi * 2 + 1] : 0;
            data[ptr++] = partId;
            // Joints/weights unused for rigid animated hierarchy
            data[ptr++] = 0; data[ptr++] = 0; data[ptr++] = 0; data[ptr++] = 0;
            data[ptr++] = 1; data[ptr++] = 0; data[ptr++] = 0; data[ptr++] = 0;
          }
        }

        const mat = pr.material !== undefined ? (gltf.materials?.[pr.material] || {}) : {};
        const pbr = mat.pbrMetallicRoughness || {};
        const color = pbr.baseColorFactor ? pbr.baseColorFactor.slice(0, 3).map(linToSrgb) : [1, 1, 1];
        const em = mat.emissiveFactor || [0, 0, 0];
        const isEm = (em[0] > 0.15 || em[1] > 0.15 || em[2] > 0.15) || /^eye/i.test(m.name || '') || /^eye/i.test(name);
        totalTris += triCount;
        parts.push({
          vao: buildTexVao(gl, data),
          count: triCount * 3,
          tex: glTextures[pbr.baseColorTexture?.index] ?? whiteTex,
          emTex: glTextures[mat.emissiveTexture?.index] ?? blackTex,
          baseColor: [...color, 1],
          forceEmissive: isEm ? 1 : 0,
        });
      }
      if (parts.length > 0) {
        meshObj = { isTexMesh: true, isSkinned: false, parts, detailLevel: opts.detailLevel ?? 0 };
      }
    }

    nodes.push({
      name,
      parent: parentOf[i],
      children: n.children ? [...n.children] : [],
      baseT: n.translation ? [n.translation[0], n.translation[1], n.translation[2]] : [0, 0, 0],
      baseR: n.rotation ? [n.rotation[0], n.rotation[1], n.rotation[2], n.rotation[3]] : [0, 0, 0, 1],
      baseS: n.scale ? [n.scale[0], n.scale[1], n.scale[2]] : [1, 1, 1],
      mesh: meshObj,
    });
  }

  // Parse merged official animation clips into fast lookup map
  const clips = {};
  for (const a of (gltf.animations || [])) {
    let duration = 0;
    const channels = [];
    for (const ch of (a.channels || [])) {
      const samp = a.samplers[ch.sampler];
      const times = readAcc(samp.input);
      const vals = readAcc(samp.output);
      if (times.length) duration = Math.max(duration, times[times.length - 1]);
      channels.push({ node: ch.target.node, path: ch.target.path, times, vals });
    }
    clips[a.name] = { name: a.name, duration: Math.max(duration, 0.001), channels };
  }

  // Build descendant-expanded hidden masks for weapon slots 1, 2, 3
  const buildHideMask = (namesArr) => {
    const mask = new Uint8Array(numNodes);
    const hideLower = new Set((namesArr || []).map((s) => String(s).trim().toLowerCase()));
    if (hideLower.size === 0) return mask;
    function markSubtree(ni) {
      mask[ni] = 1;
      for (const c of nodes[ni].children) markSubtree(c);
    }
    for (let i = 0; i < numNodes; i++) {
      if (nodes[i].name && hideLower.has(nodes[i].name.toLowerCase())) markSubtree(i);
    }
    return mask;
  };
  const wp = rigMeta.weaponParts || {};
  const alwaysHide = Array.isArray(wp.alwaysHide) ? wp.alwaysHide : [];
  const hideSets = {
    slot1: buildHideMask([...(wp.slot1Hide || []), ...alwaysHide]),
    slot2: buildHideMask([...(wp.slot2Hide || []), ...alwaysHide]),
    slot3: buildHideMask([...(wp.slot3Hide || []), ...alwaysHide]),
    slot4: buildHideMask([...(wp.slot4Hide || wp.slot3Hide || []), ...alwaysHide]),
    funnel: (Array.isArray(wp.funnelHide) && wp.funnelHide.length)
      ? buildHideMask([...wp.funnelHide, ...alwaysHide])
      : null,
    fatum: (Array.isArray(wp.fatumHide) && wp.fatumHide.length)
      ? buildHideMask([...wp.fatumHide])
      : null,
  };

  const resolveNodeIdx = (nm) => {
    if (!nm) return -1;
    if (nodeByName.has(nm)) return nodeByName.get(nm);
    if (nodeByLower.has(nm.toLowerCase())) return nodeByLower.get(nm.toLowerCase());
    return -1;
  };
  const resolveIdxList = (arr, fallbackNm) => {
    const out = [];
    const seen = new Set();
    for (const nm of (Array.isArray(arr) ? arr : [])) {
      const idx = resolveNodeIdx(nm);
      if (idx >= 0 && !seen.has(idx)) { seen.add(idx); out.push(idx); }
    }
    if (out.length === 0 && fallbackNm) {
      const fb = resolveNodeIdx(fallbackNm);
      if (fb >= 0) out.push(fb);
    }
    return out;
  };
  const mn = rigMeta.muzzleNodes || {};
  const slot1List = resolveIdxList(mn.slot1List, mn.slot1);
  const slot2List = resolveIdxList(mn.slot2List, mn.slot2);
  const slot3List = resolveIdxList(mn.slot3List, mn.slot3);
  const slot4List = resolveIdxList(mn.slot4List, mn.slot4);
  const muzzleIdx = {
    slot1: slot1List[0] ?? resolveNodeIdx(mn.slot1),
    slot1List,
    slot2: slot2List[0] ?? resolveNodeIdx(mn.slot2),
    slot2List,
    slot3: slot3List[0] ?? resolveNodeIdx(mn.slot3),
    slot3List,
    slot4: slot4List[0] ?? resolveNodeIdx(mn.slot4),
    slot4List,
    saber: resolveNodeIdx(mn.saber),
    handR: resolveIdxList(['BipR03', 'R03_hand', 'R03-hand', 'R04-hand', 'Hammer_Grip', 'BZ_0'], null)[0] ?? -1,
  };
  const fatumRootIdx = (Array.isArray(wp.fatumHide) && wp.fatumHide[0]) ? resolveNodeIdx(wp.fatumHide[0]) : -1;

  const isBeamMelee = opts.isBeamMelee !== false;
  const sl = rigMeta.swordLights || {};
  const swordNodeIdxs = resolveIdxList(sl.nodes, null);
  const saberColor = Array.isArray(sl.color) && sl.color.length === 3 ? sl.color : (opts.meleeColor || [1.0, 0.36, 0.64]);
  const saberLen = Number(sl.length) > 0 ? Number(sl.length) : 8.4;
  const saberBladeMesh = (isBeamMelee && swordNodeIdxs.length > 0) ? createBeamBladeMesh(gl, saberLen, saberColor) : null;

  return {
    inspection: {
      isSd: true,
      isSdAnimated: true,
      isNonHumanoid: Boolean(rigMeta.isNonHumanoid),
      isBeamMelee,
      nodes,
      topo,
      clips,
      rigMeta,
      hideSets,
      muzzleIdx,
      fatumRootIdx,
      swordNodeIdxs,
      saberBladeMesh,
      saberColor,
      saberLen,
      projectiles: rigMeta.projectiles || {},
      beamColors: rigMeta.beamColors || {},
      meleeColor: saberColor,
      bones: {},
      limbs: {},
      gear: {},
    },
    totalTris: Math.round(totalTris),
  };
}

function buildDiamondPrismTris(rBase, rTip, lengthZ) {
  const ring = (r, z) => [[r, 0, z], [0, r, z], [-r, 0, z], [0, -r, z]];
  const b = ring(rBase, 0);
  const t = ring(rTip, lengthZ);
  const out = [];
  const pushTri = (p0, p1, p2) => {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
    const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    for (const p of [p0, p1, p2]) {
      out.push(p[0], p[1], p[2], nx, ny, nz, 0.5, 0.5, 239, 0, 0, 0, 0, 1, 0, 0, 0);
    }
  };
  for (let i = 0; i < 4; i++) {
    const ni = (i + 1) & 3;
    pushTri(b[i], b[ni], t[ni]);
    pushTri(b[i], t[ni], t[i]);
  }
  const apex = [0, 0, lengthZ * 1.12];
  for (let i = 0; i < 4; i++) {
    pushTri(t[i], t[(i + 1) & 3], apex);
  }
  return new Float32Array(out);
}

function createBeamBladeMesh(gl, lengthRaw, rgb) {
  const whiteTex = make1x1Tex(gl, [255, 255, 255, 255]);
  const blackTex = make1x1Tex(gl, [0, 0, 0, 255]);
  const coreData = buildDiamondPrismTris(0.24, 0.06, lengthRaw);
  const auraData = buildDiamondPrismTris(0.58, 0.11, lengthRaw);
  return {
    isTexMesh: true,
    isSkinned: false,
    detailLevel: 0,
    parts: [
      {
        vao: buildTexVao(gl, coreData),
        count: coreData.length / 17,
        tex: whiteTex,
        emTex: blackTex,
        baseColor: [1.0, 0.96, 1.0, 1.0],
        forceEmissive: 1,
      },
      {
        vao: buildTexVao(gl, auraData),
        count: auraData.length / 17,
        tex: whiteTex,
        emTex: blackTex,
        baseColor: [rgb[0], rgb[1], rgb[2], 1.0],
        forceEmissive: 1,
      },
    ],
  };
}

export async function loadSdFxMesh(gl, meshId) {
  const res = await fetch(`./assets/fx/sd/meshes/${meshId}.mesh.json`);
  if (!res.ok) throw new Error(`HTTP ${res.status} for FX mesh ${meshId}`);
  const data = await res.json();
  const v = data.v || [];
  const uv = data.uv || [];
  const idx = data.i || [];
  const col = data.c || [];
  const triCount = Math.floor(idx.length / 3);
  if (triCount === 0) throw new Error(`Empty FX mesh ${meshId}`);

  const verts = new Float32Array(triCount * 3 * 17);
  let ptr = 0;
  let cr = 0, cg = 0, cb = 0, cCount = 0;
  if (col.length >= 3) {
    for (let k = 0; k + 2 < col.length; k += 3) {
      cr += col[k]; cg += col[k + 1]; cb += col[k + 2]; cCount++;
    }
  }
  const tint = cCount > 0
    ? [Math.min(1, cr / cCount), Math.min(1, cg / cCount), Math.min(1, cb / cCount)]
    : [1, 1, 1];
  const isEnergy = meshId === '2096' || meshId === '2226' || meshId === '5188';

  for (let t = 0; t < triCount; t++) {
    const i0 = idx[t * 3 + 0], i1 = idx[t * 3 + 1], i2 = idx[t * 3 + 2];
    const p = [i0, i1, i2].map((vi) => [v[vi * 3 + 0], v[vi * 3 + 2], v[vi * 3 + 1]]);
    const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2];
    const bx = p[2][0] - p[0][0], by = p[2][1] - p[0][1], bz = p[2][2] - p[0][2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const is = [i0, i1, i2];
    for (let c = 0; c < 3; c++) {
      const vi = is[c];
      verts[ptr++] = p[c][0];
      verts[ptr++] = p[c][1];
      verts[ptr++] = p[c][2];
      verts[ptr++] = nx;
      verts[ptr++] = ny;
      verts[ptr++] = nz;
      verts[ptr++] = uv.length >= (vi + 1) * 2 ? uv[vi * 2 + 0] : 0;
      verts[ptr++] = uv.length >= (vi + 1) * 2 ? uv[vi * 2 + 1] : 0;
      verts[ptr++] = 240;
      verts[ptr++] = 0; verts[ptr++] = 0; verts[ptr++] = 0; verts[ptr++] = 0;
      verts[ptr++] = 1; verts[ptr++] = 0; verts[ptr++] = 0; verts[ptr++] = 0;
    }
  }

  let tex = make1x1Tex(gl, [255, 255, 255, 255]);
  const blackTex = make1x1Tex(gl, [0, 0, 0, 255]);
  if (data.tex) {
    try {
      const tr = await fetch(`./assets/fx/sd/tex/${data.tex}`);
      if (tr.ok) {
        const blob = await tr.blob();
        const bmp = await createImageBitmap(blob);
        tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      }
    } catch {}
  }

  return {
    isTexMesh: true,
    isSkinned: false,
    detailLevel: 0,
    parts: [{
      vao: buildTexVao(gl, verts),
      count: triCount * 3,
      tex,
      emTex: blackTex,
      baseColor: [tint[0], tint[1], tint[2], 1.0],
      forceEmissive: isEnergy ? 1 : 0,
    }],
  };
}


// Char's Blender export is already split and baked at the Zaku rest pivots.
// Keep the segmented thigh hoses on the same knee blend as the standard model.
function commanderParts(gltf,read){
  const parts=[];
  for(const mesh of gltf.meshes)for(const pr of mesh.primitives){
    const a=pr.attributes, pos=read(a.POSITION), n=read(a.NORMAL);
    const uv=a.TEXCOORD_0==null?null:read(a.TEXCOORD_0);
    const xyz=(array,i)=>[array[3*i],array[3*i+2],array[3*i+1]];
    const v=Array.from(read(pr.indices),i=>({
      p:xyz(pos,i),n:xyz(n,i),uv:uv?uv.subarray(i*2,i*2+2):[0,0]
    }));
    parts.push({name:mesh.name,id:parts.length,m:pr.material,v});
  }
  return parts;
}

function buildInspection(gl,core,id,detailLevel){
  const {gltf,readAcc,glTextures,whiteTex,blackTex}=core;
  const bones=id==='saber'?{}:skeleton(id==='char'?'zaku':id);
  const limbs={},gear={}, batches=new Map();
  const preSplit = id==='char'||id==='dom'||id==='kampfer'||id==='guncannon';
  const parts=preSplit?commanderParts(gltf,readAcc):bind(id,components(id,gltf,readAcc));

  for (const part of parts){
    const {name,m}=part;
    const key=name+'/'+m;
    if(!batches.has(key))batches.set(key,{name,m,data:[]});
    const {data}=batches.get(key);
    const pivot=bones[name]?.[1]??[0,0,0];
    for(const {p,n,uv} of part.v){
      // The two Zaku hoses bridge the knee. Armor stays rigid.
      const hose=id==='char'?name.startsWith('thigh')&&Math.abs(p[0])>5.35&&p[2]<15.9:id==='zaku'&&(part.id===17||part.id===20);
      const shinWeight=hose?Math.max(0,Math.min(1,(20.5-p[2])/8)):0;
      data.push(p[0]-pivot[0],p[1]-pivot[1],p[2]-pivot[2],...n,...uv,part.id+1,0,0,0,0,1-shinWeight,shinWeight,0,0);
    }
  }
  for(const {name,m,data} of batches.values()){
    const mat=gltf.materials[m],pbr=mat.pbrMetallicRoughness||{};
    const target=bones[name]?limbs:gear;
    const mesh=target[name]??={isTexMesh:true,isSkinned:false,parts:[],detailLevel,
      ironGun:id==='zaku'&&name==='gun'};
    const color=id==='saber'&&m===1?[1,.23,.68]:pbr.baseColorFactor?.slice(0,3).map(linToSrgb)??[1,1,1];
    mesh.parts.push({
      vao:buildTexVao(gl,new Float32Array(data)),count:data.length/17,
      tex:glTextures[pbr.baseColorTexture?.index]??whiteTex,
      emTex:glTextures[mat.emissiveTexture?.index]??blackTex,
      baseColor:[...color,1],forceEmissive:Number(mat.name==='Monoeye'||(id==='gm'&&m===3)||(id==='saber'&&m===1))
    });
  }
  if(id==='gundam')gear.gmShield={...gear.shield,gmShield:true};
  return {bones,limbs,gear};
}

// ======================== SD 3D STAGE GLB LOADER ========================
// Loads static flat C.E. stage GLBs (supporting interleaved byteStride accessors),
// strips ceilings/far skybox geometry, maps glTF Y-up into game Z-up [0..1536],
// and assigns aPartId=0 so unit black ink outlines stay crisp without dirtying the floor.
function _stageReadAccessor(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const compCount = acc.type === 'VEC3' ? 3 : acc.type === 'VEC2' ? 2 : acc.type === 'VEC4' ? 4 : 1;
  const compSize = acc.componentType === 5126 ? 4 : acc.componentType === 5125 ? 4 : acc.componentType === 5123 ? 2 : 1;
  const stride = bv.byteStride || (compCount * compSize);
  const base = bin.byteOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const dv = new DataView(bin.buffer, base);
  const count = acc.count;
  const out = (acc.componentType === 5125)
    ? new Uint32Array(count * compCount)
    : (acc.componentType === 5123)
      ? new Uint16Array(count * compCount)
      : new Float32Array(count * compCount);
  for (let i = 0; i < count; i++) {
    const rowOff = i * stride;
    for (let c = 0; c < compCount; c++) {
      const off = rowOff + c * compSize;
      if (acc.componentType === 5126) out[i * compCount + c] = dv.getFloat32(off, true);
      else if (acc.componentType === 5125) out[i * compCount + c] = dv.getUint32(off, true);
      else if (acc.componentType === 5123) out[i * compCount + c] = dv.getUint16(off, true);
      else out[i * compCount + c] = dv.getUint8(off);
    }
  }
  return out;
}

function _stageNodeLocalMat(n) {
  if (n.matrix && n.matrix.length === 16) return new Float32Array(n.matrix);
  const t = n.translation || [0, 0, 0];
  const r = n.rotation || [0, 0, 0, 1];
  const s = n.scale || [1, 1, 1];
  return trsToM4(t, r, s);
}

export async function loadSdStageGlb(gl, stageId) {
  const [metaRes, glbRes] = await Promise.all([
    fetch(`./assets/maps/sd/${stageId}.stage.json`),
    fetchModel(`./assets/maps/sd/${stageId}.glb`),
  ]);
  if (!metaRes.ok) throw new Error(`Missing stage meta ${stageId}: ${metaRes.status}`);
  const meta = await metaRes.json();
  const ab = glbRes instanceof ArrayBuffer ? glbRes : await glbRes.arrayBuffer();

  const dv = new DataView(ab);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(`Invalid stage GLB ${stageId}`);
  let off = 12;
  let gltf = null;
  let bin = null;
  while (off < ab.byteLength) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    off += 8;
    if (type === 0x4e4f534a) gltf = JSON.parse(new TextDecoder('utf-8').decode(new Uint8Array(ab, off, len)));
    else if (type === 0x004e4942) bin = new Uint8Array(ab, off, len);
    off += len;
  }
  if (!gltf || !bin) throw new Error(`Incomplete stage GLB ${stageId}`);

  const whiteTex = make1x1Tex(gl, [255, 255, 255, 255]);
  const blackTex = make1x1Tex(gl, [0, 0, 0, 255]);

  // Decode embedded textures with mipmaps for clean smooth stage floors & sand
  const glTextures = await Promise.all((gltf.images || []).map(async (im) => {
    try {
      const bv = gltf.bufferViews[im.bufferView];
      const bytes = new Uint8Array(bin.buffer, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength);
      const blob = new Blob([bytes], { type: im.mimeType || 'image/png' });
      const bmp = await createImageBitmap(blob);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      return tex;
    } catch {
      return whiteTex;
    }
  }));

  // Compute full hierarchy world matrices
  const nodes = gltf.nodes || [];
  const worldMats = new Array(nodes.length);
  const ident = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const visit = (ni, parent) => {
    const m = mulM4(parent, _stageNodeLocalMat(nodes[ni]));
    worldMats[ni] = m;
    for (const c of (nodes[ni].children || [])) visit(c, m);
  };
  for (const r of (gltf.scenes?.[0]?.nodes || [])) visit(r, ident);

  const scaleXY = meta.scaleXY ?? 0.25;
  const scaleZ = meta.scaleZ ?? 0.06;
  const floorY = meta.floorY ?? 0;
  const clipMinY = meta.clipMinY ?? -1e6;
  const clipMaxY = meta.clipMaxY ?? 1400;
  const clipXY = meta.clipXY ?? 3200;
  const MAP_CX = 768;
  const MAP_CY = 768;
  const materials = gltf.materials || [];
  const textures = gltf.textures || [];

  const opaqueBatches = new Map();
  const blendBatches = new Map();
  const waterBatches = new Map();
  const getOrCreateBatch = (map, matIdx) => {
    let batch = map.get(matIdx);
    if (!batch) {
      const mat = matIdx >= 0 ? materials[matIdx] : null;
      const pbr = mat?.pbrMetallicRoughness || {};
      const texIdx = pbr.baseColorTexture?.index;
      const imgIdx = texIdx != null ? textures[texIdx]?.source : null;
      const tex = (imgIdx != null && glTextures[imgIdx]) ? glTextures[imgIdx] : whiteTex;
      const bc = pbr.baseColorFactor || [1, 1, 1, 1];
      batch = {
        arr: [],
        tex,
        baseColor: [linToSrgb(bc[0]), linToSrgb(bc[1]), linToSrgb(bc[2]), bc[3] ?? 1],
      };
      map.set(matIdx, batch);
    }
    return batch;
  };

  for (let ni = 0; ni < nodes.length; ni++) {
    const n = nodes[ni];
    if (n.mesh == null || !worldMats[ni]) continue;
    const m = worldMats[ni];
    const mesh = gltf.meshes[n.mesh];
    const nodeName = n.name || mesh.name || '';
    const isPatchNode = /^Patch_/i.test(nodeName);
    const isWaterNodeName = /water/i.test(nodeName);

    for (const p of (mesh.primitives || [])) {
      if (p.attributes?.POSITION == null) continue;
      const matIdx = p.material ?? -1;
      const mat = matIdx >= 0 ? materials[matIdx] : null;
      const pbr = mat?.pbrMetallicRoughness || {};
      const alphaMode = mat?.alphaMode || 'OPAQUE';
      const bc = pbr.baseColorFactor || [1, 1, 1, 1];

      const isWater = stageId === 'onogoro' && (matIdx === 70 || isWaterNodeName);
      // Skip opaque-black BLEND shadow decals (e.g. colony_city mat[22]) that turn streets muddy/dirty
      if (!isWater && alphaMode === 'BLEND' && bc[0] < 0.08 && bc[1] < 0.08 && bc[2] < 0.08) continue;
      const isBlend = !isWater && alphaMode === 'BLEND';

      const targetMap = isWater ? waterBatches : (isBlend ? blendBatches : opaqueBatches);
      const batch = getOrCreateBatch(targetMap, matIdx);
      const arr = batch.arr;
      const pos = _stageReadAccessor(gltf, bin, p.attributes.POSITION);
      const nrm = p.attributes.NORMAL != null ? _stageReadAccessor(gltf, bin, p.attributes.NORMAL) : null;
      const uv = p.attributes.TEXCOORD_0 != null ? _stageReadAccessor(gltf, bin, p.attributes.TEXCOORD_0) : null;
      const col0Acc = p.attributes.COLOR_0 != null ? gltf.accessors[p.attributes.COLOR_0] : null;
      const col0 = col0Acc ? _stageReadAccessor(gltf, bin, p.attributes.COLOR_0) : null;
      const col0Stride = col0Acc ? (col0Acc.type === 'VEC4' ? 4 : 3) : 0;
      const idx = p.indices != null ? _stageReadAccessor(gltf, bin, p.indices) : null;
      const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(pos.length / 9);

      const xf = (x, y, z) => [
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
      ];
      const xfN = (nx, ny, nz) => {
        const wx = m[0] * nx + m[4] * ny + m[8] * nz;
        const wy = m[1] * nx + m[5] * ny + m[9] * nz;
        const wz = m[2] * nx + m[6] * ny + m[10] * nz;
        // Map glTF Y-up normal to minimap-aligned game Z-up (North -Z at top, South +Z at bottom)
        const gx = wx / scaleXY;
        const gy = wz / scaleXY;
        const gz = wy / scaleZ;
        const l = Math.hypot(gx, gy, gz) || 1;
        return [gx / l, gy / l, gz / l];
      };

      for (let t = 0; t < triCount; t++) {
        const i0 = idx ? idx[t * 3 + 0] : t * 3 + 0;
        const i1 = idx ? idx[t * 3 + 1] : t * 3 + 1;
        const i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
        const a = xf(pos[i0 * 3], pos[i0 * 3 + 1], pos[i0 * 3 + 2]);
        const b = xf(pos[i1 * 3], pos[i1 * 3 + 1], pos[i1 * 3 + 2]);
        const c = xf(pos[i2 * 3], pos[i2 * 3 + 1], pos[i2 * 3 + 2]);
        const cx = (a[0] + b[0] + c[0]) / 3;
        const cz = (a[2] + b[2] + c[2]) / 3;
        const minY = Math.min(a[1], b[1], c[1]);
        const maxY = Math.max(a[1], b[1], c[1]);
        if (Math.abs(cx) > clipXY || Math.abs(cz) > clipXY || minY < clipMinY || maxY > clipMaxY) continue;

        let fn = null;
        if (!nrm) {
          const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
          const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
          const wx = uy * vz - uz * vy, wy = uz * vx - ux * vz, wz = ux * vy - uy * vx;
          const gx = wx / scaleXY, gy = wz / scaleXY, gz = wy / scaleZ;
          const l = Math.hypot(gx, gy, gz) || 1;
          fn = [gx / l, gy / l, gz / l];
        }
        const pts = [a, b, c];
        const ids = [i0, i1, i2];
        for (let k = 0; k < 3; k++) {
          const pt = pts[k];
          const vi = ids[k];
          const nn = nrm ? xfN(nrm[vi * 3], nrm[vi * 3 + 1], nrm[vi * 3 + 2]) : fn;
          const gx = MAP_CX + pt[0] * scaleXY;
          const gy = MAP_CY + pt[2] * scaleXY;
          const gz = (pt[1] - floorY) * scaleZ;
          const u = uv ? uv[vi * 2] : 0;
          const v = uv ? uv[vi * 2 + 1] : 0;
          let vr = 1, vg = 1, vb = 1;
          if (col0) {
            const ci = vi * col0Stride;
            vr = 0.22 + 0.78 * linToSrgb(Math.max(0, Math.min(1, col0[ci])));
            vg = 0.22 + 0.78 * linToSrgb(Math.max(0, Math.min(1, col0[ci + 1])));
            vb = 0.22 + 0.78 * linToSrgb(Math.max(0, Math.min(1, col0[ci + 2])));
          }
          const isFloor = isPatchNode || (stageId === 'onogoro' && Math.abs(nn[2]) > 0.85);
          // aPartId = 0 disables unit ink heuristic on stage geometry; aWeights = (vertexColor.rgb, isFloor)
          arr.push(gx, gy, gz, nn[0], nn[1], nn[2], u, v, 0, 0, 0, 0, 0, vr, vg, vb, isFloor ? 1 : 0);
        }
      }
    }
  }

  const toParts = (map) => {
    const out = [];
    for (const batch of map.values()) {
      if (batch.arr.length === 0) continue;
      out.push({
        vao: buildTexVao(gl, new Float32Array(batch.arr)),
        count: batch.arr.length / 17,
        tex: batch.tex,
        emTex: blackTex,
        baseColor: batch.baseColor,
        forceEmissive: 0,
      });
    }
    return out;
  };
  const opaqueParts = toParts(opaqueBatches);
  const blendParts = toParts(blendBatches);
  const waterParts = toParts(waterBatches);
  const styleId = stageId === 'colony_city' ? 1 : stageId === 'african_desert' ? 2 : stageId === 'onogoro' ? 3 : 0;

  return {
    mesh: { isTexMesh: true, isSkinned: false, isStage: true, stageStyle: styleId, detailLevel: 0, parts: opaqueParts },
    blendMesh: blendParts.length ? { isTexMesh: true, isSkinned: false, isStageBlend: true, stageStyle: styleId, detailLevel: 0, parts: blendParts } : null,
    waterMesh: waterParts.length ? { isTexMesh: true, isSkinned: false, isStageWater: true, stageStyle: styleId, detailLevel: 0, parts: waterParts } : null,
    staticColliders: [{ colliders: meta.colliders || [] }],
    playableBounds: meta.playableBounds || { minX: 180, maxX: 1356, minY: 180, maxY: 1356 },
    spawnPos: meta.spawnPos || { x: MAP_CX, y: MAP_CY },
    waterZones: meta.waterZones || [],
    waterFloorZ: meta.waterFloorZ ?? 0,
    terrainGrid: meta.terrainGrid || null,
    meta,
  };
}

