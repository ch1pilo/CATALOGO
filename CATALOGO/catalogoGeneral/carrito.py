"""Carrito: el navegador solo guarda ids y cantidades; aquí se revalida todo contra la BD.

Precio, nombre, talla y color que se muestran o se mandan por WhatsApp salen SIEMPRE de la base de datos.
Estado de stock (como lo guarda el panel): 0 Disponible, 1 Pocas unidades, 2 Agotado, 3 Próximamente.
"""
import json
from decimal import Decimal
from urllib.parse import quote

from django.http import JsonResponse
from django.templatetags.static import static
from django.views.decorators.http import require_GET, require_POST

from .models import ConfiguracionTienda, Producto

STOCK_AGOTADO = 2
MAX_CANTIDAD = 20      # tope por línea
MAX_LINEAS = 50        # tope de líneas por pedido
CENTAVOS = Decimal('0.01')


def _dinero(valor):
    return str(Decimal(valor).quantize(CENTAVOS))


def _precio_actual(producto):
    """Precio de venta: el de oferta si existe (igual que el resto del sitio), si no el normal."""
    return producto.precio_descuento or producto.precio


def _imagen(producto, color_id=None):
    imagenes = list(producto.imagenes.all())
    if color_id is not None:
        imagenes = [i for i in imagenes if i.color_id == color_id] or imagenes
    return imagenes[0].imagen.url if imagenes else static('img/logoPng.webp')


def _entero(valor, permitir_nulo=False):
    """Entero estricto: acepta int o texto de dígitos; rechaza bool, decimales y basura (devuelve False)."""
    if valor is None or valor == '':
        return None if permitir_nulo else False
    if isinstance(valor, bool):
        return False
    if isinstance(valor, int):
        return valor
    if isinstance(valor, str) and valor.isdigit():
        return int(valor)
    return False


def _consulta_productos(ids):
    return (Producto.objects.filter(id__in=ids, activo=True)
            .select_related('modelo__marca')
            .prefetch_related('colores', 'tallas', 'imagenes'))


def validar_items(items):
    """Valida los ítems contra la BD. Devuelve (lineas_validas, invalidos, total)."""
    parseados = []
    for it in items:
        if not isinstance(it, dict):
            parseados.append((False, None, None, False))
            continue
        parseados.append((
            _entero(it.get('producto')),
            _entero(it.get('talla'), permitir_nulo=True),
            _entero(it.get('color'), permitir_nulo=True),
            _entero(it.get('cantidad')),
        ))
    ids = {p for p, _, _, _ in parseados if p}
    productos = {p.id: p for p in _consulta_productos(ids)}

    lineas, invalidos, total = [], [], Decimal('0')
    for pid, talla_id, color_id, cantidad in parseados:
        base = {'producto': pid or None, 'talla': talla_id or None, 'color': color_id or None}

        def rechazar(motivo, mensaje, producto=None):
            datos = dict(base, motivo=motivo, mensaje=mensaje)
            if producto is not None:
                datos['marca'] = producto.modelo.marca.nombre
                datos['nombre'] = producto.modelo.nombre
                datos['imagen'] = _imagen(producto)
            invalidos.append(datos)

        producto = productos.get(pid) if pid else None
        if producto is None:
            rechazar('producto', 'Este producto ya no está disponible.')
            continue
        if producto.stock == STOCK_AGOTADO:
            rechazar('agotado', 'Producto agotado.', producto)
            continue
        if cantidad is False or not 1 <= cantidad <= MAX_CANTIDAD:
            rechazar('cantidad', f'La cantidad debe estar entre 1 y {MAX_CANTIDAD}.', producto)
            continue
        if talla_id is False or color_id is False:
            rechazar('opcion', 'Talla o color no válidos.', producto)
            continue

        tallas = {t.id: t for t in producto.tallas.all()}
        colores = {c.id: c for c in producto.colores.all()}
        talla = color = None
        if tallas:
            talla = tallas.get(talla_id)
            if talla is None:
                rechazar('talla', 'Elige una talla válida para este producto.', producto)
                continue
        elif talla_id is not None:
            rechazar('talla', 'Este producto no maneja tallas.', producto)
            continue
        if colores:
            color = colores.get(color_id)
            if color is None:
                rechazar('color', 'Elige un color válido para este producto.', producto)
                continue
        elif color_id is not None:
            rechazar('color', 'Este producto no maneja colores.', producto)
            continue

        precio = _precio_actual(producto)
        subtotal = precio * cantidad
        total += subtotal
        lineas.append({
            'producto': producto.id,
            'talla': talla.id if talla else None,
            'color': color.id if color else None,
            'cantidad': cantidad,
            'marca': producto.modelo.marca.nombre,
            'nombre': producto.modelo.nombre,
            'talla_valor': talla.valor if talla else '',
            'color_nombre': color.nombre if color else '',
            'color_hex': color.codigo_hex if color else '',
            'imagen': _imagen(producto, color.id if color else None),
            'precio': _dinero(precio),
            'precio_anterior': _dinero(producto.precio) if producto.precio_descuento else None,
            'subtotal': _dinero(subtotal),
        })
    return lineas, invalidos, total


