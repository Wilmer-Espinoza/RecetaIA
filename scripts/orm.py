import os
import csv
import os
import sys
import django

# === CONFIGURAR DJANGO ===
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.append(BASE_DIR)

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "Recetai.settings")  # ajusta si tu módulo de settings tiene otro nombre
django.setup()
from django.db import transaction
from apps.Core.models import Receta  # ajusta si tu app tiene otro nombre

# Ruta donde están las imágenes
IMG_DIR = "static/media/source"
# Ruta del CSV con las recetas exportadas
CSV_PATH = "_Core_receta__202511041826.csv"
# Archivo donde se guardarán las recetas sin imagen
LOG_PATH = "faltantes.csv"

@transaction.atomic
def actualizar_imagenes():
    not_found = []
    total = 0
    updated = 0

    # Verificar si el CSV existe
    if not os.path.exists(CSV_PATH):
        print(f"❌ No se encontró el archivo CSV en: {CSV_PATH}")
        return

    # Leer el CSV con encoding UTF-8
    with open(CSV_PATH, encoding="utf-8") as csvfile:
        reader = csv.DictReader(csvfile)
        for row in reader:
            total += 1
            nombre = row["nombre"]
            image_filename = f"{nombre}.jpg"
            image_path = os.path.join(IMG_DIR, image_filename)

            try:
                receta = Receta.objects.get(nombre=nombre)
                if os.path.exists(image_path):
                    receta.image_url = image_path
                    receta.save(update_fields=["image_url"])
                    updated += 1
                    print(f"✅ Imagen asignada a: {nombre}")
                else:
                    not_found.append(nombre)
                    print(f"⚠️ No se encontró imagen para: {nombre}")
            except Receta.DoesNotExist:
                print(f"❌ No existe receta en la BD: {nombre}")

    # Guardar log CSV con las recetas sin imagen
    if not_found:
        with open(LOG_PATH, "w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["nombre"])
            for n in not_found:
                writer.writerow([n])
        print(f"\n📄 Archivo '{LOG_PATH}' creado con {len(not_found)} recetas sin imagen.")

    # Mostrar resumen
    print("\n--- RESUMEN ---")
    print(f"Total procesadas: {total}")
    print(f"Actualizadas: {updated}")
    print(f"Sin imagen: {len(not_found)}")

# Ejecutar función principal
if __name__ == "__main__":
    actualizar_imagenes()
