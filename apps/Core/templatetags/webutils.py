from django import template

register = template.Library()

@register.filter(name="web_url")
def web_url(value: str) -> str:
    """Normaliza rutas de archivo para usarlas como URL en HTML.
    - Cambia backslashes por forward slashes
    - Asegura prefijo '/' para rutas relativas
    - No toca URLs absolutas (http/https)
    """
    if not value:
        return value
    v = str(value).strip()
    if v.startswith("http://") or v.startswith("https://"):
        return v
    v = v.replace("\\", "/")
    # Eliminar dobles slashes del medio, manteniendo el prefijo si ya tiene
    while "//" in v:
        v = v.replace("//", "/")
    if not v.startswith("/"):
        v = "/" + v
    return v
