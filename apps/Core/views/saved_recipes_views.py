from django.shortcuts import render
from django.contrib.auth.decorators import login_required
from django.db.models import Prefetch
from apps.Core.models import RecetaFavorita, HistorialRecetaGenerada, RecetaGenerada, RecetaGeneradaFavorita


@login_required
def saved_recipes_view(request):
    # Favoritas "normales"
    normal_favs = [{
        "id": fav.receta.id,
        "name": fav.receta.nombre,
        "is_generated": False,
        "url": f"/recipe/{fav.receta.id}/",
        "difficulty": getattr(fav.receta.dificultad, "nivel", "") if fav.receta.dificultad else "",
        "country": getattr(fav.receta.pais, "nombre", "") if fav.receta.pais else "",
        "portions": fav.receta.porciones or "",
        "time": fav.receta.duracion or "",
        "image": fav.receta.image_url or "",
    } for fav in RecetaFavorita.objects.select_related("receta").filter(usuario=request.user)]

    # Favoritas "generadas"
    generated_favs = [{
        "id": fav.receta_generada.id,
        "name": fav.receta_generada.nombre,
        "is_generated": True,
        "url": f"/recipe/generated/{fav.receta_generada.id}/",
        "difficulty": getattr(fav.receta_generada.dificultad, "nivel", "") if fav.receta_generada.dificultad else "",
        "country": getattr(fav.receta_generada.pais, "nombre", "") if fav.receta_generada.pais else "",
        "portions": fav.receta_generada.porciones or "",
        "time": getattr(fav.receta_generada, "duracion", "") or "",
        "image": "",  # si no manejas imagen para generadas
    } for fav in RecetaGeneradaFavorita.objects.select_related("receta_generada").filter(usuario=request.user)]

    # Unificadas (sin ordenar específico, lo dejamos libre)
    favorite_recipes = normal_favs + generated_favs

    # Historial de IA (como estaba)
    ai_history = [{
        "id": item.receta_generada.id,
        "name": item.receta_generada.nombre,
        "url": f"/recipe/generated/{item.receta_generada.id}/",
        "date": getattr(item.receta_generada, "created_at", None) and item.receta_generada.created_at.strftime("%d %b %Y") or "",
        "time": getattr(item.receta_generada, "duracion", "") or "",
        "portions": getattr(item.receta_generada, "porciones", "") or "",
    } for item in HistorialRecetaGenerada.objects.select_related("receta_generada").filter(usuario=request.user)]

    context = {
        "favorite_recipes": favorite_recipes,
        "ai_history": ai_history,
    }
    return render(request, "core/saved_recipes/saved_recipes.html", context)