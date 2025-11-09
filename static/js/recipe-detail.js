// Recipe Detail Functionality (limpio)
document.addEventListener("DOMContentLoaded", function () {
  // Función utilitaria para obtener la cookie CSRF
  function getCookie(name) {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) return parts.pop().split(';').shift();
    return null;
  }

  // Toggle favorito mediante llamada POST
  async function toggleFavorite(recipeId, button) {
    if (button) button.disabled = true;
    try {
    const isGenerated = button && button.dataset.generated === "1";

    // 👇 Según el tipo, apuntar al endpoint correcto
    const url = isGenerated
      ? `/recipe/generated/${recipeId}/favorite/`
      : `/recipe/${recipeId}/favorite/`;

      const res = await fetch(url, {
      method: "POST",
      headers: { "X-CSRFToken": getCookie("csrftoken") },
    });

      if (res.status === 401) {
        window.location.href = `/auth/login/?next=${encodeURIComponent(window.location.pathname)}`;
        return;
      }

      if (!res.ok) {
        let errMsg = 'Error al guardar favorito';
        try {
          const errJson = await res.json();
          if (errJson && errJson.error) errMsg = errJson.error;
        } catch (e) {}
        throw new Error(errMsg);
      }

      let data = null;
      try {
        data = await res.json();
      } catch (e) {
        throw new Error('Respuesta inválida del servidor');
      }

      if (data.is_favorite) {
        button.classList.add('active');
        button.innerHTML = '<i class="fas fa-star"></i> Receta guardada';
      } else {
        button.classList.remove('active');
        button.innerHTML = '<i class="far fa-star"></i> Guardar receta';
      }
    } catch (e) {
      console.error(e);
      alert('No se pudo guardar la receta. Intenta de nuevo.');
    } finally {
      if (button) button.disabled = false;
    }
  }

  // Conectar el botón de guardar receta
  const saveButton = document.querySelector('.btn-save-recipe');
  if (saveButton) {
    saveButton.addEventListener('click', function () {
      const recipeId = this.getAttribute('data-recipe-id');
      toggleFavorite(recipeId, this);
    });
  }
  
});
  
