// Ingredient Recognition JavaScript
// === Persistencia local de ingredientes detectados (localStorage) ===
const DETECTED_STORAGE_KEY = 'recetai.detected.ingredients.v1';

const DetectedStore = {
  // Map: nameLower -> { name, scoreMax, freshness }
  _map: new Map(),

  _normalizeName(name) {
    return (name || '').trim().toLowerCase();
  },

  load() {
    try {
      const raw = localStorage.getItem(DETECTED_STORAGE_KEY);
      if (!raw) return;
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        for (const [name, score, freshness] of arr) {
          const k = this._normalizeName(name);
          const existing = this._map.get(k);
          if (!existing) {
            this._map.set(k, { name, scoreMax: Number(score) || 0, freshness });
          } else {
            existing.scoreMax = Math.max(existing.scoreMax, Number(score) || 0);
            if (existing.freshness == null && freshness != null) {
              existing.freshness = freshness;
            }
          }
        }
      }
    } catch (e) {
      console.warn('[DetectedStore] load error:', e);
    }
  },

  save() {
    try {
      const arr = [...this._map.values()].map(it => [it.name, it.scoreMax, it.freshness]);
      localStorage.setItem(DETECTED_STORAGE_KEY, JSON.stringify(arr));
    } catch (e) {
      console.warn('[DetectedStore] save error:', e);
    }
  },

  clear() {
    this._map.clear();
    this.save();
  },

  upsert(name, score, freshness) {
    const k = this._normalizeName(name);
    if (!k) return;
    const prev = this._map.get(k);
    if (!prev) {
      this._map.set(k, { name, scoreMax: Number(score) || 0, freshness });
    } else {
      prev.scoreMax = Math.max(prev.scoreMax, Number(score) || 0);
      if (prev.freshness == null && freshness != null) {
        prev.freshness = freshness;
      }
    }
  },

  bulkUpsert(pairs /* [[name, score, freshness], ...] */) {
    if (!Array.isArray(pairs)) return;
    for (const [name, score, freshness] of pairs) {
      this.upsert(name, score, freshness);
    }
    this.save();
  },

  remove(name) {
    const k = this._normalizeName(name);
    if (!k) return;
    this._map.delete(k);
    this.save();
  },

  // Devuelve en el mismo formato que ya usa tu front: [[name, score, freshness], ...]
  list() {
    return [...this._map.values()].map(it => [it.name, it.scoreMax, it.freshness]);
  }
};

// Cargar estado persistido al iniciar
DetectedStore.load();

