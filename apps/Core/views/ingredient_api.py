from django.http import JsonResponse
from django.views.decorators.http import require_POST
from django.views.decorators.csrf import csrf_exempt
from PIL import Image
import io
from django.views.decorators.http import require_GET
from apps.Core.models import Ingrediente
from apps.Core.services.vision.inference_pipeline import run_detection_and_freshness
from apps.Core.services.vision.label_mapper import (
    map_label_to_db_candidates,
    find_best_match,
)

from django.db.models import Count, Q
from apps.Core.models import Receta, RecetaIngrediente, Ingrediente
from django.db.models.functions import Lower 
from django.db import transaction
from django.conf import settings
import json
from openai import OpenAI
from apps.Core.models import (
    Ingrediente, UnidadMedida, Categoria, Dificultad, Pais,
    RecetaGenerada, RecetaGeneradaIngrediente, RecetaGeneradaCategoria,
    PasoInstruccionGenerada, HistorialRecetaGenerada
)


# === Parámetros de la Fase 3 ===
THRESHOLD_MATCH = 0.80  # similitud mínima (0.0–1.0) contra BD

# === Familias para semáforo heurístico (nombres en ES, normalizados) ===
FAMILIA_FRESCURA_VERDE = {
    "manzana","platano","pera","fresa","mango","kiwi","uva","uvas","melon","sandia","papaya",
    "naranja","mandarina","limon","lima","cereza","albaricoque","durazno","guayaba","arandano",
    "brocoli","coliflor","zanahoria","pepino","pimiento","tomate","cebolla","ajo","lechuga",
    "espinaca","apio","berenjena","calabacin","calabaza","maiz","chile","guisante","ejote",
    "champinion","seta","mora","higo","coco","caqui","alcachofa","esparrago"
}
FAMILIA_FRESCURA_AMARILLA = {
    "leche","yogur","queso","mantequilla","pepinillo","aceite de oliva"
}
FAMILIA_FRESCURA_ROJA = {
    "pollo","carne de res","cerdo","pescado","camaron","langostino","atun"
}

@require_GET
def list_ingredients(request):
    q = request.GET.get('q', '').strip().lower()
    ingredients = Ingrediente.objects.all()
    if q:
        ingredients = ingredients.filter(nombre_singular__icontains=q)
    names = list(ingredients.values_list('nombre_singular', flat=True)[:20])
    return JsonResponse({"ingredients": names})

def _normalize(s: str) -> str:
    return (s or "").strip().lower()

def _map_model_freshness_to_level(model_simple: str | None) -> str | None:
    """
    Mapea salida del clasificador si existe.
    Acepta EN ('fresh'/'rotten') y ES ('fresco'/'podrido'/'no fresco').
    """
    if not model_simple:
        return None
    ms = _normalize(model_simple)
    if ms in ("fresh","fresco"):
        return "fresca"
    if ms in ("rotten","podrido","no fresco"):
        return "no fresca"
    if ms in ("intermediate","intermedio","intermedia"):
        return "intermedia"
    return None

def _infer_freshness_by_family(ingrediente_es: str) -> str:
    n = _normalize(ingrediente_es)
    if n in FAMILIA_FRESCURA_ROJA:
        return "no fresca"
    if n in FAMILIA_FRESCURA_VERDE:
        return "fresca"
    if n in FAMILIA_FRESCURA_AMARILLA:
        return "intermedia"
    return "intermedia"

def _resolve_freshness(ingrediente_es: str, model_simple: str | None) -> str:
    """
    Prioriza salida del modelo; si no hay, heurística por familia.
    """
    from_model = _map_model_freshness_to_level(model_simple)
    return from_model if from_model else _infer_freshness_by_family(ingrediente_es)

