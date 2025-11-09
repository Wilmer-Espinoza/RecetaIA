// Renderizador de ingredientes con semáforo de frescura
// Espera un array: [["nombre", sim, "fresca|intermedia|no fresca"], ...]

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

    for (const [name, sim, fres] of ingredients) {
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

  // Exponer un método global para integrarlo fácilmente
  window.freshSemaphoreUI = {
    renderIngredientsList
  };
})();