renderIngredientsList(DetectedStore.list());
window.detectedIngredients = DetectedStore.list();
function renderIngredientsList(ingredients) {
  const cont = document.getElementById('detectedIngredientsList');
  if (!cont) return;

  cont.innerHTML = '';
  if (!Array.isArray(ingredients) || ingredients.length === 0) {
    cont.innerHTML = '<div class="empty">Sin ingredientes válidos (≥ 0.80)</div>';
    return;
  }

  for (const [name, sim, fres] of ingredients) {
    const f = (fres || '').toLowerCase();
    const color =
      f === 'fresca' ? '#dcfce7' :
      f === 'no fresca' ? '#fee2e2' : '#fef9c3';
    const textColor =
      f === 'fresca' ? '#166534' :
      f === 'no fresca' ? '#991b1b' : '#854d0e';
    
    const item = document.createElement('div');
    item.className = 'ingredient-item';
    item.style.display = 'flex';
    item.style.justifyContent = 'space-between';
    item.style.alignItems = 'center';
    item.style.padding = '6px 10px';
    item.style.borderBottom = '1px solid #e5e7eb';
    item.style.backgroundColor = color;
    item.style.color = textColor;
    item.style.borderRadius = '6px';
    item.style.marginBottom = '4px';

    const left = document.createElement('span');
    left.textContent = name;

    const right = document.createElement('span');
    right.textContent = `${(sim * 100).toFixed(0)}% - ${f}`;

    item.appendChild(left);
    item.appendChild(right);
    cont.appendChild(item);
  }
}
// === Renderizador de ingredientes con semáforo integrado ===
(function(){
  function getBadge(frescura) {
    const f = (frescura || '').toLowerCase();
    if (f === 'fresca')    return { text: '🟢 fresca',    cls: 'badge-green'   };
    if (f === 'no fresca') return { text: '🔴 no fresca', cls: 'badge-red'     };
    return { text: '🟡 intermedia', cls: 'badge-yellow' };
  }

  function renderIngredientsList(ingredients) {
    const cont = document.getElementById('detectedIngredientsList');
    if (!cont) return;

    cont.innerHTML = '';
    if (!Array.isArray(ingredients) || ingredients.length === 0) {
      cont.innerHTML = '<div class="empty">Sin ingredientes válidos (≥ 0.80)</div>';
      return;
    }

    for (const item of ingredients) {
      const [name, sim, fres] = item;
      const row = document.createElement('div');
      row.className = 'ingredient-row';

      const left = document.createElement('div');
      left.className = 'ingredient-name';
      left.textContent = name;

      const mid = document.createElement('div');
      mid.className = 'ingredient-sim';
      mid.textContent = (sim != null ? (sim * 100).toFixed(0) : '–') + '%';

      const badge = getBadge(fres);
      const right = document.createElement('div');
      right.className = 'ingredient-fresh ' + badge.cls;
      right.textContent = badge.text;

      row.appendChild(left);
      row.appendChild(mid);
      row.appendChild(right);
      cont.appendChild(row);
    }
  }

  window.freshSemaphoreUI = { renderIngredientsList };
})();

// === Tu lógica previa (recortada para lo esencial; mantén tus funciones existentes) ===

// Banner de error reutilizable
function showDetectError(message) {
  let el = document.getElementById('detectErrorBanner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'detectErrorBanner';
    el.style.background = '#fee2e2';
    el.style.color = '#991b1b';
    el.style.padding = '10px 14px';
    el.style.margin = '10px 0';
    el.style.border = '1px solid #fecaca';
    el.style.borderRadius = '6px';
    el.style.fontSize = '14px';
    const container = document.querySelector('.ingredient-recognition-container') || document.body;
    container.prepend(el);
  }
  el.textContent = message || 'Ocurrió un error procesando la imagen.';
}

// Ejemplo de helper para enviar la imagen al backend
async function postFrameToDetect(endpointUrl, blob) {
  try {
    const fd = new FormData();
    fd.append('image', blob, 'frame.jpg');
    const res = await fetch(endpointUrl, { method: 'POST', body: fd });
    if (!res.ok) {
      const txt = await res.text();
      showDetectError(`Error del servidor (${res.status}). ${txt?.slice(0, 160)}`);
      return null;
    }
    const json = await res.json();
    console.log('Respuesta API:', json); // debug
    if (!json || !Array.isArray(json.ingredients)) {
  showDetectError('Respuesta inválida de la API de detección.');
  return null;
}
DetectedStore.bulkUpsert(json.ingredients);

// Renderizar desde el store (persistente)
const persisted = DetectedStore.list();
renderIngredientsList(persisted);

// === Render del semáforo desde persistencia ===
if (window.freshSemaphoreUI && typeof window.freshSemaphoreUI.renderIngredientsList === 'function') {
  window.freshSemaphoreUI.renderIngredientsList(persisted);
}

// Actualizar estado del botón 'Limpiar todo'
try { const cb = document.getElementById('clearAllBtn'); if (cb) cb.disabled = persisted.length === 0; } catch(e){}
return json;
  } catch (err) {
    console.error(err);
    showDetectError('No se pudo contactar a la API de detección.');
    return null;
  }
}

// Si tienes lógica de cámara que captura cada X segundos, asegúrate de que
// al recibir cada frame, llame a postFrameToDetect('/ingredients/api/detect/', blob)
// y NO olvides tener <div id="detectedIngredientsList"></div> en el HTML.