@csrf_exempt
@require_POST
def detect_ingredients_api(request):
    """
    Espera FormData con 'image' (blob).
    Devuelve SOLO ingredientes que existan en la BD con similitud >= THRESHOLD_MATCH,
    y siempre con semáforo de frescura.
    """
    if 'image' not in request.FILES:
        return JsonResponse({"error": "image file missing"}, status=400)

    # 1) Imagen y detección
    img_bytes = request.FILES['image'].read()
    pil_img = Image.open(io.BytesIO(img_bytes)).convert("RGB")

    result = run_detection_and_freshness(pil_img, do_freshness=True)
    detected = result.get("detected", [])
    detected_names = result.get("detected_summary", [])

    # 2) Mapeo y filtro por BD (>= THRESHOLD_MATCH)
    final_ingredients = []   # [["nombre_singular", similitud, "fresca|intermedia|no fresca"], ...]
    debug_skipped = []

    for det in detected:
        label = det.get("label", "")
        model_fresh_simple = det.get("freshness", None)  # 'fresh'/'rotten' o 'fresco'/'podrido'
        candidates_es = map_label_to_db_candidates(label)  # típicamente 1 candidato ES

        if not candidates_es:
            debug_skipped.append({"label": label, "reason": "no_translation"})
            continue

        match = find_best_match(candidates_es, threshold=THRESHOLD_MATCH)
        if not match:
            debug_skipped.append({"label": label, "reason": "below_threshold", "candidates": candidates_es})
            continue

        ingrediente_obj, sim = match
        frescura = _resolve_freshness(ingrediente_obj.nombre_singular, model_fresh_simple)
        final_ingredients.append([ingrediente_obj.nombre_singular, float(sim), frescura])
        grouped = {}
        for name, sim, frescura in final_ingredients:
            key = name.lower()
            if key not in grouped:
                grouped[key] = {
                    "name": name,
                    "frescura": frescura,
                    "sim_max": sim,
                    "count": 1,
                }
            else:
                grouped[key]["count"] += 1
                grouped[key]["sim_max"] = max(grouped[key]["sim_max"], sim)

        # Reconvertir al formato anterior para no romper el front
        final_ingredients = [
            [v["name"], v["sim_max"], v["frescura"]] for v in grouped.values()
        ]
    resp = {
        "ingredients": final_ingredients,   # lo que debe usar el front
        "detected_summary": detected_names,
        "raw_detections": detected,         # opcional (útil en debug)
        "debug_skipped": debug_skipped,     # opcional (útil en debug)
    }
    return JsonResponse(resp)


@csrf_exempt
def matching_recipes(request):
    """
    Retorna recetas ordenadas por cantidad de ingredientes coincidentes
    con los nombres enviados en JSON.
    """
    import json
    try:
        body = json.loads(request.body.decode("utf-8"))
        names = body.get("ingredients", [])
        if not isinstance(names, list):
            return JsonResponse({"error": "Formato inválido"}, status=400)
    except Exception as e:
        return JsonResponse({"error": "JSON inválido"}, status=400)

    # Normalizamos nombres
    normalized = [n.strip().lower() for n in names if n.strip()]
    if not normalized:
        return JsonResponse({"recipes": []})

    # Buscamos IDs de ingredientes válidos
    ing_ids = list(
    Ingrediente.objects
    .annotate(nl=Lower('nombre_singular'))
    .filter(nl__in=normalized)
    .values_list('id', flat=True)
    )
    if not ing_ids:
        ids_set = set()
        for n in normalized:
            ids_set.update(
                Ingrediente.objects
                .filter(nombre_singular__icontains=n)
                .values_list('id', flat=True)[:10]
            )
        ing_ids = list(ids_set)
    if not ing_ids:
        return JsonResponse({"recipes": []})
    # Calculamos coincidencias
    qs = (
        RecetaIngrediente.objects.filter(ingrediente_id__in=ing_ids)
        .values("receta_id")
        .annotate(
            coincidencias=Count("ingrediente_id", distinct=True)
        )
        .order_by("-coincidencias")
    )

    # Obtenemos datos de las recetas
    receta_data = []
    for item in qs:
        receta = Receta.objects.filter(id=item["receta_id"]).first()
        if not receta:
            continue
        receta_data.append({
            "id": receta.id,
            "nombre": receta.nombre,
            "imagen": receta.image_url or "",
            "coincidencias": item["coincidencias"],
            "total_ingredientes": receta.recetaingrediente_set.count(),
        })

    # Orden final: más coincidencias arriba
    receta_data.sort(key=lambda x: x["coincidencias"], reverse=True)

    return JsonResponse({"recipes": receta_data})

@csrf_exempt
def my_generated_recipes(request):
    if not request.user.is_authenticated:
        return JsonResponse({"recipes": []}, status=200)
    rec_ids = HistorialRecetaGenerada.objects.filter(
        usuario=request.user
    ).values_list("receta_generada_id", flat=True)
    qs = RecetaGenerada.objects.filter(id__in=rec_ids)
    data = [{
        "id": r.id,
        "nombre": r.nombre,
        "descripcion": r.descripcion or "",
        "porciones": r.porciones,
        "dificultad": r.dificultad.nivel if r.dificultad else "",
        "pais": r.pais.nombre if r.pais else "",
        "categorias": list(r.categorias.values_list("nombre", flat=True)),
        "is_generated": True
    } for r in qs]
    return JsonResponse({"recipes": data}, status=200)

