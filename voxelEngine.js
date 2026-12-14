/**
 * Minecraft Perfect Shape Generator — Voxelization Engine (v3)
 *
 * Supports up to 256x256x256 dimensions with high-performance scanline polygon
 * rasterization, slice caching, 2D/3D primitives, Polygon Domes (spherical &
 * Gothic arch), and Multi-Style Pyramids (standard, stepped, truncated).
 */

(function (global) {
  'use strict';

  const MAX_DIM = 256;

  const SHAPES = {
    // Classic 2D
    circle:    { id: 'circle',    name: 'Circle',       category: '2d',      is3D: false, extrudable: false, rotatable: false, defaultDims: { w: 17, h: 1,  d: 17 } },
    oval:      { id: 'oval',      name: 'Oval',         category: '2d',      is3D: false, extrudable: false, rotatable: false, defaultDims: { w: 23, h: 1,  d: 15 } },

    // Polygons & Custom (2D + 3D Extrusion via Height)
    triangle:  { id: 'triangle',  name: 'Triangle',     category: 'polygon', is3D: false, extrudable: true,  rotatable: true,  defaultDims: { w: 21, h: 1,  d: 19 } },
    rectangle: { id: 'rectangle', name: 'Square',       category: 'polygon', is3D: false, extrudable: true,  rotatable: true,  defaultDims: { w: 19, h: 1,  d: 19 } },
    pentagon:  { id: 'pentagon',  name: 'Pentagon',     category: 'polygon', is3D: false, extrudable: true,  rotatable: true,  defaultDims: { w: 21, h: 1,  d: 21 } },
    hexagon:   { id: 'hexagon',   name: 'Hexagon',      category: 'polygon', is3D: false, extrudable: true,  rotatable: true,  defaultDims: { w: 21, h: 1,  d: 21 } },
    octagon:   { id: 'octagon',   name: 'Octagon',      category: 'polygon', is3D: false, extrudable: true,  rotatable: true,  defaultDims: { w: 21, h: 1,  d: 21 } },
    star:      { id: 'star',      name: 'Star',         category: 'polygon', is3D: false, extrudable: true,  rotatable: true,  defaultDims: { w: 25, h: 1,  d: 25 } },
    heart:     { id: 'heart',     name: 'Heart',        category: 'polygon', is3D: false, extrudable: true,  rotatable: true,  defaultDims: { w: 23, h: 1,  d: 21 } },

    // Classic & Polygonal 3D Solids
    sphere:    { id: 'sphere',    name: 'Sphere',       category: '3d',      is3D: true,  extrudable: false, rotatable: false, defaultDims: { w: 17, h: 17, d: 17 } },
    dome:      { id: 'dome',      name: 'Dome',         category: '3d',      is3D: true,  extrudable: false, rotatable: false, defaultDims: { w: 19, h: 10, d: 19 } },
    polydome:  { id: 'polydome',  name: 'Polygon Dome', category: '3d',      is3D: true,  extrudable: false, rotatable: true,  defaultDims: { w: 21, h: 12, d: 21 } },
    pyramid:   { id: 'pyramid',   name: 'Pyramid',      category: '3d',      is3D: true,  extrudable: false, rotatable: true,  defaultDims: { w: 21, h: 12, d: 21 } },
    torus:     { id: 'torus',     name: 'Torus',        category: '3d',      is3D: true,  extrudable: false, rotatable: false, defaultDims: { w: 23, h: 7,  d: 23 } },
    cylinder:  { id: 'cylinder',  name: 'Cylinder',     category: '3d',      is3D: true,  extrudable: false, rotatable: false, defaultDims: { w: 15, h: 12, d: 15 } },
    cone:      { id: 'cone',      name: 'Cone',         category: '3d',      is3D: true,  extrudable: false, rotatable: false, defaultDims: { w: 17, h: 14, d: 17 } },
  };

  function effectiveRadius(diameter) {
    if (diameter <= 1) return 0.5;
    if (diameter === 2) return 1.0;
    return diameter / 2 - 0.12;
  }

  function cleanTrig(v) {
    return Math.abs(v) < 1e-12 ? 0 : v;
  }

  /**
   * Bresenham line rasterizer on a 2D Uint8Array(W * D) grid.
   * Canonicalizes endpoint ordering (top-to-bottom) so mirrored edges
   * step identically and stay 100% symmetrical.
   */
  function drawBresenhamLine(grid, W, D, x0, z0, x1, z1) {
    let ix0 = Math.round(x0);
    let iz0 = Math.round(z0);
    let ix1 = Math.round(x1);
    let iz1 = Math.round(z1);

    if (iz0 > iz1 || (iz0 === iz1 && ix0 > ix1)) {
      const tx = ix0; ix0 = ix1; ix1 = tx;
      const tz = iz0; iz0 = iz1; iz1 = tz;
    }

    const dx = Math.abs(ix1 - ix0);
    const dz = Math.abs(iz1 - iz0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sz = iz0 < iz1 ? 1 : -1;
    let err = dx - dz;

    while (true) {
      if (ix0 >= 0 && ix0 < W && iz0 >= 0 && iz0 < D) {
        grid[iz0 * W + ix0] = 1;
      }
      if (ix0 === ix1 && iz0 === iz1) break;
      const e2 = 2 * err;
      if (e2 > -dz) {
        err -= dz;
        ix0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        iz0 += sz;
      }
    }
  }

  /**
   * Rotates a list of centered vertices by angleDeg and shifts to grid coords (cx, cz).
   */
  function rotateAndPlaceVerts(centeredVerts, angleDeg, cx, cz) {
    const rad = (angleDeg * Math.PI) / 180;
    const cos = cleanTrig(Math.cos(rad));
    const sin = cleanTrig(Math.sin(rad));
    return centeredVerts.map((v) => ({
      x: cx + v.x * cos - v.z * sin,
      z: cz + v.x * sin + v.z * cos,
    }));
  }

  /**
   * Fast scanline polygon rasterizer + Bresenham edge pass.
   * Orders of magnitude faster than per-pixel point-in-polygon at 256x256.
   */
  function rasterizePolygon2D(W, D, verts) {
    const grid = new Uint8Array(W * D);
    const n = verts.length;
    if (n === 0) return grid;

    let minZ = D - 1;
    let maxZ = 0;
    for (let i = 0; i < n; i++) {
      const z = verts[i].z;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    const zStart = Math.max(0, Math.floor(minZ));
    const zEnd = Math.min(D - 1, Math.ceil(maxZ));
    const nodes = [];

    // 1. Scanline interior fill
    for (let z = zStart; z <= zEnd; z++) {
      nodes.length = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const zi = verts[i].z;
        const zj = verts[j].z;
        if ((zi <= z && zj > z) || (zj <= z && zi > z)) {
          const xi = verts[i].x;
          const xj = verts[j].x;
          nodes.push(xi + ((z - zi) * (xj - xi)) / (zj - zi));
        }
      }

      if (nodes.length >= 2) {
        // Insertion sort for small node lists
        for (let i = 1; i < nodes.length; i++) {
          const key = nodes[i];
          let k = i - 1;
          while (k >= 0 && nodes[k] > key) {
            nodes[k + 1] = nodes[k];
            k--;
          }
          nodes[k + 1] = key;
        }

        const rowOff = z * W;
        for (let i = 0; i < nodes.length - 1; i += 2) {
          const x0 = Math.max(0, Math.ceil(nodes[i] - 1e-9));
          const x1 = Math.min(W - 1, Math.floor(nodes[i + 1] + 1e-9));
          for (let x = x0; x <= x1; x++) {
            grid[rowOff + x] = 1;
          }
        }
      }
    }

    // 2. Crisp Bresenham edges (guarantees gap-free tips and symmetrical angled lines)
    for (let i = 0; i < n; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % n];
      drawBresenhamLine(grid, W, D, a.x, a.z, b.x, b.z);
    }

    return grid;
  }

  /**
   * Generates centered vertices for a regular polygon or square/rectangle
   * scaled by (scaleX, scaleZ) within bounding half-extents (halfW, halfD).
   */
  function getBaseFootprintVerts(baseShape, halfW, halfD) {
    if (baseShape === 'square' || baseShape === 'rectangle') {
      return [
        { x: -halfW, z: -halfD },
        { x:  halfW, z: -halfD },
        { x:  halfW, z:  halfD },
        { x: -halfW, z:  halfD },
      ];
    }

    if (baseShape === 'triangle') {
      // Equilateral triangle inscribed cleanly in halfW x halfD
      const maxSideFromW = halfW * 2;
      const maxSideFromD = (halfD * 2) / (Math.sqrt(3) / 2);
      const side = Math.min(maxSideFromW, maxSideFromD);
      const hb = side / 2;
      const triH = side * (Math.sqrt(3) / 2);
      // Center around centroid (1/3 from base, 2/3 from apex) so tapering converges smoothly
      return [
        { x: 0,   z: -triH * (2 / 3) },
        { x: hb,  z:  triH * (1 / 3) },
        { x: -hb, z:  triH * (1 / 3) },
      ];
    }

    const sides =
      baseShape === 'pentagon' ? 5 :
      baseShape === 'hexagon' ? 6 :
      baseShape === 'octagon' ? 8 : 4;

    const baseAngle = baseShape === 'octagon' ? -Math.PI / 2 + Math.PI / 8 : -Math.PI / 2;
    const raw = [];
    let maxAbsX = 0;
    let maxAbsZ = 0;
    for (let i = 0; i < sides; i++) {
      const a = baseAngle + (i * 2 * Math.PI) / sides;
      const vx = Math.cos(a);
      const vz = Math.sin(a);
      raw.push({ x: vx, z: vz });
      if (Math.abs(vx) > maxAbsX) maxAbsX = Math.abs(vx);
      if (Math.abs(vz) > maxAbsZ) maxAbsZ = Math.abs(vz);
    }

    const sx = halfW / (maxAbsX || 1);
    const sz = halfD / (maxAbsZ || 1);
    return raw.map((v) => ({ x: v.x * sx, z: v.z * sz }));
  }

  /**
   * 4-connected BFS hollowing for a 2D slice (W * D).
   */
  function applyHollow2D(filled, W, D, thickness) {
    const total = W * D;
    const dist = new Int16Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    for (let z = 0; z < D; z++) {
      const row = z * W;
      for (let x = 0; x < W; x++) {
        const i = row + x;
        if (!filled[i]) continue;

        if (
          x === 0 || !filled[i - 1] ||
          x === W - 1 || !filled[i + 1] ||
          z === 0 || !filled[i - W] ||
          z === D - 1 || !filled[i + W]
        ) {
          dist[i] = 1;
          queue[tail++] = i;
        }
      }
    }

    if (thickness > 1) {
      while (head < tail) {
        const cur = queue[head++];
        const curDist = dist[cur];
        if (curDist >= thickness) continue;

        const z = Math.floor(cur / W);
        const x = cur - z * W;
        const nextDist = curDist + 1;

        if (x > 0 && filled[cur - 1] && dist[cur - 1] === 0) {
          dist[cur - 1] = nextDist;
          queue[tail++] = cur - 1;
        }
        if (x < W - 1 && filled[cur + 1] && dist[cur + 1] === 0) {
          dist[cur + 1] = nextDist;
          queue[tail++] = cur + 1;
        }
        if (z > 0 && filled[cur - W] && dist[cur - W] === 0) {
          dist[cur - W] = nextDist;
          queue[tail++] = cur - W;
        }
        if (z < D - 1 && filled[cur + W] && dist[cur + W] === 0) {
          dist[cur + W] = nextDist;
          queue[tail++] = cur + W;
        }
      }
    }

    const out = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
      if (dist[i] > 0 && dist[i] <= thickness) {
        out[i] = 1;
      }
    }
    return out;
  }

  /**
   * Builds the 2D filled slice for any 2D, extruded polygon, or cylinder shape.
   */
  function build2DSlice(params, W, D) {
    const shapeId = params.shape;
    const cx = (W - 1) / 2;
    const cz = (D - 1) / 2;
    const rx = effectiveRadius(W);
    const rz = effectiveRadius(D);
    const rot = Number(params.rotation || 0);

    if (shapeId === 'circle' || shapeId === 'oval' || shapeId === 'cylinder') {
      const grid = new Uint8Array(W * D);
      for (let z = 0; z < D; z++) {
        const dz = (z - cz) / rz;
        const dz2 = dz * dz;
        const row = z * W;
        for (let x = 0; x < W; x++) {
          const dx = (x - cx) / rx;
          if (dx * dx + dz2 <= 1.0) {
            grid[row + x] = 1;
          }
        }
      }
      return grid;
    }

    if (shapeId === 'triangle') {
      const mode = params.triangleType || 'equilateral';
      let halfBase = (W - 1) / 2;
      let triH = D - 1;

      if (mode === 'equilateral') {
        const maxSideFromW = W - 1;
        const maxSideFromD = (D - 1) / (Math.sqrt(3) / 2);
        const side = Math.min(maxSideFromW, maxSideFromD);
        halfBase = side / 2;
        triH = side * (Math.sqrt(3) / 2);
      }

      const topZ = -triH / 2;
      const botZ = triH / 2;
      const centered = [
        { x: 0, z: topZ },
        { x: halfBase, z: botZ },
        { x: -halfBase, z: botZ },
      ];
      const verts = rotateAndPlaceVerts(centered, rot, cx, cz);
      return rasterizePolygon2D(W, D, verts);
    }

    if (shapeId === 'rectangle') {
      const halfW = (W - 1) / 2;
      const halfD = (D - 1) / 2;
      const maxCorner = Math.floor(Math.min(W, D) / 2);
      const cornerR = Math.max(0, Math.min(maxCorner, Number(params.cornerRadius || 0)));
      const cornerStyle = params.cornerStyle || 'rounded';

      const rad = (-rot * Math.PI) / 180;
      const cos = cleanTrig(Math.cos(rad));
      const sin = cleanTrig(Math.sin(rad));

      const grid = new Uint8Array(W * D);
      const eps = 0.05;
      for (let z = 0; z < D; z++) {
        const dz = z - cz;
        const row = z * W;
        for (let x = 0; x < W; x++) {
          const dx = x - cx;
          const lx = Math.abs(dx * cos - dz * sin);
          const lz = Math.abs(dx * sin + dz * cos);

          if (lx <= halfW + eps && lz <= halfD + eps) {
            if (cornerR > 0) {
              const innerW = Math.max(0, halfW - cornerR);
              const innerD = Math.max(0, halfD - cornerR);
              if (lx > innerW && lz > innerD) {
                const cxOff = lx - innerW;
                const czOff = lz - innerD;
                if (cornerStyle === 'chamfer') {
                  if (cxOff + czOff <= cornerR + 0.15) {
                    grid[row + x] = 1;
                  }
                } else {
                  if (cxOff * cxOff + czOff * czOff <= (cornerR + 0.15) * (cornerR + 0.15)) {
                    grid[row + x] = 1;
                  }
                }
              } else {
                grid[row + x] = 1;
              }
            } else {
              grid[row + x] = 1;
            }
          }
        }
      }
      return grid;
    }

    if (shapeId === 'pentagon' || shapeId === 'hexagon' || shapeId === 'octagon') {
      const centered = getBaseFootprintVerts(shapeId, (W - 1) / 2, (D - 1) / 2);
      const verts = rotateAndPlaceVerts(centered, rot, cx, cz);
      return rasterizePolygon2D(W, D, verts);
    }

    if (shapeId === 'star') {
      const points = Math.max(3, Math.min(8, Math.round(params.starPoints || 5)));
      const innerRatio = Math.max(0.15, Math.min(0.85, Number(params.starInnerRatio || 0.42)));
      const halfW = (W - 1) / 2;
      const halfD = (D - 1) / 2;
      const totalVerts = points * 2;
      const baseAngle = -Math.PI / 2;

      const centered = [];
      for (let i = 0; i < totalVerts; i++) {
        const a = baseAngle + (i * Math.PI) / points;
        const r = i % 2 === 0 ? 1.0 : innerRatio;
        centered.push({
          x: Math.cos(a) * r * halfW,
          z: Math.sin(a) * r * halfD,
        });
      }
      const verts = rotateAndPlaceVerts(centered, rot, cx, cz);
      return rasterizePolygon2D(W, D, verts);
    }

    if (shapeId === 'heart') {
      const grid = new Uint8Array(W * D);
      const rad = (-rot * Math.PI) / 180;
      const cos = cleanTrig(Math.cos(rad));
      const sin = cleanTrig(Math.sin(rad));

      const spanX = 1.16;
      const yMin = -1.02;
      const yMax = 1.28;
      const yMid = (yMin + yMax) / 2;
      const spanY = (yMax - yMin) / 2;

      const halfW = Math.max(0.5, (W - 1) / 2);
      const halfD = Math.max(0.5, (D - 1) / 2);

      for (let z = 0; z < D; z++) {
        const dz = z - cz;
        const row = z * W;
        for (let x = 0; x < W; x++) {
          const dx = x - cx;
          const lx = dx * cos - dz * sin;
          const lz = dx * sin + dz * cos;

          const hx = (lx / halfW) * spanX;
          const hy = (-lz / halfD) * spanY + yMid;

          const a = hx * hx + hy * hy - 1;
          if (a * a * a - hx * hx * hy * hy * hy <= 0) {
            grid[row + x] = 1;
          }
        }
      }
      return grid;
    }

    return new Uint8Array(W * D);
  }

  /**
   * Builds a tapered 3D polygonal solid (Polygon Dome or Pyramid).
   * Uses fast scanline rasterization per unique scale level + watertight 3D hollowing
   * with an open base at Y=0 and sealed sloped walls/steps/roof.
   */
  function generateTaperedPoly3D(params, W, H, D, hollow, thickness, centerXs, centerZs) {
    const shapeDef = SHAPES[params.shape];
    const baseShape = params.baseShape || (params.shape === 'pyramid' ? 'square' : 'octagon');
    const rot = Number(params.rotation || 0);
    const cx = (W - 1) / 2;
    const cz = (D - 1) / 2;
    const halfW = (W - 1) / 2;
    const halfD = (D - 1) / 2;

    // Precompute scale factor s(y) in [0, 1] for each layer y = 0..H-1
    const scales = new Float64Array(H);

    if (params.shape === 'polydome') {
      const profile = params.domeProfile || 'spherical'; // 'spherical' | 'gothic'
      const domeH = Math.max(0.5, H - 0.12);
      for (let y = 0; y < H; y++) {
        if (H === 1) {
          scales[y] = 1.0;
        } else if (profile === 'gothic') {
          // Equilateral Gothic ogive arch: rises steeper than spherical & meets at a pointed peak
          const u = y / (H - 1);
          const s = Math.max(0, Math.sqrt(Math.max(0, 4 - 3 * u * u)) - 1);
          scales[y] = s;
        } else {
          // Smooth spherical/elliptical curve
          const u = (y + 0.35) / domeH;
          scales[y] = u >= 1 ? 0 : Math.sqrt(Math.max(0, 1 - u * u));
        }
      }
    } else {
      // Pyramid variants: 'standard' | 'step' | 'truncated'
      const style = params.pyramidStyle || 'standard';
      if (style === 'step') {
        const steps = Math.max(3, Math.min(16, Math.round(params.pyramidSteps || 5)));
        for (let y = 0; y < H; y++) {
          const tier = Math.min(steps - 1, Math.floor((y * steps) / H));
          scales[y] = 1 - tier / steps;
        }
      } else if (style === 'truncated') {
        const topRatio = Math.max(0.1, Math.min(0.8, Number(params.topRatio || 0.35)));
        for (let y = 0; y < H; y++) {
          const t = H === 1 ? 0 : y / (H - 1);
          scales[y] = 1 - t * (1 - topRatio);
        }
      } else {
        // Standard sloped pyramid: linear taper to apex
        for (let y = 0; y < H; y++) {
          const t = H === 1 ? 0 : y / (H - 1);
          scales[y] = Math.max(0, 1 - t);
        }
      }
    }

    // Precompute base unit vertices once
    const baseVerts = getBaseFootprintVerts(baseShape, halfW, halfD);

    // Rasterize solid 2D slice for a given scale (cached by quantized scale key for Step Pyramids!)
    const solidByKey = new Map();
    const getSolidForLayer = (y) => {
      if (y < 0 || y >= H) return null;
      const s = scales[y];
      const key = s.toFixed(6);
      if (solidByKey.has(key)) return solidByKey.get(key);

      let slice;
      // Handle exact apex (very small scale): place clean symmetrical center block(s)
      const scaledHalfW = halfW * s;
      const scaledHalfD = halfD * s;
      if (scaledHalfW < 0.55 && scaledHalfD < 0.55) {
        slice = new Uint8Array(W * D);
        for (const cxIdx of centerXs) {
          for (const czIdx of centerZs) {
            slice[czIdx * W + cxIdx] = 1;
          }
        }
      } else if (baseShape === 'square' && rot % 90 === 0) {
        // Ultra-fast axis-aligned rectangle/square fill (perfectly symmetric for odd & even)
        slice = new Uint8Array(W * D);
        const effHalfW = rot % 180 === 0 ? scaledHalfW : scaledHalfD;
        const effHalfD = rot % 180 === 0 ? scaledHalfD : scaledHalfW;
        const x0 = Math.max(0, Math.round(cx - effHalfW));
        const x1 = Math.min(W - 1, Math.round(cx + effHalfW));
        const z0 = Math.max(0, Math.round(cz - effHalfD));
        const z1 = Math.min(D - 1, Math.round(cz + effHalfD));
        for (let z = z0; z <= z1; z++) {
          const row = z * W;
          for (let x = x0; x <= x1; x++) {
            slice[row + x] = 1;
          }
        }
      } else {
        const scaledVerts = baseVerts.map((v) => ({ x: v.x * s, z: v.z * s }));
        const placed = rotateAndPlaceVerts(scaledVerts, rot, cx, cz);
        slice = rasterizePolygon2D(W, D, placed);
      }

      // Limit cache size only for huge grids with many distinct scales
      if (solidByKey.size > 40 && W * D > 16384) {
        const firstKey = solidByKey.keys().next().value;
        solidByKey.delete(firstKey);
      }
      solidByKey.set(key, slice);
      return slice;
    };

    // Build final (filled or watertight hollow) slice for layer y
    const computeFinalLayer = (y) => {
      const solid = getSolidForLayer(y);
      if (!hollow) return solid;

      // 1. Horizontal 2D hollow walls of thickness `thickness`
      const wall2D = applyHollow2D(solid, W, D, thickness);

      // 2. Vertical ceiling/step closure: any solid voxel exposed within `thickness`
      //    layers above (y + thickness >= H or !solid(y + thickness)) is kept so
      //    stepped terraces, dome roofs, and shallow pyramid slopes have zero gaps!
      const aboveY = y + thickness;
      if (aboveY >= H) {
        return solid;
      }

      const aboveSolid = getSolidForLayer(aboveY);
      const out = new Uint8Array(wall2D);
      for (let i = 0; i < out.length; i++) {
        if (solid[i] && !aboveSolid[i]) {
          out[i] = 1;
        }
      }
      return out;
    };

    // Compute per-layer counts and total blocks
    const layerCounts = new Int32Array(H);
    let totalBlocks = 0;

    // Store all slices in memory if volume <= 1.2M bytes; otherwise cache on demand
    const storeAll = W * D * H <= 1200000;
    const allLayers = storeAll ? new Array(H) : null;

    // For Step Pyramid, identical adjacent layers share the same count unless near step transition
    for (let y = 0; y < H; y++) {
      const layer = computeFinalLayer(y);
      let cnt = 0;
      for (let i = 0; i < layer.length; i++) {
        if (layer[i]) cnt++;
      }
      layerCounts[y] = cnt;
      totalBlocks += cnt;
      if (storeAll) allLayers[y] = layer;
    }

    const finalCache = new Map();
    const getLayer = (y) => {
      if (y < 0 || y >= H) return null;
      if (storeAll) return allLayers[y];
      if (finalCache.has(y)) return finalCache.get(y);
      const layer = computeFinalLayer(y);
      if (finalCache.size > 16) {
        const firstKey = finalCache.keys().next().value;
        finalCache.delete(firstKey);
      }
      finalCache.set(y, layer);
      return layer;
    };

    return {
      shape: shapeDef.id,
      shapeName: shapeDef.name,
      category: shapeDef.category,
      is3D: true,
      extrudable: false,
      rotatable: true,
      width: W,
      height: H,
      depth: D,
      hollow,
      thickness,
      layerCounts,
      totalBlocks,
      centerXs,
      centerZs,
      getLayer,
      get(x, y, z) {
        if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
        const slice = getLayer(y);
        return slice ? slice[z * W + x] : 0;
      },
    };
  }

  /**
   * Analytical solid test for curved 3D shapes (Sphere, Dome, Torus, Cone).
   */
  function createSolid3DPredicate(shapeId, W, H, D) {
    const cx = (W - 1) / 2;
    const cy = (H - 1) / 2;
    const cz = (D - 1) / 2;
    const rx = effectiveRadius(W);
    const ry = effectiveRadius(H);
    const rz = effectiveRadius(D);

    if (shapeId === 'sphere') {
      const invRx = 1 / rx;
      const invRy = 1 / ry;
      const invRz = 1 / rz;
      return (x, y, z) => {
        const dx = (x - cx) * invRx;
        const dy = (y - cy) * invRy;
        const dz = (z - cz) * invRz;
        return dx * dx + dy * dy + dz * dz <= 1.0;
      };
    }

    if (shapeId === 'dome') {
      const invRx = 1 / rx;
      const invRz = 1 / rz;
      const invDomeRy = 1 / Math.max(0.5, H - 0.12);
      return (x, y, z) => {
        const dx = (x - cx) * invRx;
        const dy = (y + 0.35) * invDomeRy;
        const dz = (z - cz) * invRz;
        return dx * dx + dy * dy + dz * dz <= 1.0;
      };
    }

    if (shapeId === 'cone') {
      const invLayerRx = new Float64Array(H);
      const invLayerRz = new Float64Array(H);
      for (let y = 0; y < H; y++) {
        const t = H === 1 ? 0 : y / (H - 1);
        const lRx = y === H - 1 ? (W % 2 === 0 ? 0.85 : 0.55) : Math.max(0.5, rx * (1 - t) + t * 0.55);
        const lRz = y === H - 1 ? (D % 2 === 0 ? 0.85 : 0.55) : Math.max(0.5, rz * (1 - t) + t * 0.55);
        invLayerRx[y] = 1 / lRx;
        invLayerRz[y] = 1 / lRz;
      }
      return (x, y, z) => {
        const dx = (x - cx) * invLayerRx[y];
        const dz = (z - cz) * invLayerRz[y];
        return dx * dx + dz * dz <= 1.0;
      };
    }

    if (shapeId === 'torus') {
      const tubeR = Math.max(0.6, Math.min(ry, Math.min(rx, rz) * 0.48));
      const majorRx = Math.max(0.5, rx - tubeR);
      const majorRz = Math.max(0.5, rz - tubeR);
      const invRy = 1 / Math.max(0.5, ry);
      const invTubeR = 1 / tubeR;
      const invMajorRx = 1 / majorRx;
      const invMajorRz = 1 / majorRz;

      return (x, y, z) => {
        const dy = (y - cy) * invRy;
        const dy2 = dy * dy;
        if (dy2 > 1.0) return false;
        const xOff = x - cx;
        const zOff = z - cz;
        const angle = Math.atan2(zOff * invMajorRz, xOff * invMajorRx);
        const dx = xOff - majorRx * Math.cos(angle);
        const dz = zOff - majorRz * Math.sin(angle);
        const dr2 = (dx * dx + dz * dz) * invTubeR * invTubeR;
        return dr2 + dy2 <= 1.0;
      };
    }

    return () => false;
  }

  /**
   * Full 3D BFS hollowing for moderate-sized curved 3D volumes (W*H*D <= 550,000).
   */
  function applyHollow3DExact(filled, W, H, D, thickness, shapeId) {
    const total = W * H * D;
    const dist = new Int16Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const idx = (x, y, z) => (y * D + z) * W + x;
    const openBottom = shapeId === 'dome' || shapeId === 'cone';

    for (let y = 0; y < H; y++) {
      for (let z = 0; z < D; z++) {
        for (let x = 0; x < W; x++) {
          const i = idx(x, y, z);
          if (!filled[i]) continue;

          const isBoundary =
            x === 0 || !filled[idx(x - 1, y, z)] ||
            x === W - 1 || !filled[idx(x + 1, y, z)] ||
            z === 0 || !filled[idx(x, y, z - 1)] ||
            z === D - 1 || !filled[idx(x, y, z + 1)] ||
            (y === H - 1 || !filled[idx(x, y + 1, z)]) ||
            (!openBottom && (y === 0 || !filled[idx(x, y - 1, z)])) ||
            (openBottom && y > 0 && !filled[idx(x, y - 1, z)]);

          if (isBoundary) {
            dist[i] = 1;
            queue[tail++] = i;
          }
        }
      }
    }

    if (thickness > 1) {
      const planeSize = W * D;
      while (head < tail) {
        const cur = queue[head++];
        const curDist = dist[cur];
        if (curDist >= thickness) continue;

        const y = Math.floor(cur / planeSize);
        const rem = cur - y * planeSize;
        const z = Math.floor(rem / W);
        const x = rem - z * W;
        const nextDist = curDist + 1;

        const tryPush = (nx, ny, nz) => {
          const ni = idx(nx, ny, nz);
          if (filled[ni] && dist[ni] === 0) {
            dist[ni] = nextDist;
            queue[tail++] = ni;
          }
        };

        if (x > 0) tryPush(x - 1, y, z);
        if (x < W - 1) tryPush(x + 1, y, z);
        if (z > 0) tryPush(x, y, z - 1);
        if (z < D - 1) tryPush(x, y, z + 1);
        if (y > 0) tryPush(x, y - 1, z);
        if (y < H - 1) tryPush(x, y + 1, z);
      }
    }

    const result = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
      if (dist[i] > 0 && dist[i] <= thickness) {
        result[i] = 1;
      }
    }
    return result;
  }

  /**
   * Generates a VoxelModel for any shape up to 256x256x256.
   */
  function generateShape(params) {
    const shapeDef = SHAPES[params.shape] || SHAPES.circle;
    const W = Math.max(1, Math.min(MAX_DIM, Math.round(params.width)));
    const allowHeight = shapeDef.is3D || shapeDef.extrudable;
    const H = allowHeight ? Math.max(1, Math.min(MAX_DIM, Math.round(params.height || 1))) : 1;
    const D = shapeDef.id === 'circle' ? W : Math.max(1, Math.min(MAX_DIM, Math.round(params.depth)));
    const hollow = Boolean(params.hollow);
    const thickness = Math.max(1, Math.min(32, Math.round(params.thickness || 1)));

    const centerXs = W % 2 === 1 ? [Math.floor(W / 2)] : [W / 2 - 1, W / 2];
    const centerZs = D % 2 === 1 ? [Math.floor(D / 2)] : [D / 2 - 1, D / 2];
    const effectiveIs3D = H > 1 || shapeDef.is3D;

    // Tapered 3D Polygonal Solids: Polygon Dome & Pyramid
    if (shapeDef.id === 'polydome' || shapeDef.id === 'pyramid') {
      return generateTaperedPoly3D(params, W, H, D, hollow, thickness, centerXs, centerZs);
    }

    // Uniform 2D & Extruded Shapes (Circle, Oval, Polygons, Star, Heart, Cylinder)
    const isUniformExtrusion = !shapeDef.is3D || shapeDef.id === 'cylinder';
    if (isUniformExtrusion) {
      let slice = build2DSlice(params, W, D);
      if (hollow) {
        slice = applyHollow2D(slice, W, D, thickness);
      }

      let sliceCount = 0;
      for (let i = 0; i < slice.length; i++) {
        if (slice[i]) sliceCount++;
      }

      const layerCounts = new Int32Array(H);
      layerCounts.fill(sliceCount);

      return {
        shape: shapeDef.id,
        shapeName: shapeDef.name,
        category: shapeDef.category,
        is3D: effectiveIs3D,
        extrudable: shapeDef.extrudable,
        rotatable: shapeDef.rotatable,
        width: W,
        height: H,
        depth: D,
        hollow,
        thickness,
        layerCounts,
        totalBlocks: sliceCount * H,
        centerXs,
        centerZs,
        getLayer(y) {
          if (y < 0 || y >= H) return null;
          return slice;
        },
        get(x, y, z) {
          if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
          return slice[z * W + x];
        },
      };
    }

    // Curved 3D Solids: Sphere, Dome, Torus, Cone
    const solidFn = createSolid3DPredicate(shapeDef.id, W, H, D);
    const totalCells = W * H * D;

    if (totalCells <= 550000) {
      const filled = new Uint8Array(totalCells);
      for (let y = 0; y < H; y++) {
        const yOff = y * D * W;
        for (let z = 0; z < D; z++) {
          const rowOff = yOff + z * W;
          for (let x = 0; x < W; x++) {
            if (solidFn(x, y, z)) filled[rowOff + x] = 1;
          }
        }
      }

      const voxels = hollow
        ? applyHollow3DExact(filled, W, H, D, thickness, shapeDef.id)
        : filled;

      const layerCounts = new Int32Array(H);
      let totalBlocks = 0;
      const plane = W * D;
      for (let y = 0; y < H; y++) {
        let count = 0;
        const off = y * plane;
        for (let i = 0; i < plane; i++) {
          if (voxels[off + i]) count++;
        }
        layerCounts[y] = count;
        totalBlocks += count;
      }

      return {
        shape: shapeDef.id,
        shapeName: shapeDef.name,
        category: shapeDef.category,
        is3D: true,
        extrudable: false,
        rotatable: false,
        width: W,
        height: H,
        depth: D,
        hollow,
        thickness,
        layerCounts,
        totalBlocks,
        centerXs,
        centerZs,
        getLayer(y) {
          if (y < 0 || y >= H) return null;
          const start = y * plane;
          return voxels.subarray(start, start + plane);
        },
        get(x, y, z) {
          if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
          return voxels[(y * D + z) * W + x];
        },
      };
    }

    // Large curved 3D volumes (> 550,000 voxels, up to 256^3)
    const openBottom = shapeDef.id === 'dome' || shapeDef.id === 'cone';
    const t = thickness;

    const isVoxelActive = (x, y, z) => {
      if (!solidFn(x, y, z)) return false;
      if (!hollow) return true;

      if (
        x - t < 0 || !solidFn(x - t, y, z) ||
        x + t >= W || !solidFn(x + t, y, z) ||
        z - t < 0 || !solidFn(x, y, z - t) ||
        z + t >= D || !solidFn(x, y, z + t) ||
        y + t >= H || !solidFn(x, y + t, z)
      ) {
        return true;
      }

      if (openBottom) {
        if (y - t >= 0 && !solidFn(x, y - t, z)) return true;
      } else {
        if (y - t < 0 || !solidFn(x, y - t, z)) return true;
      }

      return false;
    };

    const layerCounts = new Int32Array(H);
    const halfW = Math.ceil(W / 2);
    const halfD = Math.ceil(D / 2);
    const oddW = W % 2 === 1;
    const oddD = D % 2 === 1;
    const ySym = shapeDef.id === 'sphere' || shapeDef.id === 'torus';
    const yLimit = ySym ? Math.ceil(H / 2) : H;

    let totalBlocks = 0;
    for (let y = 0; y < yLimit; y++) {
      let count = 0;
      for (let z = 0; z < halfD; z++) {
        const zWeight = oddD && z === halfD - 1 ? 1 : 2;
        for (let x = 0; x < halfW; x++) {
          if (isVoxelActive(x, y, z)) {
            const xWeight = oddW && x === halfW - 1 ? 1 : 2;
            count += xWeight * zWeight;
          }
        }
      }
      layerCounts[y] = count;
      totalBlocks += count;

      if (ySym) {
        const mirrorY = H - 1 - y;
        if (mirrorY !== y) {
          layerCounts[mirrorY] = count;
          totalBlocks += count;
        }
      }
    }

    const sliceCache = new Map();
    const getLayer = (y) => {
      if (y < 0 || y >= H) return null;
      if (sliceCache.has(y)) return sliceCache.get(y);

      const slice = new Uint8Array(W * D);
      for (let z = 0; z < halfD; z++) {
        const mz = D - 1 - z;
        const row = z * W;
        const mRow = mz * W;
        for (let x = 0; x < halfW; x++) {
          if (isVoxelActive(x, y, z)) {
            const mx = W - 1 - x;
            slice[row + x] = 1;
            slice[row + mx] = 1;
            slice[mRow + x] = 1;
            slice[mRow + mx] = 1;
          }
        }
      }

      if (sliceCache.size > 16) {
        const firstKey = sliceCache.keys().next().value;
        sliceCache.delete(firstKey);
      }
      sliceCache.set(y, slice);
      return slice;
    };

    return {
      shape: shapeDef.id,
      shapeName: shapeDef.name,
      category: shapeDef.category,
      is3D: true,
      extrudable: false,
      rotatable: false,
      width: W,
      height: H,
      depth: D,
      hollow,
      thickness,
      layerCounts,
      totalBlocks,
      centerXs,
      centerZs,
      getLayer,
      get(x, y, z) {
        if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
        const slice = getLayer(y);
        return slice ? slice[z * W + x] : 0;
      },
    };
  }

  /**
   * Formats a block count into Minecraft stacks (64) and Shulker Boxes (1,728).
   */
  function formatStacks(totalBlocks) {
    const SHULKER_SIZE = 1728;
    const STACK_SIZE = 64;

    const shulkers = Math.floor(totalBlocks / SHULKER_SIZE);
    const remAfterShulkers = totalBlocks % SHULKER_SIZE;
    const stacks = Math.floor(remAfterShulkers / STACK_SIZE);
    const blocks = remAfterShulkers % STACK_SIZE;

    const totalStacks = Math.floor(totalBlocks / STACK_SIZE);
    const remBlocks = totalBlocks % STACK_SIZE;

    const parts = [];
    if (shulkers > 0) {
      parts.push(`${shulkers.toLocaleString()} ${shulkers === 1 ? 'Shulker' : 'Shulkers'}`);
    }
    if (stacks > 0 || shulkers > 0) {
      parts.push(`${stacks} ${stacks === 1 ? 'Stack' : 'Stacks'}`);
    }
    if (blocks > 0 || parts.length === 0) {
      parts.push(`${blocks} ${blocks === 1 ? 'Block' : 'Blocks'}`);
    }

    return {
      shulkers,
      stacks,
      blocks,
      totalStacks,
      remBlocks,
      summary: parts.join(' + '),
      stacksOnly:
        totalStacks > 0
          ? remBlocks > 0
            ? `${totalStacks.toLocaleString()}×64 + ${remBlocks}`
            : `${totalStacks.toLocaleString()}×64`
          : `${remBlocks} blocks`,
    };
  }

  global.VoxelEngine = {
    MAX_DIM,
    SHAPES,
    generateShape,
    formatStacks,
  };
})(window);