// Auto-inicialización condicional si tienes botones/elementos identificables
document.addEventListener('DOMContentLoaded', () => {
  // Aquí iría tu inicialización de cámara/escaner si aplica.
  // if (document.getElementById('startScannerBtn')) startCameraScan();
});
let cameraStream = null;
const videoElement = document.getElementById('cameraVideo');
const startBtn = document.getElementById('startScannerBtn');
const stopBtn = document.getElementById('stopScannerBtn');
const statusEl = document.getElementById('scannerStatus');
const lastUpdateEl = document.getElementById('scannerLastUpdate');
const cameraPreview = document.querySelector('.camera-preview');
let activeMode = null; // 'camera' | 'upload' | null

async function startCamera() {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert('Tu navegador no soporta acceso a cámara.');
      return;
    }
    // Solicitar acceso
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: true });
    videoElement.srcObject = cameraStream;
    videoElement.style.display = 'block';
    cameraPreview.style.display = 'block';
    statusEl.textContent = 'En ejecución';
    statusEl.classList.remove('badge-muted');
    statusEl.classList.add('badge-success');
    startBtn.disabled = true;
    stopBtn.disabled = false;

  // modo cámara activo: deshabilitar subir imagen para mantener coherencia
  activeMode = 'camera';
  try { const uploadBtnLocal = document.getElementById('uploadImageBtn'); if (uploadBtnLocal) uploadBtnLocal.disabled = true; } catch(e){}

    // Comienza el bucle de captura (cada 1.5s)
    captureLoop();
  } catch (err) {
    console.error('Error al iniciar cámara:', err);
    alert('No se pudo acceder a la cámara. Verifica permisos.');
  }
}

function stopCamera() {
  if (cameraStream) {
    const tracks = cameraStream.getTracks();
    tracks.forEach(t => t.stop());
    cameraStream = null;
  }
  videoElement.srcObject = null;
  videoElement.style.display = 'none';
  cameraPreview.style.display = 'none';
  statusEl.textContent = 'Detenido';
  statusEl.classList.remove('badge-success');
  statusEl.classList.add('badge-muted');
  startBtn.disabled = false;
  stopBtn.disabled = true;
  // al parar la cámara si estábamos en modo cámara, volver a modo neutro y permitir subir imagen
  if (activeMode === 'camera') activeMode = null;
  try { const uploadBtnLocal = document.getElementById('uploadImageBtn'); if (uploadBtnLocal) uploadBtnLocal.disabled = false; } catch(e){}
}

async function captureLoop() {
  if (!cameraStream) return;

  const canvas = document.getElementById('cameraCanvas');
  const ctx = canvas.getContext('2d');

  // 🛑 Si el video aún no tiene frame válido, espera
  if (!videoElement.videoWidth || !videoElement.videoHeight) {
    console.warn('[captureLoop] Esperando a que la cámara inicialice...');
    return setTimeout(captureLoop, 500);
  }

  canvas.width = videoElement.videoWidth;
  canvas.height = videoElement.videoHeight;
  ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);

  // Crear blob de la imagen
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8));

  // 🛑 Si no se pudo crear el blob, evita romper el flujo
  if (!blob) {
    console.warn('[captureLoop] No se pudo crear blob, reintentando...');
    return setTimeout(captureLoop, 1000);
  }

  // Llamada al backend
  const result = await postFrameToDetect('/ingredients/api/detect/', blob);
  if (result && result.ingredients) {
    const now = new Date();
    lastUpdateEl.textContent = 'Última actualización: ' + now.toLocaleTimeString();
  }

  // Repetir cada 1.5 segundos si la cámara sigue activa
  if (cameraStream) setTimeout(captureLoop, 1500);
}

// Vincular botones
if (startBtn) startBtn.addEventListener('click', startCamera);
if (stopBtn) stopBtn.addEventListener('click', stopCamera);
// === Subir imagen desde archivo (botón) ===

