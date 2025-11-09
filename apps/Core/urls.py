from django.urls import path
from .views import home_view, recipes_view, recipe_detail_view, ingredient_recognition_view, ingredient_recognition_results_view, saved_recipes_view
from .views import home_view, recipes_view, recipe_detail_view, ingredient_recognition_view, ingredient_recognition_results_view, saved_recipes_view
from .views.recipe_views import toggle_favorite_view
from .views.ingredient_api import detect_ingredients_api,list_ingredients,matching_recipes
from .views.ingredient_api import matching_recipes, generate_recipe, my_generated_recipes
from .views.recipe_views import recipe_generated_detail_view
from .views.recipe_views import toggle_generated_favorite_view
app_name = 'core'

urlpatterns = [
    path('home/', home_view, name='home'),
    path('recipes/', recipes_view, name='recipes'),
    path('recipe/<int:pk>/', recipe_detail_view, name='recipe_detail'),
    path('ingredients/', ingredient_recognition_view, name='ingredient_recognition'),
    path('ingredients/results/', ingredient_recognition_results_view, name='ingredient_recognition_results'),
    path('ingredients/api/detect/', detect_ingredients_api, name='api_vision_detect'),
    path("saved/", saved_recipes_view, name="saved_recipes"),
    path('recipe/<int:pk>/favorite/', toggle_favorite_view, name='toggle_favorite'),
    path("ingredients/api/list/", list_ingredients, name="ingredient_list"),
    path("ingredients/api/matching_recipes/", matching_recipes, name="matching_recipes"),
    path("ingredients/api/matching_recipes/", matching_recipes, name="matching_recipes"),
    path("ingredients/api/generate_recipe/", generate_recipe, name="generate_recipe"),
    path("ingredients/api/my_generated_recipes/", my_generated_recipes, name="my_generated_recipes"),
    path("recipe/generated/<int:pk>/", recipe_generated_detail_view, name="recipe_generated_detail"),
    path("recipe/generated/<int:pk>/favorite/", toggle_generated_favorite_view, name="toggle_generated_favorite"),
]