def armar_mensaje(lineas, total):
    texto = ['Hola EMPI Shoes, quiero hacer este pedido:', '']
    for n, ln in enumerate(lineas, 1):
        texto.append(f"{n}. {ln['marca']} {ln['nombre']}")
        detalle = []
        if ln['talla_valor']:
            detalle.append(f"Talla: {ln['talla_valor']}")
        if ln['color_nombre']:
            detalle.append(f"Color: {ln['color_nombre']}")
        detalle.append(f"Cantidad: {ln['cantidad']}")
        texto.append('   ' + ' | '.join(detalle))
        texto.append(f"   ${ln['precio']} c/u = ${ln['subtotal']}")
    texto += ['', f'Total: ${_dinero(total)}', '', 'Quedo atento a la confirmación. Gracias.']
    return '\n'.join(texto)


@require_POST
def carrito_validar(request):
    """Recibe {"items": [{producto, talla, color, cantidad}]}; devuelve líneas con precio de la BD,
    los ítems inválidos y, si todo es válido, la URL de WhatsApp con el número de la configuración."""
    try:
        datos = json.loads(request.body or b'{}')
    except (ValueError, UnicodeDecodeError):
        return JsonResponse({'ok': False, 'error': 'json'}, status=400)
    items = datos.get('items') if isinstance(datos, dict) else None
    if not isinstance(items, list) or not items or len(items) > MAX_LINEAS:
        return JsonResponse({'ok': False, 'error': 'items'}, status=400)

    lineas, invalidos, total = validar_items(items)
    respuesta = {
        'ok': bool(lineas) and not invalidos,
        'items': lineas,
        'invalidos': invalidos,
        'total': _dinero(total),
        'cantidad': sum(ln['cantidad'] for ln in lineas),
        'url_wa': None,
    }
    if respuesta['ok']:
        numero = ConfiguracionTienda.obtener().whatsapp
        if not numero:
            return JsonResponse({'ok': False, 'error': 'sin_whatsapp'}, status=503)
        mensaje = armar_mensaje(lineas, total)
        respuesta['url_wa'] = f'https://wa.me/{numero}?text={quote(mensaje, safe="")}'
    return JsonResponse(respuesta)


@require_GET
def carrito_producto(request, producto_id):
    """Opciones reales de un producto (colores, tallas, precio) para la hoja "Agregar"."""
    producto = _consulta_productos([producto_id]).first()
    if producto is None:
        return JsonResponse({'error': 'producto'}, status=404)
    if producto.stock == STOCK_AGOTADO:
        return JsonResponse({'error': 'agotado'}, status=409)
    return JsonResponse({
        'id': producto.id,
        'marca': producto.modelo.marca.nombre,
        'nombre': producto.modelo.nombre,
        'precio': _dinero(_precio_actual(producto)),
        'precio_anterior': _dinero(producto.precio) if producto.precio_descuento else None,
        'imagen': _imagen(producto),
        'colores': [{'id': c.id, 'nombre': c.nombre, 'hex': c.codigo_hex, 'imagen': _imagen(producto, c.id)}
                    for c in producto.colores.all()],
        'tallas': [{'id': t.id, 'valor': t.valor}
                   for t in sorted(producto.tallas.all(), key=lambda t: (t.orden, t.id))],
        'max_cantidad': MAX_CANTIDAD,
    })