async function handleUploadFile(file) {
  if (!file) return;
  // Obtener elementos en tiempo de ejecución (evita dependencias globales que pueden no existir)
  const uploadPreviewImg = document.getElementById('uploadPreview');
  const uploadPreviewWrap = document.getElementById('uploadPreviewWrap');
  const cameraPreviewLocal = document.querySelector('.camera-preview');

  // Mostrar preview
  try {
    const reader = new FileReader();
    reader.onload = function(e) {
      if (uploadPreviewImg) uploadPreviewImg.src = e.target.result;
      if (uploadPreviewWrap) uploadPreviewWrap.style.display = 'block';
      // also show camera preview area in case it was hidden
      if (cameraPreviewLocal) cameraPreviewLocal.style.display = 'block';
    };
    reader.readAsDataURL(file);
  } catch (e) {
    console.warn('No se pudo renderizar preview', e);
  }

  // Enviar al backend
  const blob = file instanceof Blob ? file : new Blob([file]);
  const res = await postFrameToDetect('/ingredients/api/detect/', blob);
  if (res && res.ingredients) {
    const now = new Date();
    const lastUpdateLocal = document.getElementById('scannerLastUpdate');
    if (lastUpdateLocal) lastUpdateLocal.textContent = 'Última actualización: ' + now.toLocaleTimeString();
    try { const cb = document.getElementById('clearAllBtn'); if (cb) cb.disabled = DetectedStore.list().length === 0; } catch(e){}
  }
}

function updateClearAllState() {
  try {
    const cb = document.getElementById('clearAllBtn');
    if (!cb) return;
    cb.disabled = DetectedStore.list().length === 0;
  } catch (e) { /* ignore */ }
}

function clearAll() {
  try {
    // detener cámara si está activa
    try { stopCamera(); } catch(e){}
    // limpiar store y UI
    DetectedStore.clear();
    renderIngredientsList(DetectedStore.list());
    if (window.freshSemaphoreUI && typeof window.freshSemaphoreUI.renderIngredientsList === 'function') {
      window.freshSemaphoreUI.renderIngredientsList(DetectedStore.list());
    }
    // limpiar preview de imagen
    const preview = document.getElementById('uploadPreview');
    const wrap = document.getElementById('uploadPreviewWrap');
    const uploadClearBtn = document.getElementById('uploadClearBtn');
    if (preview) preview.src = '';
    if (wrap) wrap.style.display = 'none';
  if (uploadClearBtn) uploadClearBtn.disabled = true;
    // reset estado y botones
    activeMode = null;
    if (startBtn) startBtn.disabled = false;
    try { const uploadBtnLocal = document.getElementById('uploadImageBtn'); if (uploadBtnLocal) uploadBtnLocal.disabled = false; } catch(e){}
    // reset last update
    try { const last = document.getElementById('scannerLastUpdate'); if (last) last.textContent = 'Última actualización: —'; } catch(e){}
    updateClearAllState();
  } catch (e) { console.error('clearAll failed', e); }
}

// Vinculación robusta del botón de subir imagen: llamada inmediata y en DOMContentLoaded
function bindUploadControls() {
  const uploadBtn = document.getElementById('uploadImageBtn');
  const uploadInput = document.getElementById('imageUploadInput');
  const uploadClearBtn = document.getElementById('uploadClearBtn');
  if (!uploadBtn || !uploadInput) return;
  // Evitar doble enlace
  if (uploadBtn.dataset.bound === '1') return;
  uploadBtn.dataset.bound = '1';

  uploadBtn.addEventListener('click', (e) => {
    // click debe provenir de interacción del usuario
    try {
      uploadInput.click();
    } catch (err) {
      console.error('No se pudo abrir selector de archivos:', err);
    }
  });

  uploadInput.addEventListener('change', async (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    try { stopCamera(); } catch(e){}
    await handleUploadFile(f);
    uploadInput.value = '';
    // poner modo upload: bloquear inicio de cámara hasta limpiar la imagen
    activeMode = 'upload';
    if (startBtn) startBtn.disabled = true;
    if (stopBtn) stopBtn.disabled = true;
    try { if (uploadClearBtn) uploadClearBtn.disabled = false; } catch(e){}
  });

  // Handler para limpiar imagen subida y permitir volver a usar cámara
  if (uploadClearBtn) {
    uploadClearBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const preview = document.getElementById('uploadPreview');
      const wrap = document.getElementById('uploadPreviewWrap');
      if (preview) preview.src = '';
      if (wrap) wrap.style.display = 'none';
      try { uploadClearBtn.disabled = true; } catch(e){}
      activeMode = null;
      if (startBtn) startBtn.disabled = false;
      try { const uploadBtnLocal = document.getElementById('uploadImageBtn'); if (uploadBtnLocal) uploadBtnLocal.disabled = false; } catch(e){}
      updateClearAllState();
    });
  }

  // Bind del botón Limpiar todo
  const clearAllBtn = document.getElementById('clearAllBtn');
  if (clearAllBtn) {
    clearAllBtn.addEventListener('click', (e) => {
      e.preventDefault();
      clearAll();
    });
    // estado inicial
    clearAllBtn.disabled = DetectedStore.list().length === 0;
  }
}

