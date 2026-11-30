from .models import Marca, Color, ConfiguracionTienda

def catalogos_context(request):
    return {
        'todas_marcas': Marca.objects.filter(activo=True),
        'todos_colores': Color.objects.filter(activo=True),
    }

def config_tienda_context(request):
    """Expone la configuración de la tienda (p. ej. el WhatsApp) a todos los templates."""
    return {'config_tienda': ConfiguracionTienda.obtener()}