@csrf_exempt
def generate_recipe(request):
    if request.method != "POST":
        return JsonResponse({"error":"Método no permitido"}, status=405)
    try:
        body = json.loads(request.body.decode("utf-8"))
        names = body.get("ingredients", [])
    except Exception:
        return JsonResponse({"error":"JSON inválido"}, status=400)
    if not isinstance(names, list) or not names:
        return JsonResponse({"error":"Debes enviar 'ingredients' como lista"}, status=400)

    normalized = [str(n).strip().lower() for n in names if str(n).strip()]
    ing_ids = list(
        Ingrediente.objects.annotate(nl=Lower("nombre_singular")).filter(nl__in=normalized)
        .values_list("id", flat=True)
    )
    if not ing_ids:
        ids_set = set()
        for n in normalized:
            ids_set.update(
                Ingrediente.objects.filter(nombre_singular__icontains=n).values_list("id", flat=True)[:10]
            )
        ing_ids = list(ids_set)
    if not ing_ids:
        return JsonResponse({"error":"Ningún ingrediente coincide en BD"}, status=404)

    ing_names = list(Ingrediente.objects.filter(id__in=ing_ids).values_list("nombre_singular", flat=True))

    api_key = getattr(settings, "OPENAI_API_KEY", None)
    if not api_key:
        return JsonResponse({"error":"OPENAI_API_KEY no configurada"}, status=500)

    client = OpenAI(api_key=api_key)

    system_msg = "Eres un chef experto. Devuelve SIEMPRE JSON válido con las claves esperadas."
    user_msg = f"""
Genera UNA receta usando principalmente estos ingredientes: {", ".join(ing_names)}.
Devuelve JSON con:
nombre, descripcion, porciones(int), duracion(int, minutos), dificultad("Baja"|"Media"|"Alta"),
pais(texto), categorias([string]), ingredientes([{{
  "nombre": string, "cantidad": number, "unidad": string
}}]), pasos([string]).
""".strip()

    try:
        resp = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role":"system","content":system_msg},{"role":"user","content":user_msg}],
            response_format={"type":"json_object"},
        )
        data = json.loads(resp.choices[0].message.content)
    except Exception as e:
        return JsonResponse({"error":f"Falla IA: {e}"}, status=502)

    required = ["nombre","descripcion","porciones","duracion","dificultad","pais","categorias","ingredientes","pasos"]
    if not all(k in data for k in required):
        return JsonResponse({"error":"La IA no devolvió las claves esperadas"}, status=502)

    nombre = (data.get("nombre") or "Receta generada").strip()
    descripcion = (data.get("descripcion") or "").strip()
    porciones = int(data.get("porciones") or 2)
    duracion = int(data.get("duracion") or 0)
    dificultad_txt = (data.get("dificultad") or "Media").strip()
    pais_txt = (data.get("pais") or "").strip()
    categorias_list = data.get("categorias") or []
    ingredientes_list = data.get("ingredientes") or []
    pasos_list = data.get("pasos") or []

    dif_obj, _ = Dificultad.objects.get_or_create(nivel=dificultad_txt)
    pais_obj = None
    if pais_txt:
        pais_obj, _ = Pais.objects.get_or_create(nombre=pais_txt)

    with transaction.atomic():
        receta = RecetaGenerada.objects.create(
            nombre=nombre, descripcion=descripcion, porciones=porciones,
            dificultad=dif_obj, pais=pais_obj
        )
        # Categorías
        for c in categorias_list:
            cname = str(c).strip()
            if not cname: continue
            cat, _ = Categoria.objects.get_or_create(nombre=cname)
            RecetaGeneradaCategoria.objects.create(receta_generada=receta, categoria=cat)
        # Ingredientes
        for ing in ingredientes_list:
            iname = str(ing.get("nombre","")).strip()
            if not iname: continue
            try:
                cantidad = float(ing.get("cantidad")) if ing.get("cantidad") is not None else None
            except: cantidad = None
            unidad_txt = str(ing.get("unidad","")).strip() or None

            ing_obj = Ingrediente.objects.filter(nombre_singular__iexact=iname).first() \
                  or Ingrediente.objects.filter(nombre_singular__icontains=iname).first() \
                  or Ingrediente.objects.create(nombre_singular=iname)
            um_obj = UnidadMedida.objects.get_or_create(nombre=unidad_txt)[0] if unidad_txt else None

            RecetaGeneradaIngrediente.objects.create(
                receta_generada=receta, ingrediente=ing_obj,
                cantidad=cantidad, unidad_medida=um_obj
            )
        # Pasos
        for i, paso in enumerate(pasos_list, start=1):
            ptxt = str(paso).strip()
            if not ptxt: continue
            PasoInstruccionGenerada.objects.create(receta_generada=receta, orden=i, texto=ptxt)

        # Historial por usuario
        if request.user.is_authenticated:
            HistorialRecetaGenerada.objects.create(usuario=request.user, receta_generada=receta)

    return JsonResponse({
        "id": receta.id,
        "nombre": receta.nombre,
        "descripcion": receta.descripcion or "",
        "porciones": receta.porciones,
        "dificultad": receta.dificultad.nivel if receta.dificultad else "",
        "pais": receta.pais.nombre if receta.pais else "",
        "categorias": [rc.categoria.nombre for rc in receta.recetageneradacategoria_set.all()],
        "ingredientes": [
            {
                "nombre": ri.ingrediente.nombre_singular,
                "cantidad": ri.cantidad,
                "unidad": (ri.unidad_medida.nombre if ri.unidad_medida else "")
            } for ri in receta.recetageneradaingrediente_set.all()
        ],
        "pasos": [p.texto for p in receta.pasoinstrucciongenerada_set.all()],
        "is_generated": True
    }, status=201)