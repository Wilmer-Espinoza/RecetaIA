import unicodedata
import re
from typing import List, Optional, Tuple

from django.contrib.postgres.search import TrigramSimilarity
from apps.Core.models import Ingrediente

# ------------------- Normalización -------------------

STOPWORDS = {
    'gramos','g','ml','mililitros','litro','litros','taza','tazas','cucharada','cucharadas',
    'sopera','postre','mitad','media','libra','libras','paquete','atado','copita','chorro',
    'botella','bote','sobre','sobres','centimetros','cm','cubicos','cc','kilogramo',
    'kilogramos','kg','barra','barras','puñado','medio','y','de','el','la','los','las',
    'al','del','a','s','(s)'
}

def _strip_accents(s: str) -> str:
    if not s:
        return s
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')

def _normalize_token_stream(text: str) -> List[str]:
    text = text.lower()
    text = re.sub(r'[^a-záéíóúñü\s/]', ' ', text)
    tokens = [t for t in text.split() if t and t not in STOPWORDS]
    return tokens

def normalizar_es(nombre: str) -> str:
    if not nombre:
        return ""
    txt = _strip_accents(nombre.strip().lower())
    tokens = _normalize_token_stream(txt)
    return " ".join(tokens).strip()

def normalizar_en(nombre: str) -> str:
    if not nombre:
        return ""
    txt = _strip_accents(nombre.strip().lower())
    txt = re.sub(r'\s+', ' ', txt)
    return txt

# ------------------- Traducciones EN -> ES -------------------
# Ajusta los valores para que coincidan EXACTAMENTE con tu BD en nombre_singular.

EN_TO_ES = {
    # frutos secos
    "almond": "almendra",

    # frutas
    "apple": "manzana",
    "apricot": "albaricoque",
    "avocado": "aguacate",
    "banana": "platano",
    "blackberry": "mora",
    "blueberry": "arandano",
    "cantaloup": "melon", "cantaloupe": "melon",
    "cherry": "cereza",
    "clementine": "clementina",
    "coconut": "coco", "cocoanut": "coco",
    "date": "datil", "date fruit": "datil",
    "fig": "higo", "fig fruit": "higo",
    "grape": "uva",
    "kiwi": "kiwi", "kiwi fruit": "kiwi",
    "lime": "lima",
    "mandarin orange": "mandarina",
    "melon": "melon",
    "orange": "naranja", "orange fruit": "naranja",
    "papaya": "papaya",
    "peach": "durazno",
    "pear": "pera",
    "persimmon": "caqui",
    "strawberry": "fresa",
    "watermelon": "sandia",

    # verduras / hortalizas
    "artichoke": "alcachofa",
    "asparagus": "esparrago",
    "bell pepper": "pimiento", "capsicum": "pimiento",
    "broccoli": "brocoli",
    "brussels sprouts": "coles de bruselas",
    "carrot": "zanahoria",
    "cauliflower": "coliflor",
    "cayenne": "pimienta de cayena", "cayenne spice": "pimienta de cayena",
    "cayenne pepper": "pimienta de cayena", "red pepper": "pimiento rojo",
    "celery": "apio",
    "chili": "chile", "chili vegetable": "chile", "chili pepper": "chile",
    "chilli": "chile", "chili pepper vegetable": "chile", "chilly": "chile",
    "cucumber": "pepino", "cuke": "pepino",
    "edible corn": "maiz", "corn": "maiz", "maize": "maiz",
    "eggplant": "berenjena", "aubergine": "berenjena",
    "garlic": "ajo", "ail": "ajo",
    "ginger": "jengibre", "gingerroot": "jengibre",
    "gourd": "calabaza",
    "green bean": "ejote",  # ajusta a "judia verde" si tu BD lo usa
    "green onion": "cebolla verde", "spring onion": "cebolla verde", "scallion": "cebolla verde",
    "mushroom": "champinion",  # ajusta a "seta" si así está en tu BD
    "onion": "cebolla",
    "pea": "guisante", "pea food": "guisante",
    "pickle": "pepinillo",
    "pumpkin": "calabaza",
    "sweet potato": "batata",  # o "camote"
    "tomato": "tomate",
    "turnip": "nabo",
    "zucchini": "calabacin", "courgette": "calabacin",

    # proteínas vegetales
    "chickpea": "garbanzo", "garbanzo": "garbanzo",
    "bean curd": "tofu", "tofu": "tofu",

    # otros
    "olive oil": "aceite de oliva",
}

def translate_label_en_to_es(label_en: str) -> Optional[str]:
    """
    Recibe el label del modelo (posibles sinónimos con '/').
    Devuelve el ES canónico que coincida con tu BD, o None si no hay traducción.
    """
    if not label_en:
        return None
    raw = normalizar_en(label_en)
    parts = [p.strip() for p in raw.split('/') if p.strip()]
    for p in parts:
        if p in EN_TO_ES:
            return normalizar_es(EN_TO_ES[p])
    if raw in EN_TO_ES:
        return normalizar_es(EN_TO_ES[raw])
    return None

def map_label_to_db_candidates(raw_label: str) -> List[str]:
    es = translate_label_en_to_es(raw_label)
    return [es] if es else []

def find_best_match(candidates_es: List[str], threshold: float = 0.80) -> Optional[Tuple[Ingrediente, float]]:
    """
    Devuelve la mejor coincidencia (Ingrediente, similitud) con sim >= threshold.
    Usa trigram; si nada supera, intenta icontains → sim=1.0.
    """
    best: Optional[Tuple[Ingrediente, float]] = None
    for c in candidates_es:
        if not c:
            continue
        c_norm = normalizar_es(c)
        qs = (
            Ingrediente.objects
            .annotate(sim=TrigramSimilarity('nombre_singular', c_norm))
            .filter(sim__gte=threshold)
            .order_by('-sim')
        )
        for ing in qs[:1]:
            sim = float(getattr(ing, 'sim', 0.0) or 0.0)
            if best is None or sim > best[1]:
                best = (ing, sim)

        if best is None:
            exact = Ingrediente.objects.filter(nombre_singular__icontains=c_norm)[:1]
            if exact:
                best = (exact[0], 1.0)
    return best