// Intentar ligar inmediatamente (por si el script se carga después de DOMContentLoaded)
try { bindUploadControls(); } catch(e) { /* ignore */ }
document.addEventListener('DOMContentLoaded', bindUploadControls);
// === Módulo de Añadir / Eliminar ingredientes ===
document.addEventListener('DOMContentLoaded', () => {
  const addBtn = document.getElementById('addIngredientBtn');
  const removeBtn = document.getElementById('removeIngredientBtn');
  const box = document.getElementById('addIngredientBox');
  const input = document.getElementById('ingredientSearchInput');
  const sugg = document.getElementById('ingredientSuggestions');
  const listContainer = document.getElementById('detectedIngredientsList');

  // Dataset local de ejemplo (puedes sustituir por una API)
  

  // === Autocomplete básico ===
  // === Autocomplete dinámico desde la API ===
let fetchTimeout = null;
let currentIndex = -1; // para moverte con las flechas
let currentSuggestions = [];

async function updateSuggestions(query) {
  sugg.innerHTML = '';
  currentIndex = -1;
  currentSuggestions = [];

  if (!query.trim()) return;
  const q = query.trim();

  // Debounce: espera 300ms antes de buscar
  if (fetchTimeout) clearTimeout(fetchTimeout);
  fetchTimeout = setTimeout(async () => {
    try {
      const res = await fetch(`/ingredients/api/list/?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error('Error de red');
      const data = await res.json();
      const matches = data.ingredients || [];
      currentSuggestions = matches;

      sugg.innerHTML = '';
      matches.forEach((name, i) => {
        const opt = document.createElement('div');
        opt.textContent = name;
        opt.className = 'suggestion-item';
        opt.style.padding = '4px 6px';
        opt.style.cursor = 'pointer';
        opt.dataset.index = i;

        opt.addEventListener('mouseenter', () => {
          highlightSuggestion(i);
        });

        opt.addEventListener('click', () => {
          addIngredientFromSelection(name);
        });

        sugg.appendChild(opt);
      });

      if (matches.length === 0) {
        const empty = document.createElement('div');
        empty.textContent = 'Sin resultados';
        empty.style.color = '#6b7280';
        empty.style.padding = '4px 6px';
        sugg.appendChild(empty);
      }
    } catch (err) {
      console.error('Error al buscar ingredientes:', err);
    }
  }, 300);
}

function highlightSuggestion(index) {
  const items = sugg.querySelectorAll('.suggestion-item');
  items.forEach((el, i) => {
    el.style.background = i === index ? '#e5e7eb' : 'transparent';
  });
  currentIndex = index;
}

function addIngredientFromSelection(name) {
  if (!name) return;
  DetectedStore.upsert(name, 1.0, 'fresca');
  DetectedStore.save();
  renderIngredientsList(DetectedStore.list());
  if (window.freshSemaphoreUI?.renderIngredientsList)
    window.freshSemaphoreUI.renderIngredientsList(DetectedStore.list());
  box.style.display = 'none';
  input.value = '';
  sugg.innerHTML = '';
  currentIndex = -1;
  currentSuggestions = [];
}

// === Buscar dinámicamente y controlar teclado ===
if (input) {
  input.addEventListener('input', e => updateSuggestions(e.target.value));

  input.addEventListener('keydown', e => {
    const items = sugg.querySelectorAll('.suggestion-item');
    if (e.key === 'ArrowDown' && items.length > 0) {
      e.preventDefault();
      currentIndex = (currentIndex + 1) % items.length;
      highlightSuggestion(currentIndex);
    } else if (e.key === 'ArrowUp' && items.length > 0) {
      e.preventDefault();
      currentIndex = (currentIndex - 1 + items.length) % items.length;
      highlightSuggestion(currentIndex);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Solo aceptar si hay selección válida
      if (currentIndex >= 0 && currentSuggestions[currentIndex]) {
        addIngredientFromSelection(currentSuggestions[currentIndex]);
      } else {
        // si no hay selección, ignorar enter
        console.log('Debe seleccionar un ingrediente existente.');
      }
    } else if (e.key === 'Escape') {
      sugg.innerHTML = '';
      box.style.display = 'none';
    }
  });
}


  // === Mostrar/ocultar caja de añadir ===
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      box.style.display = box.style.display === 'none' ? 'block' : 'none';
      input.focus();
    });
  }

  // === Buscar dinámicamente ===
  

  // === Eliminar ingredientes (por selección directa) ===
  if (removeBtn) {
    removeBtn.addEventListener('click', () => {
      if (!listContainer) return;
      listContainer.querySelectorAll('.ingredient-row, .ingredient-item').forEach(el => {
        const name = el.querySelector('.ingredient-name, span')?.textContent?.trim();
        if (!name) return;

        // Añadir botón “x” si no existe
        if (!el.querySelector('.del-btn')) {
          const btn = document.createElement('button');
          btn.textContent = '✖';
          btn.className = 'del-btn btn-sm';
          // keep it visually small and unobtrusive; primary styles come from CSS
          btn.style.background = 'transparent';
          btn.style.border = 'none';
          btn.style.cursor = 'pointer';
          btn.style.color = '#991b1b';
          btn.style.marginLeft = '8px';
          btn.addEventListener('click', () => {
            DetectedStore.remove(name);
            renderIngredientsList(DetectedStore.list());
            window.freshSemaphoreUI.renderIngredientsList(DetectedStore.list());
          });
          el.appendChild(btn);
        }
      });
    });
  }
});
// === Actualización automática de recetas coincidentes ===
const recipesContainer = document.getElementById('matchingRecipesList');

async function fetchMatchingRecipes() {
  if (!recipesContainer) return;

  const ingredients = DetectedStore.list().map(([name]) => name);
  if (!ingredients.length) {
    recipesContainer.innerHTML = '<p>Sin ingredientes detectados.</p>';
    return;
  }

  try {
    const res = await fetch('/ingredients/api/matching_recipes/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ingredients })
    });
    const data = await res.json();

    const recipes = data.recipes || [];
    if (!recipes.length) {
      recipesContainer.innerHTML = '<p>No se encontraron recetas coincidentes.</p>';
      return;
    }

    recipesContainer.innerHTML = '';
    recipes.forEach(r => {
      const card = document.createElement('div');
      card.className = 'recipe-card';
      card.style.border = '1px solid #ddd';
      card.style.borderRadius = '8px';
      card.style.padding = '8px';
      card.style.marginBottom = '8px';
      card.style.display = 'flex';
      card.style.alignItems = 'center';
      card.style.gap = '10px';
      card.style.background = '#f9fafb';
      card.style.cursor = 'pointer'; // cambia el puntero al pasar
      card.title = `Ver detalles de ${r.nombre}`;
      card.addEventListener('click', () => {
      window.location.href = `/recipe/${r.id}/`;
      });
      const img = document.createElement('img');
      img.src = `/static/media/source/${r.nombre}.jpg`;
      img.alt = r.nombre;
      img.style.width = '80px';
      img.style.height = '80px';
      img.style.objectFit = 'cover';
      img.style.borderRadius = '8px';

      const info = document.createElement('div');
      const title = document.createElement('h4');
      title.textContent = r.nombre;
  const match = document.createElement('p');
  match.textContent = `Coincidencias: ${r.coincidencias} / ${r.total_ingredientes}`;
  match.className = 'match-text';

      info.appendChild(title);
      info.appendChild(match);

      card.appendChild(img);
      card.appendChild(info);
      recipesContainer.appendChild(card);
    });
  } catch (err) {
    console.error('Error al obtener recetas coincidentes:', err);
  }
}

// Observa cambios en el store
const originalSave = DetectedStore.save.bind(DetectedStore);
DetectedStore.save = function() {
  originalSave();
  fetchMatchingRecipes();
};

// Llamada inicial
document.addEventListener('DOMContentLoaded', fetchMatchingRecipes);

document.addEventListener('DOMContentLoaded', async () => {
  const list = document.getElementById('generatedRecipesList');
  if (!list) list.innerHTML;
  
  //try {
  //  const r = await fetch('/ingredients/api/my_generated_recipes/');
  //  if (!r.ok) return;
  //  const data = await r.json();
  //  (data.recipes || []).forEach(renderGeneratedRecipeCard);
  //} catch(e) { console.warn(e); }
});



function renderGeneratedRecipeCard(r) {
  const list = document.getElementById('generatedRecipesList');
  const card = document.createElement('div');
  card.className = 'recipe-card generated';
  card.style.border = '1px solid #bbf7d0';
  card.style.background = '#f0fdf4';
  card.style.borderRadius = '8px';
  card.style.padding = '12px';
  card.style.marginBottom = '10px';

  const h = document.createElement('h4');
  h.textContent = r.nombre;
  const badge = document.createElement('span');
  badge.textContent = ' ✨ Generada por IA';
  badge.style.fontSize = '12px';
  badge.style.marginLeft = '6px';
  h.appendChild(badge);

  // ❌ ya no agregamos <p> con descripción aquí

  const meta = document.createElement('p');
  meta.style.color = '#4b5563';
  meta.textContent = `Porciones: ${r.porciones} • Dificultad: ${r.dificultad || '—'} • País: ${r.pais || '—'}`;

  const btn = document.createElement('button');
  btn.className = 'btn btn-outline-primary';
  btn.textContent = 'Ver detalles';
  btn.addEventListener('click', () => { window.location.href = `/recipe/generated/${r.id}/`; });

  card.append(h, meta, btn);
  list.appendChild(card);
}


// === Generar receta con IA (spinner + render inline) ===
(function(){
  const btn = document.getElementById('generateRecipeBtn');
  const panel = document.getElementById('aiGenerateCard');
  if (!btn || !panel) return;

  btn.addEventListener('click', async () => {
    const ingredients = DetectedStore.list().map(([n]) => n);
    if (!ingredients.length) { alert('No hay ingredientes para generar.'); return; }

    btn.disabled = true;
    const orig = btn.innerHTML;
    btn.innerHTML = 'Cocinando con IA 🍳...';
    const loader = document.createElement('div');
    loader.className = 'loading-ia';
    loader.innerHTML = '<div class="spinner"></div><span>Generando receta...</span>';
    panel.appendChild(loader);

    try {
      const r = await fetch('/ingredients/api/generate_recipe/', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ ingredients })
      });
      if (!r.ok) { const t = await r.text(); console.error(t); alert('No se pudo generar.'); return; }
      const data = await r.json();
      // hide large AI icon and show loader while rendering
      panel.classList.add('hide-ai');
      renderGeneratedRecipeCard(data);
    } catch(e){ console.error(e); alert('Error de red.'); }
    finally { btn.disabled = false; btn.innerHTML = orig; loader.remove(); panel.classList.remove('hide-ai'); }
  });
})();