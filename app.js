/**
 * Minecraft Perfect Shape Generator — Interactive UI & Optimized 256x256 Canvas Renderer
 */

(function () {
  'use strict';

  const { MAX_DIM, SHAPES, generateShape, formatStacks } = window.VoxelEngine;

  // Material palettes for Minecraft-style beveled blocks (with pre-parsed RGB for fast ImageData)
  const MATERIALS = {
    emerald: {
      base: '#10b981', light: '#6ee7b7', dark: '#047857', inner: '#34d399', dot: '#10b981',
      rgb: [16, 185, 129],
    },
    stone: {
      base: '#64748b', light: '#cbd5e1', dark: '#334155', inner: '#94a3b8', dot: '#94a3b8',
      rgb: [100, 116, 139],
    },
    prismarine: {
      base: '#0891b2', light: '#67e8f9', dark: '#155e75', inner: '#22d3ee', dot: '#06b6d4',
      rgb: [8, 145, 178],
    },
    amethyst: {
      base: '#9333ea', light: '#d8b4fe', dark: '#581c87', inner: '#c084fc', dot: '#a855f7',
      rgb: [147, 51, 234],
    },
    copper: {
      base: '#ea580c', light: '#fdba74', dark: '#9a3412', inner: '#fb923c', dot: '#f97316',
      rgb: [234, 88, 12],
    },
    gold: {
      base: '#ca8a04', light: '#fef08a', dark: '#854d0e', inner: '#facc15', dot: '#eab308',
      rgb: [202, 138, 4],
    },
  };

  // Application state
  const state = {
    shape: 'sphere',
    width: 17,
    height: 17,
    depth: 17,
    lockAspect: true,
    aspectRatio: { w: 17, h: 17, d: 17 },
    hollow: true,
    thickness: 1,
    activeLayer: 0,

    // New shape-specific options
    rotation: 0,
    triangleType: 'equilateral', // 'equilateral' | 'isosceles'
    cornerRadius: 0,
    cornerStyle: 'rounded', // 'rounded' | 'chamfer'
    starPoints: 5,
    starInnerRatio: 0.42,
    baseShape: 'octagon', // 'triangle' | 'square' | 'pentagon' | 'hexagon' | 'octagon'
    domeProfile: 'spherical', // 'spherical' | 'gothic'
    pyramidStyle: 'standard', // 'standard' | 'step' | 'truncated'
    pyramidSteps: 5,
    topRatio: 0.35,

    showGhost: true,
    showAxes: true,
    showRulers: true,
    material: 'emerald',
    mode: 'mark', // 'mark' | 'pan'
    spaceHeld: false,

    // Viewport camera
    cellSize: 28,
    baseCellSize: 28,
    panX: 0,
    panY: 0,

    // Interactive state
    hoverCell: null, // { x, z }
    isPanning: false,
    panStart: { x: 0, y: 0, panX: 0, panY: 0 },
    isPainting: false,
    paintTargetValue: true,

    // Current generated VoxelModel
    model: null,
    modelVersion: 0,

    // Set of "x,y,z" keys marked as placed
    placedBlocks: new Set(),
    placedVersion: 0,
  };

  // Offscreen bitmap cache for ultra-fast zoomed-out 256x256 rendering
  const layerBitmap = {
    canvas: document.createElement('canvas'),
    ctx: null,
    key: '',
  };
  layerBitmap.ctx = layerBitmap.canvas.getContext('2d');

  // DOM references
  const dom = {
    shapeButtons: document.querySelectorAll('.shape-btn'),
    shapeDimBadge: document.getElementById('shape-dim-badge'),
    lockAspectBtn: document.getElementById('lock-aspect-btn'),

    ctrlWidth: document.getElementById('ctrl-width'),
    ctrlHeight: document.getElementById('ctrl-height'),
    ctrlDepth: document.getElementById('ctrl-depth'),
    ctrlThickness: document.getElementById('ctrl-thickness'),

    inputWidth: document.getElementById('input-width'),
    sliderWidth: document.getElementById('slider-width'),
    inputHeight: document.getElementById('input-height'),
    sliderHeight: document.getElementById('slider-height'),
    inputDepth: document.getElementById('input-depth'),
    sliderDepth: document.getElementById('slider-depth'),
    inputThickness: document.getElementById('input-thickness'),
    sliderThickness: document.getElementById('slider-thickness'),

    btnHollow: document.getElementById('btn-hollow'),
    btnFilled: document.getElementById('btn-filled'),

    // Shape options
    sectionShapeOptions: document.getElementById('section-shape-options'),
    btnResetRotation: document.getElementById('btn-reset-rotation'),
    ctrlRotation: document.getElementById('ctrl-rotation'),
    inputRotation: document.getElementById('input-rotation'),
    sliderRotation: document.getElementById('slider-rotation'),
    angleChips: document.querySelectorAll('.angle-chip'),

    ctrlTriangleType: document.getElementById('ctrl-triangle-type'),
    btnTriEquilateral: document.getElementById('btn-tri-equilateral'),
    btnTriIsosceles: document.getElementById('btn-tri-isosceles'),

    ctrlCornerRadius: document.getElementById('ctrl-corner-radius'),
    inputCornerRadius: document.getElementById('input-corner-radius'),
    sliderCornerRadius: document.getElementById('slider-corner-radius'),
    ctrlCornerStyle: document.getElementById('ctrl-corner-style'),
    btnCornerRounded: document.getElementById('btn-corner-rounded'),
    btnCornerChamfer: document.getElementById('btn-corner-chamfer'),

    ctrlStarPoints: document.getElementById('ctrl-star-points'),
    inputStarPoints: document.getElementById('input-star-points'),
    starPointPills: document.querySelectorAll('.point-pill'),
    ctrlStarRatio: document.getElementById('ctrl-star-ratio'),
    inputStarRatio: document.getElementById('input-star-ratio'),
    sliderStarRatio: document.getElementById('slider-star-ratio'),

    // Polygon Dome & Pyramid options
    ctrlBaseShape: document.getElementById('ctrl-base-shape'),
    baseShapeLabel: document.getElementById('base-shape-label'),
    baseShapePills: document.querySelectorAll('.base-pill'),

    ctrlDomeProfile: document.getElementById('ctrl-dome-profile'),
    btnDomeSpherical: document.getElementById('btn-dome-spherical'),
    btnDomeGothic: document.getElementById('btn-dome-gothic'),

    ctrlPyramidStyle: document.getElementById('ctrl-pyramid-style'),
    btnPyrStandard: document.getElementById('btn-pyr-standard'),
    btnPyrStep: document.getElementById('btn-pyr-step'),
    btnPyrTruncated: document.getElementById('btn-pyr-truncated'),

    ctrlPyramidSteps: document.getElementById('ctrl-pyramid-steps'),
    inputPyramidSteps: document.getElementById('input-pyramid-steps'),
    sliderPyramidSteps: document.getElementById('slider-pyramid-steps'),

    ctrlTopRatio: document.getElementById('ctrl-top-ratio'),
    inputTopRatio: document.getElementById('input-top-ratio'),
    sliderTopRatio: document.getElementById('slider-top-ratio'),

    ghostToggleRow: document.getElementById('ghost-toggle-row'),
    toggleGhost: document.getElementById('toggle-ghost'),
    toggleAxes: document.getElementById('toggle-axes'),
    toggleRulers: document.getElementById('toggle-rulers'),
    swatches: document.querySelectorAll('.swatch'),

    btnExportLayer: document.getElementById('btn-export-layer'),
    btnExportFull: document.getElementById('btn-export-full'),

    statTotal: document.getElementById('stat-total'),
    statDims: document.getElementById('stat-dims'),
    statLayerBlocks: document.getElementById('stat-layer-blocks'),
    statLayerPlaced: document.getElementById('stat-layer-placed'),
    statStacks: document.getElementById('stat-stacks'),
    statStacksDetail: document.getElementById('stat-stacks-detail'),
    statProgressPct: document.getElementById('stat-progress-pct'),
    statProgressBar: document.getElementById('stat-progress-bar'),
    btnClearLayer: document.getElementById('btn-clear-layer'),
    btnClearAll: document.getElementById('btn-clear-all'),

    canvasStage: document.getElementById('canvas-stage'),
    canvas: document.getElementById('grid-canvas'),
    elevationCard: document.getElementById('elevation-card'),
    elevationCanvas: document.getElementById('elevation-canvas'),
    legendGhost: document.getElementById('legend-ghost'),

    toolMark: document.getElementById('tool-mark'),
    toolPan: document.getElementById('tool-pan'),
    btnZoomOut: document.getElementById('btn-zoom-out'),
    btnZoomIn: document.getElementById('btn-zoom-in'),
    btnResetView: document.getElementById('btn-reset-view'),
    zoomReadout: document.getElementById('zoom-readout'),
    coordText: document.getElementById('coord-text'),

    layerBar: document.getElementById('layer-bar'),
    layerReadout: document.getElementById('layer-readout'),
    sliderLayer: document.getElementById('slider-layer'),
    btnLayerDown: document.getElementById('btn-layer-down'),
    btnLayerUp: document.getElementById('btn-layer-up'),

    toast: document.getElementById('toast'),
  };

  const ctx = dom.canvas.getContext('2d');
  const elevCtx = dom.elevationCanvas.getContext('2d');

  let rafRenderId = null;
  function scheduleRender() {
    if (rafRenderId !== null) return;
    rafRenderId = requestAnimationFrame(() => {
      rafRenderId = null;
      render();
    });
  }

  // =========================================================================
  // Initialization
  // =========================================================================
  function init() {
    bindEvents();
    resizeCanvas();
    selectShape('sphere', false);
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function blockKey(x, y, z) {
    return `${x},${y},${z}`;
  }

  let toastTimer = null;
  function showToast(msg) {
    dom.toast.textContent = msg;
    dom.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.remove('show');
    }, 2200);
  }

  // =========================================================================
  // Shape & Dimension Logic
  // =========================================================================
  function selectShape(shapeId, resetMarks = true) {
    const def = SHAPES[shapeId];
    if (!def) return;

    state.shape = shapeId;
    state.width = def.defaultDims.w;
    state.height = def.defaultDims.h;
    state.depth = def.defaultDims.d;
    state.aspectRatio = { w: state.width, h: state.height, d: state.depth };
    state.activeLayer =
      shapeId === 'polydome' || shapeId === 'pyramid' || shapeId === 'dome' || shapeId === 'cone'
        ? 0
        : def.is3D
        ? Math.floor(state.height / 2)
        : 0;
    state.rotation = 0;

    if (shapeId === 'polydome') {
      state.baseShape = 'octagon';
    } else if (shapeId === 'pyramid') {
      state.baseShape = 'square';
    }

    if (resetMarks) {
      state.placedBlocks.clear();
      state.placedVersion++;
    }

    dom.shapeButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.shape === shapeId);
    });

    updateContextualControls();
    syncDimensionInputs();
    rebuildModel(true);
  }

  function updateContextualControls() {
    const def = SHAPES[state.shape];
    const has3D = def.is3D || state.height > 1;
    const allowHeight = def.is3D || def.extrudable;

    dom.shapeDimBadge.textContent = has3D ? '3D' : def.extrudable ? '2D / 3D' : '2D';
    dom.ctrlHeight.classList.toggle('disabled', !allowHeight);
    dom.ctrlDepth.classList.toggle('disabled', state.shape === 'circle');

    dom.ghostToggleRow.classList.toggle('disabled', !has3D);
    dom.legendGhost.classList.toggle('hidden', !has3D);
    dom.elevationCard.classList.toggle('hidden', !has3D);
    dom.layerBar.classList.toggle('is-2d', !has3D);

    // Shape-specific options panel
    const showRot = Boolean(def.rotatable);
    const showTri = state.shape === 'triangle';
    const showRect = state.shape === 'rectangle';
    const showStar = state.shape === 'star';
    const showPolyDome = state.shape === 'polydome';
    const showPyramid = state.shape === 'pyramid';
    const showBase = showPolyDome || showPyramid;
    const showAnyOption = showRot || showTri || showRect || showStar || showBase;

    dom.sectionShapeOptions.classList.toggle('hidden', !showAnyOption);
    dom.ctrlRotation.classList.toggle('hidden', !showRot);
    dom.btnResetRotation.classList.toggle('hidden', !showRot);

    dom.ctrlTriangleType.classList.toggle('hidden', !showTri);
    dom.ctrlCornerRadius.classList.toggle('hidden', !showRect);
    dom.ctrlCornerStyle.classList.toggle('hidden', !showRect);
    dom.ctrlStarPoints.classList.toggle('hidden', !showStar);
    dom.ctrlStarRatio.classList.toggle('hidden', !showStar);

    dom.ctrlBaseShape.classList.toggle('hidden', !showBase);
    dom.ctrlDomeProfile.classList.toggle('hidden', !showPolyDome);
    dom.ctrlPyramidStyle.classList.toggle('hidden', !showPyramid);
    dom.ctrlPyramidSteps.classList.toggle('hidden', !(showPyramid && state.pyramidStyle === 'step'));
    dom.ctrlTopRatio.classList.toggle('hidden', !(showPyramid && state.pyramidStyle === 'truncated'));

    // Sync Base Footprint pills & label
    const BASE_LABELS = {
      triangle: 'Triangle',
      square: 'Square / Rect',
      pentagon: 'Pentagon',
      hexagon: 'Hexagon',
      octagon: 'Octagon',
    };
    dom.baseShapeLabel.textContent = BASE_LABELS[state.baseShape] || 'Octagon';
    dom.baseShapePills.forEach((p) => {
      p.classList.toggle('active', p.dataset.base === state.baseShape);
    });

    // Sync Polygon Dome profile buttons
    dom.btnDomeSpherical.classList.toggle('active', state.domeProfile === 'spherical');
    dom.btnDomeGothic.classList.toggle('active', state.domeProfile === 'gothic');

    // Sync Pyramid style buttons & inputs
    dom.btnPyrStandard.classList.toggle('active', state.pyramidStyle === 'standard');
    dom.btnPyrStep.classList.toggle('active', state.pyramidStyle === 'step');
    dom.btnPyrTruncated.classList.toggle('active', state.pyramidStyle === 'truncated');
    dom.sliderPyramidSteps.value = state.pyramidSteps;
    dom.inputPyramidSteps.value = state.pyramidSteps;
    const topPct = Math.round(state.topRatio * 100);
    dom.sliderTopRatio.value = topPct;
    dom.inputTopRatio.value = topPct;

    // Sync angle chips & inputs
    dom.inputRotation.value = state.rotation;
    dom.sliderRotation.value = state.rotation;
    dom.angleChips.forEach((chip) => {
      chip.classList.toggle('active', Number(chip.dataset.angle) === Number(state.rotation));
    });

    // Dynamic corner radius max
    const maxCR = Math.max(0, Math.floor(Math.min(state.width, state.depth) / 2));
    dom.sliderCornerRadius.max = maxCR;
    dom.inputCornerRadius.max = maxCR;
    if (state.cornerRadius > maxCR) {
      state.cornerRadius = maxCR;
    }
    dom.sliderCornerRadius.value = state.cornerRadius;
    dom.inputCornerRadius.value = state.cornerRadius;
  }

  function updateDimension(axis, rawValue) {
    const val = clamp(parseInt(rawValue, 10) || 1, 1, MAX_DIM);
    const def = SHAPES[state.shape];

    if (state.shape === 'circle') {
      state.width = val;
      state.depth = val;
    } else if (state.lockAspect) {
      // For extrudable shapes at height=1, keep height=1 when dragging W/D
      if (def.extrudable && axis !== 'h' && state.height === 1) {
        const base = state.aspectRatio[axis] || 1;
        const factor = val / base;
        state.width = clamp(Math.round(state.aspectRatio.w * factor), 1, MAX_DIM);
        state.depth = clamp(Math.round(state.aspectRatio.d * factor), 1, MAX_DIM);
        state[axis === 'w' ? 'width' : 'depth'] = val;
      } else if (def.extrudable && axis === 'h') {
        state.height = val;
        state.aspectRatio.h = val;
      } else {
        const base = state.aspectRatio[axis] || 1;
        const factor = val / base;
        state.width = clamp(Math.round(state.aspectRatio.w * factor), 1, MAX_DIM);
        if (def.is3D || def.extrudable) {
          state.height = clamp(Math.round(state.aspectRatio.h * factor), 1, MAX_DIM);
        }
        state.depth = clamp(Math.round(state.aspectRatio.d * factor), 1, MAX_DIM);
        state[axis === 'w' ? 'width' : axis === 'h' ? 'height' : 'depth'] = val;
      }
    } else {
      if (axis === 'w') state.width = val;
      if (axis === 'h') state.height = val;
      if (axis === 'd') state.depth = val;
      state.aspectRatio = { w: state.width, h: state.height, d: state.depth };
    }

    const maxY = def.is3D || def.extrudable ? state.height - 1 : 0;
    state.activeLayer = clamp(state.activeLayer, 0, maxY);

    state.placedBlocks.clear();
    state.placedVersion++;
    updateContextualControls();
    syncDimensionInputs();
    rebuildModel(true);
  }

  function syncDimensionInputs() {
    dom.inputWidth.value = state.width;
    dom.sliderWidth.value = state.width;

    dom.inputHeight.value = state.height;
    dom.sliderHeight.value = state.height;

    dom.inputDepth.value = state.depth;
    dom.sliderDepth.value = state.depth;

    dom.inputThickness.value = state.thickness;
    dom.sliderThickness.value = state.thickness;

    dom.ctrlThickness.classList.toggle('hidden', !state.hollow);
  }

  function rebuildModel(shouldFit = false) {
    state.model = generateShape({
      shape: state.shape,
      width: state.width,
      height: state.height,
      depth: state.depth,
      hollow: state.hollow,
      thickness: state.thickness,
      rotation: state.rotation,
      triangleType: state.triangleType,
      cornerRadius: state.cornerRadius,
      cornerStyle: state.cornerStyle,
      starPoints: state.starPoints,
      starInnerRatio: state.starInnerRatio,
      baseShape: state.baseShape,
      domeProfile: state.domeProfile,
      pyramidStyle: state.pyramidStyle,
      pyramidSteps: state.pyramidSteps,
      topRatio: state.topRatio,
    });
    state.modelVersion++;

    const maxY = Math.max(0, state.model.height - 1);
    dom.sliderLayer.max = maxY;
    state.activeLayer = clamp(state.activeLayer, 0, maxY);
    dom.sliderLayer.value = state.activeLayer;

    updateLayerUI();
    updateStats();
    if (shouldFit) {
      fitView();
    } else {
      scheduleRender();
      renderElevation();
    }
  }

  function setActiveLayer(y) {
    if (!state.model) return;
    const clamped = clamp(y, 0, state.model.height - 1);
    if (clamped === state.activeLayer) return;
    state.activeLayer = clamped;
    dom.sliderLayer.value = clamped;
    updateLayerUI();
    updateStats();
    scheduleRender();
    renderElevation();
  }

  function updateLayerUI() {
    if (!state.model) return;
    const y = state.activeLayer;
    const h = state.model.height;
    dom.layerReadout.textContent = state.model.is3D ? `${y + 1} / ${h}` : '2D Flat';
    dom.btnLayerDown.disabled = y <= 0;
    dom.btnLayerUp.disabled = y >= h - 1;
  }

  // =========================================================================
  // Live Statistics
  // =========================================================================
  function updateStats() {
    const m = state.model;
    if (!m) return;

    const total = m.totalBlocks;
    const layerTotal = m.layerCounts[state.activeLayer] || 0;

    let placedTotal = 0;
    let placedOnLayer = 0;
    if (state.placedBlocks.size > 0) {
      state.placedBlocks.forEach((key) => {
        const [x, y, z] = key.split(',').map(Number);
        if (m.get(x, y, z)) {
          placedTotal++;
          if (y === state.activeLayer) placedOnLayer++;
        }
      });
    }

    const stacksInfo = formatStacks(total);

    dom.statTotal.textContent = total.toLocaleString();
    const rotTag = m.rotatable && state.rotation ? ` · ${state.rotation}°` : '';
    dom.statDims.textContent = m.is3D
      ? `${m.width} × ${m.height} × ${m.depth} (${m.hollow ? `Hollow ${m.thickness}` : 'Filled'}${rotTag})`
      : `${m.width} × ${m.depth} (${m.hollow ? `Hollow ${m.thickness}` : 'Filled'}${rotTag})`;

    dom.statLayerBlocks.textContent = layerTotal.toLocaleString();
    dom.statLayerPlaced.textContent = `${placedOnLayer.toLocaleString()} / ${layerTotal.toLocaleString()} placed`;

    dom.statStacks.textContent = stacksInfo.summary;
    dom.statStacksDetail.textContent = stacksInfo.shulkers > 0
      ? `${stacksInfo.stacksOnly} total stacks (27 stacks / Shulker)`
      : stacksInfo.stacksOnly;

    const pct = total > 0 ? Math.round((placedTotal / total) * 100) : 0;
    dom.statProgressPct.textContent = `${pct}%`;
    dom.statProgressBar.style.width = `${pct}%`;
  }

  // =========================================================================
  // Viewport Camera (Zoom & Pan)
  // =========================================================================
  function resizeCanvas() {
    const rect = dom.canvasStage.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    dom.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    dom.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    dom.canvas.style.width = `${rect.width}px`;
    dom.canvas.style.height = `${rect.height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (state.model) {
      scheduleRender();
    }
  }

  function fitView() {
    if (!state.model) return;
    const rect = dom.canvasStage.getBoundingClientRect();
    const padX = 110;
    const padY = 120;
    const availW = Math.max(120, rect.width - padX);
    const availH = Math.max(120, rect.height - padY);

    const cellW = availW / state.model.width;
    const cellH = availH / state.model.depth;
    // Allow fractional cell sizes down to 1.5px so 256x256 fits comfortably on screen
    const ideal = clamp(Math.min(cellW, cellH), 1.5, 56);

    state.baseCellSize = ideal;
    state.cellSize = ideal;

    const gridW = state.model.width * state.cellSize;
    const gridH = state.model.depth * state.cellSize;
    state.panX = Math.round((rect.width - gridW) / 2);
    state.panY = Math.round((rect.height - gridH) / 2);

    updateZoomReadout();
    scheduleRender();
    renderElevation();
  }

  function zoomBy(factor, anchorX, anchorY) {
    const rect = dom.canvasStage.getBoundingClientRect();
    const ax = anchorX !== undefined ? anchorX : rect.width / 2;
    const ay = anchorY !== undefined ? anchorY : rect.height / 2;

    const oldCell = state.cellSize;
    const newCell = clamp(oldCell * factor, 1.2, 96);
    if (Math.abs(newCell - oldCell) < 0.005) return;

    const scale = newCell / oldCell;
    state.panX = ax - (ax - state.panX) * scale;
    state.panY = ay - (ay - state.panY) * scale;
    state.cellSize = newCell;

    updateZoomReadout();
    scheduleRender();
  }

  function updateZoomReadout() {
    const pct = Math.round((state.cellSize / state.baseCellSize) * 100);
    dom.zoomReadout.textContent = `${pct}%`;
  }

  function screenToGrid(clientX, clientY) {
    if (!state.model) return null;
    const rect = dom.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const gx = Math.floor((sx - state.panX) / state.cellSize);
    const gz = Math.floor((sy - state.panY) / state.cellSize);
    if (gx < 0 || gx >= state.model.width || gz < 0 || gz >= state.model.depth) {
      return null;
    }
    return { x: gx, z: gz };
  }

  // =========================================================================
  // High-Performance Canvas Rendering (Optimized for 256x256)
  // =========================================================================
  function ensureLayerBitmap(m, y, pal) {
    const key = `${state.modelVersion}:${y}:${state.showGhost ? 1 : 0}:${state.material}:${state.placedVersion}`;
    if (layerBitmap.key === key) return layerBitmap.canvas;

    const W = m.width;
    const D = m.depth;
    if (layerBitmap.canvas.width !== W || layerBitmap.canvas.height !== D) {
      layerBitmap.canvas.width = W;
      layerBitmap.canvas.height = D;
    }

    const img = layerBitmap.ctx.createImageData(W, D);
    const data = img.data;
    const slice = m.getLayer(y);
    const prevSlice = state.showGhost && m.is3D && y > 0 ? m.getLayer(y - 1) : null;

    const [r, g, b] = pal.rgb;
    const hasPlaced = state.placedBlocks.size > 0;

    for (let z = 0; z < D; z++) {
      const row = z * W;
      for (let x = 0; x < W; x++) {
        const i = row + x;
        const p = i * 4;

        if (slice[i]) {
          if (hasPlaced && state.placedBlocks.has(blockKey(x, y, z))) {
            // Placed dim emerald-slate
            data[p] = 30;
            data[p + 1] = 64;
            data[p + 2] = 62;
            data[p + 3] = 255;
          } else {
            data[p] = r;
            data[p + 1] = g;
            data[p + 2] = b;
            data[p + 3] = 255;
          }
        } else if (prevSlice && prevSlice[i]) {
          // Ghost layer pixel
          data[p] = 148;
          data[p + 1] = 163;
          data[p + 2] = 184;
          data[p + 3] = 55;
        }
      }
    }

    layerBitmap.ctx.putImageData(img, 0, 0);
    layerBitmap.key = key;
    return layerBitmap.canvas;
  }

  function drawMinecraftBlock(targetCtx, px, py, size, pal, isPlaced) {
    const inset = size >= 12 ? 1 : 0;
    const x = px + inset;
    const y = py + inset;
    const s = size - inset * 2;
    if (s <= 0) return;

    if (isPlaced) {
      targetCtx.fillStyle = '#182230';
      targetCtx.fillRect(x, y, s, s);
      targetCtx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
      targetCtx.lineWidth = 1;
      targetCtx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);

      if (s >= 10) {
        targetCtx.strokeStyle = '#34d399';
        targetCtx.lineWidth = Math.max(1.5, s * 0.11);
        targetCtx.lineCap = 'round';
        targetCtx.lineJoin = 'round';
        targetCtx.beginPath();
        targetCtx.moveTo(x + s * 0.26, y + s * 0.52);
        targetCtx.lineTo(x + s * 0.43, y + s * 0.69);
        targetCtx.lineTo(x + s * 0.75, y + s * 0.34);
        targetCtx.stroke();
      }
      return;
    }

    targetCtx.fillStyle = pal.base;
    targetCtx.fillRect(x, y, s, s);

    if (s >= 8) {
      const b = Math.max(1.5, Math.floor(s * 0.14));
      targetCtx.fillStyle = pal.light;
      targetCtx.globalAlpha = 0.42;
      targetCtx.fillRect(x, y, s, b);
      targetCtx.fillRect(x, y, b, s);

      targetCtx.fillStyle = pal.dark;
      targetCtx.globalAlpha = 0.65;
      targetCtx.fillRect(x, y + s - b, s, b);
      targetCtx.fillRect(x + s - b, y, b, s);

      if (s >= 16) {
        targetCtx.fillStyle = pal.inner;
        targetCtx.globalAlpha = 0.25;
        targetCtx.fillRect(x + b + 1, y + b + 1, s - (b + 1) * 2, s - (b + 1) * 2);
      }
      targetCtx.globalAlpha = 1;
    }
  }

  function render() {
    const m = state.model;
    if (!m) return;

    const rect = dom.canvasStage.getBoundingClientRect();
    const cw = rect.width;
    const ch = rect.height;

    ctx.clearRect(0, 0, cw, ch);

    const cs = state.cellSize;
    const ox = state.panX;
    const oy = state.panY;
    const gridW = m.width * cs;
    const gridH = m.depth * cs;
    const pal = MATERIALS[state.material] || MATERIALS.emerald;
    const y = state.activeLayer;

    // Viewport-culled grid bounds
    const minX = Math.max(0, Math.floor(-ox / cs));
    const maxX = Math.min(m.width - 1, Math.ceil((cw - ox) / cs));
    const minZ = Math.max(0, Math.floor(-oy / cs));
    const maxZ = Math.min(m.depth - 1, Math.ceil((ch - oy) / cs));

    // Grid plate backdrop
    ctx.fillStyle = '#0f141c';
    ctx.fillRect(ox, oy, gridW, gridH);

    // Fast path for zoomed-out large grids (cs < 7): 1-drawImage bitmap blit!
    if (cs < 7) {
      const bmp = ensureLayerBitmap(m, y, pal);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bmp, ox, oy, gridW, gridH);
      ctx.restore();
    } else {
      // Detailed culled per-cell rendering when zoomed in
      const slice = m.getLayer(y);
      const prevSlice = state.showGhost && m.is3D && y > 0 ? m.getLayer(y - 1) : null;
      const hasPlaced = state.placedBlocks.size > 0;

      // Subtle checkerboard tint
      if (cs >= 9) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.015)';
        for (let z = minZ; z <= maxZ; z++) {
          for (let x = minX; x <= maxX; x++) {
            if ((x + z) % 2 === 1) {
              ctx.fillRect(ox + x * cs, oy + z * cs, cs, cs);
            }
          }
        }
      }

      // 1. Ghost Layer (Y - 1)
      if (prevSlice) {
        for (let z = minZ; z <= maxZ; z++) {
          const row = z * m.width;
          for (let x = minX; x <= maxX; x++) {
            const idx = row + x;
            if (prevSlice[idx] && !slice[idx]) {
              const px = ox + x * cs;
              const py = oy + z * cs;
              ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
              ctx.fillRect(px + 1, py + 1, cs - 2, cs - 2);

              if (cs >= 10) {
                ctx.save();
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 2]);
                ctx.strokeRect(px + 1.5, py + 1.5, cs - 3, cs - 3);
                ctx.restore();
              }
            }
          }
        }
      }

      // 2. Active Layer Voxels
      for (let z = minZ; z <= maxZ; z++) {
        const row = z * m.width;
        for (let x = minX; x <= maxX; x++) {
          if (slice[row + x]) {
            const isPlaced = hasPlaced && state.placedBlocks.has(blockKey(x, y, z));
            drawMinecraftBlock(ctx, ox + x * cs, oy + z * cs, cs, pal, isPlaced);
          }
        }
      }
    }

    // 3. Adaptive Grid Lines (stays crisp and readable even at 256x256!)
    // Minor 1-block grid when cs >= 6
    if (cs >= 6) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
      ctx.lineWidth = 1;
      for (let x = minX; x <= maxX + 1; x++) {
        const px = Math.round(ox + x * cs) + 0.5;
        ctx.moveTo(px, Math.max(oy, 0));
        ctx.lineTo(px, Math.min(oy + gridH, ch));
      }
      for (let z = minZ; z <= maxZ + 1; z++) {
        const py = Math.round(oy + z * cs) + 0.5;
        ctx.moveTo(Math.max(ox, 0), py);
        ctx.lineTo(Math.min(ox + gridW, cw), py);
      }
      ctx.stroke();
    }

    // Major chunk/guide grid lines (every 8 or 16 blocks for larger shapes)
    if (Math.max(m.width, m.depth) >= 24) {
      const majorStep = cs < 3.5 ? 16 : cs < 7 ? 8 : 16;
      ctx.beginPath();
      ctx.strokeStyle = cs < 6 ? 'rgba(148, 163, 184, 0.2)' : 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = 1;
      const startX = Math.ceil(minX / majorStep) * majorStep;
      for (let x = startX; x <= maxX; x += majorStep) {
        if (x === 0 || x === m.width) continue;
        const px = Math.round(ox + x * cs) + 0.5;
        ctx.moveTo(px, Math.max(oy, 0));
        ctx.lineTo(px, Math.min(oy + gridH, ch));
      }
      const startZ = Math.ceil(minZ / majorStep) * majorStep;
      for (let z = startZ; z <= maxZ; z += majorStep) {
        if (z === 0 || z === m.depth) continue;
        const py = Math.round(oy + z * cs) + 0.5;
        ctx.moveTo(Math.max(ox, 0), py);
        ctx.lineTo(Math.min(ox + gridW, cw), py);
      }
      ctx.stroke();
    }

    // Outer crisp border
    ctx.strokeStyle = '#334259';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ox - 0.5, oy - 0.5, gridW + 1, gridH + 1);

    // 4. Center Block(s) & Symmetry Guidelines
    if (state.showAxes) {
      const centerLineX = ox + (m.width / 2) * cs;
      const centerLineZ = oy + (m.depth / 2) * cs;

      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.25;

      // X-axis horizontal line (red)
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.65)';
      ctx.beginPath();
      ctx.moveTo(ox - 12, centerLineZ);
      ctx.lineTo(ox + gridW + 12, centerLineZ);
      ctx.stroke();

      // Z-axis vertical line (cyan)
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.beginPath();
      ctx.moveTo(centerLineX, oy - 12);
      ctx.lineTo(centerLineX, oy + gridH + 12);
      ctx.stroke();
      ctx.restore();

      // Highlight center block(s)
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = Math.max(1.2, Math.min(2.5, cs * 0.09));
      for (const cxIdx of m.centerXs) {
        for (const czIdx of m.centerZs) {
          const px = ox + cxIdx * cs;
          const py = oy + czIdx * cs;
          const pad = cs >= 8 ? 2 : 0;
          ctx.strokeRect(px + pad, py + pad, Math.max(2, cs - pad * 2), Math.max(2, cs - pad * 2));
        }
      }
      ctx.restore();
    }

    // 5. Adaptive Coordinate Rulers
    if (state.showRulers && cs >= 2) {
      ctx.save();
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';

      const step =
        cs >= 24 ? 1 :
        cs >= 14 ? 2 :
        cs >= 8 ? 5 :
        cs >= 4.5 ? 8 :
        cs >= 2.6 ? 16 : 32;

      const firstX = Math.floor(minX / step) * step;
      for (let x = firstX; x <= maxX; x += step) {
        if (x < 0 || x >= m.width) continue;
        ctx.fillText(String(x + 1), ox + (x + 0.5) * cs, oy - 5);
      }

      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const firstZ = Math.floor(minZ / step) * step;
      for (let z = firstZ; z <= maxZ; z += step) {
        if (z < 0 || z >= m.depth) continue;
        ctx.fillText(String(z + 1), ox - 6, oy + (z + 0.5) * cs);
      }
      ctx.restore();
    }

    // 6. Hover Cell Highlight
    if (state.hoverCell && cs >= 4) {
      const { x, z } = state.hoverCell;
      const px = ox + x * cs;
      const py = oy + z * cs;
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, py + 1, Math.max(2, cs - 2), Math.max(2, cs - 2));
      ctx.restore();
    }
  }

  /**
   * Renders the 3D front side-profile mini-map showing the active Y-slice.
   * Uses sub-sampling for large 3D shapes so 256^3 renders in < 1ms.
   */
  function renderElevation() {
    const m = state.model;
    if (!m || !m.is3D) return;

    const w = dom.elevationCanvas.width;
    const h = dom.elevationCanvas.height;
    elevCtx.clearRect(0, 0, w, h);

    const pad = 8;
    const availW = w - pad * 2;
    const availH = h - pad * 2;
    const scale = Math.min(availW / m.width, availH / m.height);

    const drawW = m.width * scale;
    const drawH = m.height * scale;
    const ox = (w - drawW) / 2;
    const oy = (h - drawH) / 2;

    const pal = MATERIALS[state.material] || MATERIALS.emerald;

    const yStep = Math.max(1, Math.floor(m.height / availH));
    const xStep = Math.max(1, Math.floor(m.width / availW));
    const zStep = Math.max(1, Math.floor(m.depth / 32));
    const cellW = Math.max(1, scale * xStep);
    const cellH = Math.max(1, scale * yStep);

    for (let y = 0; y < m.height; y += yStep) {
      const py = oy + (m.height - 1 - y) * scale;
      const isCurrent = Math.abs(y - state.activeLayer) < yStep;
      const slice = m.getLayer(y);
      if (!slice) continue;

      for (let x = 0; x < m.width; x += xStep) {
        let hasAny = false;
        for (let z = 0; z < m.depth; z += zStep) {
          if (slice[z * m.width + x]) {
            hasAny = true;
            break;
          }
        }
        if (hasAny) {
          elevCtx.fillStyle = isCurrent ? '#34d399' : pal.dark;
          elevCtx.fillRect(ox + x * scale, py, cellW, cellH);
        }
      }
    }

    const sliceY = oy + (m.height - 1 - state.activeLayer) * scale;
    elevCtx.fillStyle = 'rgba(52, 211, 153, 0.25)';
    elevCtx.fillRect(0, sliceY, w, Math.max(2, scale));
    elevCtx.strokeStyle = '#34d399';
    elevCtx.lineWidth = 1;
    elevCtx.strokeRect(0.5, sliceY + 0.5, w - 1, Math.max(2, scale) - 1);
  }

  // =========================================================================
  // PNG Blueprint Exports
  // =========================================================================
  function exportCurrentLayerPNG() {
    const m = state.model;
    if (!m) return;

    const cell = clamp(Math.floor(1024 / Math.max(m.width, m.depth)), 4, 36);
    const headerH = 68;
    const pad = 32;
    const gridW = m.width * cell;
    const gridH = m.depth * cell;

    const out = document.createElement('canvas');
    out.width = Math.max(460, gridW + pad * 2);
    out.height = headerH + gridH + pad * 2;
    const octx = out.getContext('2d');

    octx.fillStyle = '#0b0e13';
    octx.fillRect(0, 0, out.width, out.height);

    octx.fillStyle = '#121720';
    octx.fillRect(0, 0, out.width, headerH);
    octx.fillStyle = '#242f40';
    octx.fillRect(0, headerH - 1, out.width, 1);

    const stacks = formatStacks(m.totalBlocks);
    octx.fillStyle = '#eef2f7';
    octx.font = '700 18px Inter, sans-serif';
    const title = m.is3D
      ? `${m.shapeName} — Layer Y = ${state.activeLayer + 1} / ${m.height}`
      : `${m.shapeName} (${m.width} × ${m.depth})`;
    octx.fillText(title, 20, 29);

    octx.fillStyle = '#34d399';
    octx.font = '600 12px "JetBrains Mono", monospace';
    const layerCount = m.layerCounts[state.activeLayer];
    const sub = `Layer: ${layerCount.toLocaleString()} blocks  |  Total: ${m.totalBlocks.toLocaleString()} (${stacks.summary})`;
    octx.fillText(sub, 20, 50);

    const ox = Math.round((out.width - gridW) / 2);
    const oy = headerH + pad;
    drawExportLayer(octx, m, state.activeLayer, ox, oy, cell, true);

    downloadCanvas(out, `mc-${m.shape}-${m.width}x${m.height}x${m.depth}-layer-${state.activeLayer + 1}.png`);
    showToast(`Exported Layer ${state.activeLayer + 1} PNG`);
  }

  function exportFullBlueprintPNG() {
    const m = state.model;
    if (!m) return;

    if (!m.is3D) {
      exportCurrentLayerPNG();
      return;
    }

    // For uniform extrusions (Cylinder, extruded polygons), all layers are identical
    if (!SHAPES[m.shape].is3D || m.shape === 'cylinder') {
      exportCurrentLayerPNG();
      return;
    }

    const layers = m.height;
    const cols = Math.min(layers, Math.ceil(Math.sqrt(layers * 1.35)));
    const rows = Math.ceil(layers / cols);

    // Keep total canvas under safe browser dimensions (~6000px) even at 256 layers
    const maxTileDim = Math.floor(5400 / Math.max(cols, rows));
    const cell = clamp(Math.floor((maxTileDim - 44) / Math.max(m.width, m.depth)), 2, 18);

    const tileGridW = m.width * cell;
    const tileGridH = m.depth * cell;
    const tilePad = 12;
    const tileHeader = 22;
    const tileW = Math.max(110, tileGridW + tilePad * 2);
    const tileH = tileGridH + tileHeader + tilePad * 2;
    const gap = 12;
    const outerPad = 24;
    const headerH = 74;

    const out = document.createElement('canvas');
    out.width = outerPad * 2 + cols * tileW + (cols - 1) * gap;
    out.height = headerH + outerPad * 2 + rows * tileH + (rows - 1) * gap;
    const octx = out.getContext('2d');

    octx.fillStyle = '#0b0e13';
    octx.fillRect(0, 0, out.width, out.height);

    octx.fillStyle = '#121720';
    octx.fillRect(0, 0, out.width, headerH);
    octx.fillStyle = '#242f40';
    octx.fillRect(0, headerH - 1, out.width, 1);

    const stacks = formatStacks(m.totalBlocks);
    octx.fillStyle = '#eef2f7';
    octx.font = '700 20px Inter, sans-serif';
    octx.fillText(
      `Minecraft ${m.shapeName} Blueprint (${m.width} × ${m.height} × ${m.depth} — ${m.hollow ? `Hollow ${m.thickness}` : 'Filled'})`,
      outerPad,
      32
    );

    octx.fillStyle = '#34d399';
    octx.font = '600 13px "JetBrains Mono", monospace';
    octx.fillText(
      `Total Blocks: ${m.totalBlocks.toLocaleString()}  •  ${stacks.summary}  •  ${layers} Layers (Bottom → Top)`,
      outerPad,
      54
    );

    for (let y = 0; y < layers; y++) {
      const col = y % cols;
      const row = Math.floor(y / cols);
      const tx = outerPad + col * (tileW + gap);
      const ty = headerH + outerPad + row * (tileH + gap);

      octx.fillStyle = '#121720';
      octx.fillRect(tx, ty, tileW, tileH);
      octx.strokeStyle = '#242f40';
      octx.lineWidth = 1;
      octx.strokeRect(tx + 0.5, ty + 0.5, tileW - 1, tileH - 1);

      octx.fillStyle = '#eef2f7';
      octx.font = '600 11px "JetBrains Mono", monospace';
      octx.fillText(`Y = ${y + 1}`, tx + tilePad, ty + 16);
      octx.fillStyle = '#94a3b8';
      octx.textAlign = 'right';
      octx.fillText(`${m.layerCounts[y].toLocaleString()} blk`, tx + tileW - tilePad, ty + 16);
      octx.textAlign = 'left';

      const gx = Math.round(tx + (tileW - tileGridW) / 2);
      const gy = ty + tileHeader + tilePad;
      drawExportLayer(octx, m, y, gx, gy, cell, false);
    }

    downloadCanvas(out, `mc-${m.shape}-${m.width}x${m.height}x${m.depth}-blueprint.png`);
    showToast(`Exported Full ${layers}-Layer Blueprint PNG`);
  }

  function drawExportLayer(octx, m, y, ox, oy, cell, includePlaced) {
    const pal = MATERIALS[state.material] || MATERIALS.emerald;
    const gridW = m.width * cell;
    const gridH = m.depth * cell;
    const slice = m.getLayer(y);
    const prevSlice = state.showGhost && m.is3D && y > 0 ? m.getLayer(y - 1) : null;

    octx.fillStyle = '#0f141c';
    octx.fillRect(ox, oy, gridW, gridH);

    if (prevSlice) {
      octx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      for (let z = 0; z < m.depth; z++) {
        const row = z * m.width;
        for (let x = 0; x < m.width; x++) {
          if (prevSlice[row + x] && !slice[row + x]) {
            octx.fillRect(ox + x * cell, oy + z * cell, cell, cell);
          }
        }
      }
    }

    for (let z = 0; z < m.depth; z++) {
      const row = z * m.width;
      for (let x = 0; x < m.width; x++) {
        if (slice[row + x]) {
          const placed = includePlaced && state.placedBlocks.has(blockKey(x, y, z));
          drawMinecraftBlock(octx, ox + x * cell, oy + z * cell, cell, pal, placed);
        }
      }
    }

    if (cell >= 6) {
      octx.beginPath();
      octx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      octx.lineWidth = 1;
      for (let x = 0; x <= m.width; x++) {
        octx.moveTo(ox + x * cell + 0.5, oy);
        octx.lineTo(ox + x * cell + 0.5, oy + gridH);
      }
      for (let z = 0; z <= m.depth; z++) {
        octx.moveTo(ox, oy + z * cell + 0.5);
        octx.lineTo(ox + gridW, oy + z * cell + 0.5);
      }
      octx.stroke();
    }

    if (state.showAxes) {
      const cx = ox + (m.width / 2) * cell;
      const cz = oy + (m.depth / 2) * cell;
      octx.save();
      octx.setLineDash([4, 3]);
      octx.lineWidth = 1;
      octx.strokeStyle = 'rgba(248, 113, 113, 0.6)';
      octx.beginPath();
      octx.moveTo(ox, cz);
      octx.lineTo(ox + gridW, cz);
      octx.stroke();

      octx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
      octx.beginPath();
      octx.moveTo(cx, oy);
      octx.lineTo(cx, oy + gridH);
      octx.stroke();
      octx.restore();
    }

    octx.strokeStyle = '#334259';
    octx.lineWidth = 1;
    octx.strokeRect(ox - 0.5, oy - 0.5, gridW + 1, gridH + 1);
  }

  function downloadCanvas(canvasEl, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvasEl.toDataURL('image/png');
    link.click();
  }

  // =========================================================================
  // Event Binding
  // =========================================================================
  function setInteractionMode(mode) {
    state.mode = mode;
    dom.toolMark.classList.toggle('active', mode === 'mark');
    dom.toolPan.classList.toggle('active', mode === 'pan');
    dom.canvas.classList.toggle('mode-pan', mode === 'pan');
  }

  function applyMarkAtCell(cell, targetVal) {
    if (!cell || !state.model) return;
    const { x, z } = cell;
    const y = state.activeLayer;
    if (!state.model.get(x, y, z)) return;

    const key = blockKey(x, y, z);
    if (targetVal) {
      state.placedBlocks.add(key);
    } else {
      state.placedBlocks.delete(key);
    }
    state.placedVersion++;
    updateStats();
    scheduleRender();
  }

  function setRotation(rawDeg) {
    const deg = clamp(parseFloat(rawDeg) || 0, 0, 360);
    state.rotation = deg;
    dom.inputRotation.value = deg;
    dom.sliderRotation.value = deg;
    dom.angleChips.forEach((chip) => {
      chip.classList.toggle('active', Number(chip.dataset.angle) === deg);
    });
    state.placedBlocks.clear();
    state.placedVersion++;
    rebuildModel(false);
  }

  function bindEvents() {
    window.addEventListener('resize', resizeCanvas);

    // Shape buttons
    dom.shapeButtons.forEach((btn) => {
      btn.addEventListener('click', () => selectShape(btn.dataset.shape));
    });

    // Lock Aspect Ratio toggle
    dom.lockAspectBtn.addEventListener('click', () => {
      state.lockAspect = !state.lockAspect;
      dom.lockAspectBtn.classList.toggle('active', state.lockAspect);
      dom.lockAspectBtn.setAttribute('aria-pressed', String(state.lockAspect));
      if (state.lockAspect) {
        state.aspectRatio = { w: state.width, h: state.height, d: state.depth };
      }
    });

    // Width / Height / Depth sliders & number inputs
    const bindDim = (slider, input, axis) => {
      slider.addEventListener('input', (e) => updateDimension(axis, e.target.value));
      input.addEventListener('change', (e) => updateDimension(axis, e.target.value));
    };
    bindDim(dom.sliderWidth, dom.inputWidth, 'w');
    bindDim(dom.sliderHeight, dom.inputHeight, 'h');
    bindDim(dom.sliderDepth, dom.inputDepth, 'd');

    // Fill Mode
    const setHollow = (isHollow) => {
      state.hollow = isHollow;
      dom.btnHollow.classList.toggle('active', isHollow);
      dom.btnFilled.classList.toggle('active', !isHollow);
      dom.ctrlThickness.classList.toggle('hidden', !isHollow);
      state.placedBlocks.clear();
      state.placedVersion++;
      rebuildModel(false);
    };
    dom.btnHollow.addEventListener('click', () => setHollow(true));
    dom.btnFilled.addEventListener('click', () => setHollow(false));

    // Thickness
    const setThickness = (val) => {
      state.thickness = clamp(parseInt(val, 10) || 1, 1, 32);
      dom.sliderThickness.value = state.thickness;
      dom.inputThickness.value = state.thickness;
      state.placedBlocks.clear();
      state.placedVersion++;
      rebuildModel(false);
    };
    dom.sliderThickness.addEventListener('input', (e) => setThickness(e.target.value));
    dom.inputThickness.addEventListener('change', (e) => setThickness(e.target.value));

    // Rotation Angle
    dom.sliderRotation.addEventListener('input', (e) => setRotation(e.target.value));
    dom.inputRotation.addEventListener('change', (e) => setRotation(e.target.value));
    dom.btnResetRotation.addEventListener('click', () => setRotation(0));
    dom.angleChips.forEach((chip) => {
      chip.addEventListener('click', () => setRotation(chip.dataset.angle));
    });

    // Triangle Type
    const setTriType = (t) => {
      state.triangleType = t;
      dom.btnTriEquilateral.classList.toggle('active', t === 'equilateral');
      dom.btnTriIsosceles.classList.toggle('active', t === 'isosceles');
      state.placedBlocks.clear();
      state.placedVersion++;
      rebuildModel(false);
    };
    dom.btnTriEquilateral.addEventListener('click', () => setTriType('equilateral'));
    dom.btnTriIsosceles.addEventListener('click', () => setTriType('isosceles'));

    // Square / Rectangle Corner Radius & Style
    const setCornerRadius = (val) => {
      const maxCR = Math.floor(Math.min(state.width, state.depth) / 2);
      state.cornerRadius = clamp(parseInt(val, 10) || 0, 0, maxCR);
      dom.sliderCornerRadius.value = state.cornerRadius;
      dom.inputCornerRadius.value = state.cornerRadius;
      state.placedBlocks.clear();
      state.placedVersion++;
      rebuildModel(false);
    };
    dom.sliderCornerRadius.addEventListener('input', (e) => setCornerRadius(e.target.value));
    dom.inputCornerRadius.addEventListener('change', (e) => setCornerRadius(e.target.value));

    const setCornerStyle = (style) => {
      state.cornerStyle = style;
      dom.btnCornerRounded.classList.toggle('active', style === 'rounded');
      dom.btnCornerChamfer.classList.toggle('active', style === 'chamfer');
      state.placedBlocks.clear();
      state.placedVersion++;
      rebuildModel(false);
    };
    dom.btnCornerRounded.addEventListener('click', () => setCornerStyle('rounded'));
    dom.btnCornerChamfer.addEventListener('click', () => setCornerStyle('chamfer'));

    // Star Points (3..8)
    const setStarPoints = (pts) => {
      state.starPoints = clamp(parseInt(pts, 10) || 5, 3, 8);
      dom.inputStarPoints.value = state.starPoints;
      dom.starPointPills.forEach((p) => {
        p.classList.toggle('active', Number(p.dataset.points) === state.starPoints);
      });
      state.placedBlocks.clear();
      state.placedVersion++;
      rebuildModel(false);
    };
    dom.inputStarPoints.addEventListener('change', (e) => setStarPoints(e.target.value));
    dom.starPointPills.forEach((p) => {
      p.addEventListener('click', () => setStarPoints(p.dataset.points));
    });

    // Star Inner Radius Ratio (15%..80%)
    const setStarRatio = (pctVal) => {
      const pct = clamp(parseInt(pctVal, 10) || 42, 15, 80);
      state.starInnerRatio = pct / 100;
      dom.sliderStarRatio.value = pct;
      dom.inputStarRatio.value = pct;
      state.placedBlocks.clear();
      state.placedVersion++;
      rebuildModel(false);
    };
    dom.sliderStarRatio.addEventListener('input', (e) => setStarRatio(e.target.value));
    dom.inputStarRatio.addEventListener('change', (e) => setStarRatio(e.target.value));

    // Base Footprint (Polygon Dome & Pyramid)
    dom.baseShapePills.forEach((pill) => {
      pill.addEventListener('click', () => {
        state.baseShape = pill.dataset.base;
        state.placedBlocks.clear();
        state.placedVersion++;
        updateContextualControls();
        rebuildModel(false);
      });
    });

    // Polygon Dome Curve Profile
    const setDomeProfile = (profile) => {
      state.domeProfile = profile;
      state.placedBlocks.clear();
      state.placedVersion++;
      updateContextualControls();
      rebuildModel(false);
    };
    dom.btnDomeSpherical.addEventListener('click', () => setDomeProfile('spherical'));
    dom.btnDomeGothic.addEventListener('click', () => setDomeProfile('gothic'));

    // Pyramid Style Variant
    const setPyramidStyle = (style) => {
      state.pyramidStyle = style;
      state.placedBlocks.clear();
      state.placedVersion++;
      updateContextualControls();
      rebuildModel(false);
    };
    dom.btnPyrStandard.addEventListener('click', () => setPyramidStyle('standard'));
    dom.btnPyrStep.addEventListener('click', () => setPyramidStyle('step'));
    dom.btnPyrTruncated.addEventListener('click', () => setPyramidStyle('truncated'));

    // Step Pyramid: Steps / Tiers (3..16)
    const setPyramidSteps = (val) => {
      state.pyramidSteps = clamp(parseInt(val, 10) || 5, 3, 16);
      dom.sliderPyramidSteps.value = state.pyramidSteps;
      dom.inputPyramidSteps.value = state.pyramidSteps;
      state.placedBlocks.clear();
      state.placedVersion++;
      rebuildModel(false);
    };
    dom.sliderPyramidSteps.addEventListener('input', (e) => setPyramidSteps(e.target.value));
    dom.inputPyramidSteps.addEventListener('change', (e) => setPyramidSteps(e.target.value));

    // Truncated Pyramid: Top Platform Ratio (10%..80%)
    const setTopRatio = (pctVal) => {
      const pct = clamp(parseInt(pctVal, 10) || 35, 10, 80);
      state.topRatio = pct / 100;
      dom.sliderTopRatio.value = pct;
      dom.inputTopRatio.value = pct;
      state.placedBlocks.clear();
      state.placedVersion++;
      rebuildModel(false);
    };
    dom.sliderTopRatio.addEventListener('input', (e) => setTopRatio(e.target.value));
    dom.inputTopRatio.addEventListener('change', (e) => setTopRatio(e.target.value));

    // Visualizer toggles
    dom.toggleGhost.addEventListener('change', (e) => {
      state.showGhost = e.target.checked;
      scheduleRender();
    });
    dom.toggleAxes.addEventListener('change', (e) => {
      state.showAxes = e.target.checked;
      scheduleRender();
    });
    dom.toggleRulers.addEventListener('change', (e) => {
      state.showRulers = e.target.checked;
      scheduleRender();
    });

    // Material swatches
    dom.swatches.forEach((sw) => {
      sw.addEventListener('click', () => {
        state.material = sw.dataset.material;
        dom.swatches.forEach((el) => el.classList.toggle('active', el === sw));
        const dot = document.querySelector('.dot-active');
        if (dot) dot.style.background = MATERIALS[state.material].dot;
        scheduleRender();
        renderElevation();
      });
    });

    // Export buttons
    dom.btnExportLayer.addEventListener('click', exportCurrentLayerPNG);
    dom.btnExportFull.addEventListener('click', exportFullBlueprintPNG);

    // Clear marks
    dom.btnClearLayer.addEventListener('click', () => {
      const toDelete = [];
      state.placedBlocks.forEach((key) => {
        const y = Number(key.split(',')[1]);
        if (y === state.activeLayer) toDelete.push(key);
      });
      toDelete.forEach((k) => state.placedBlocks.delete(k));
      state.placedVersion++;
      updateStats();
      scheduleRender();
      showToast(`Cleared marks on Layer ${state.activeLayer + 1}`);
    });

    dom.btnClearAll.addEventListener('click', () => {
      state.placedBlocks.clear();
      state.placedVersion++;
      updateStats();
      scheduleRender();
      showToast('Reset all placed block marks');
    });

    // Layer controls
    dom.sliderLayer.addEventListener('input', (e) => setActiveLayer(parseInt(e.target.value, 10)));
    dom.btnLayerDown.addEventListener('click', () => setActiveLayer(state.activeLayer - 1));
    dom.btnLayerUp.addEventListener('click', () => setActiveLayer(state.activeLayer + 1));

    // Elevation mini-map click-to-jump
    const jumpFromElevation = (e) => {
      const m = state.model;
      if (!m || !m.is3D) return;
      const rect = dom.elevationCanvas.getBoundingClientRect();
      const pad = 8;
      const availH = rect.height - pad * 2;
      const scale = Math.min((rect.width - pad * 2) / m.width, availH / m.height);
      const drawH = m.height * scale;
      const oy = (rect.height - drawH) / 2;
      const relY = e.clientY - rect.top - oy;
      const yIndex = m.height - 1 - Math.floor(relY / scale);
      setActiveLayer(yIndex);
    };
    dom.elevationCanvas.addEventListener('mousedown', (e) => {
      jumpFromElevation(e);
      const onMove = (ev) => jumpFromElevation(ev);
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    // Toolbar controls
    dom.toolMark.addEventListener('click', () => setInteractionMode('mark'));
    dom.toolPan.addEventListener('click', () => setInteractionMode('pan'));
    dom.btnZoomIn.addEventListener('click', () => zoomBy(1.25));
    dom.btnZoomOut.addEventListener('click', () => zoomBy(1 / 1.25));
    dom.btnResetView.addEventListener('click', fitView);

    // Canvas mouse interactions
    dom.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = dom.canvas.getBoundingClientRect();
        const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
        zoomBy(factor, e.clientX - rect.left, e.clientY - rect.top);
      },
      { passive: false }
    );

    dom.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.canvas.addEventListener('mousedown', (e) => {
      const shouldPan =
        state.mode === 'pan' ||
        state.spaceHeld ||
        e.button === 1 ||
        e.button === 2 ||
        e.shiftKey;

      if (shouldPan) {
        state.isPanning = true;
        state.panStart = { x: e.clientX, y: e.clientY, panX: state.panX, panY: state.panY };
        dom.canvas.classList.add('panning');
        return;
      }

      if (e.button === 0) {
        const cell = screenToGrid(e.clientX, e.clientY);
        if (cell && state.model && state.model.get(cell.x, state.activeLayer, cell.z)) {
          const key = blockKey(cell.x, state.activeLayer, cell.z);
          state.isPainting = true;
          state.paintTargetValue = !state.placedBlocks.has(key);
          applyMarkAtCell(cell, state.paintTargetValue);
        }
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (state.isPanning) {
        state.panX = state.panStart.panX + (e.clientX - state.panStart.x);
        state.panY = state.panStart.panY + (e.clientY - state.panStart.y);
        scheduleRender();
        return;
      }

      const cell = screenToGrid(e.clientX, e.clientY);
      const prev = state.hoverCell;
      const changed =
        (!cell && prev) ||
        (cell && !prev) ||
        (cell && prev && (cell.x !== prev.x || cell.z !== prev.z));

      if (changed) {
        state.hoverCell = cell;
        updateHoverReadout(cell);
        if (state.isPainting && cell) {
          applyMarkAtCell(cell, state.paintTargetValue);
        } else {
          scheduleRender();
        }
      }
    });

    window.addEventListener('mouseup', () => {
      state.isPanning = false;
      state.isPainting = false;
      dom.canvas.classList.remove('panning');
    });

    dom.canvas.addEventListener('mouseleave', () => {
      state.hoverCell = null;
      updateHoverReadout(null);
      scheduleRender();
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

      if (e.code === 'Space') {
        e.preventDefault();
        state.spaceHeld = true;
        dom.canvas.classList.add('mode-pan');
      } else if (e.key === 'ArrowUp' || e.key === ']') {
        e.preventDefault();
        setActiveLayer(state.activeLayer + 1);
      } else if (e.key === 'ArrowDown' || e.key === '[') {
        e.preventDefault();
        setActiveLayer(state.activeLayer - 1);
      } else if (e.key === '=' || e.key === '+') {
        zoomBy(1.2);
      } else if (e.key === '-' || e.key === '_') {
        zoomBy(1 / 1.2);
      } else if (e.key === 'r' || e.key === 'R') {
        fitView();
      } else if (e.key === 'm' || e.key === 'M') {
        setInteractionMode('mark');
      } else if (e.key === 'h' || e.key === 'H') {
        setInteractionMode('pan');
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        state.spaceHeld = false;
        dom.canvas.classList.toggle('mode-pan', state.mode === 'pan');
      }
    });
  }

  function updateHoverReadout(cell) {
    const m = state.model;
    if (!cell || !m) {
      dom.coordText.textContent = 'Click blocks to mark placed · Scroll to zoom';
      return;
    }

    const { x, z } = cell;
    const y = state.activeLayer;
    const isActive = m.get(x, y, z) === 1;
    const isPlaced = isActive && state.placedBlocks.has(blockKey(x, y, z));
    const isGhost = !isActive && m.is3D && y > 0 && m.get(x, y - 1, z) === 1;

    const status = isPlaced
      ? 'Placed'
      : isActive
      ? 'Block'
      : isGhost
      ? 'Ghost (Y-1)'
      : 'Air';

    const yPart = m.is3D ? `  Y:${y + 1}` : '';
    dom.coordText.textContent = `X:${x + 1}${yPart}  Z:${z + 1}  ·  ${status}`;
  }

  init();
})();
