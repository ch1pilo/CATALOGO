import os
import shutil
import tempfile
from io import BytesIO

from django.contrib.auth.models import User
from django.contrib.messages import get_messages
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from PIL import Image

from .models import Color, ImagenProducto, Marca, Modelo, Producto, Talla, TipoMarca

MEDIA_TMP = tempfile.mkdtemp(prefix='catalogo_test_media_')


def _bytes(img, fmt, **kw):
    b = BytesIO()
    img.save(b, format=fmt, **kw)
    return b.getvalue()


def foto_pequena(nombre='p.png', color=(200, 30, 30)):
    return SimpleUploadedFile(nombre, _bytes(Image.new('RGB', (300, 200), color), 'PNG'), 'image/png')


def foto_grande_exif(nombre='grande.jpg'):
    img = Image.new('RGB', (4000, 3000), (10, 120, 200))
    exif = Image.Exif()
    exif[0x0112] = 6  # rotar 90 grados al mostrar
    return SimpleUploadedFile(nombre, _bytes(img, 'JPEG', exif=exif), 'image/jpeg')


def foto_png_alfa(nombre='alfa.png'):
    img = Image.new('RGBA', (500, 500), (0, 0, 0, 0))
    for x in range(100, 400):
        for y in range(100, 400):
            img.putpixel((x, y), (255, 0, 0, 255))
    return SimpleUploadedFile(nombre, _bytes(img, 'PNG'), 'image/png')


@override_settings(MEDIA_ROOT=MEDIA_TMP)
class VariasFotosPorColorTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA_TMP, ignore_errors=True)

    def setUp(self):
        tipo = TipoMarca.objects.create(nombre='Calzado')
        marca = Marca.objects.create(nombre='MarcaX')
        marca.tipoProducto.add(tipo)
        self.modelo = Modelo.objects.create(marca=marca, nombre='ModeloX')
        self.modelo.tipoProducto.add(tipo)
        self.rojo = Color.objects.create(nombre='Rojo', codigo_hex='#FF0000')
        self.azul = Color.objects.create(nombre='Azul', codigo_hex='#0000FF')
        self.talla = Talla.objects.create(valor='40', tipo='NUM')
        User.objects.create_user('admin', password='x')
        self.client.login(username='admin', password='x')

    def _crear(self):
        data = {
            'modelo': self.modelo.id,
            'colores': f'{self.rojo.id},{self.azul.id}',
            'tallas': str(self.talla.id),
            'precio': '50', 'descuento': '', 'stock': '0',
            f'imagen_color_{self.rojo.id}': [foto_grande_exif(), foto_png_alfa(), foto_pequena('c.png')],
            f'imagen_color_{self.azul.id}': [foto_pequena('d.png'), foto_pequena('e.png'), foto_pequena('f.png')],
        }
        r = self.client.post(reverse('guardar_producto'), data)
        self.assertEqual(r.status_code, 200, r.content[:300])
        return Producto.objects.get()

    def _editar(self, color, archivos):
        p = Producto.objects.get()
        data = {
            'modelo_id': self.modelo.id,
            'colores_ids': f'{self.rojo.id},{self.azul.id}',
            'tallas_ids': str(self.talla.id),
            'precio': '50', 'precio_descuento': '', 'stock': '0', 'activo': 'true',
            f'imagen_color_{color.id}': archivos,
        }
        return self.client.post(reverse('actualizar_producto', args=[p.id]), data)

    def test_crear_convierte_a_webp_redimensiona_y_ordena(self):
        p = self._crear()
        rojas = list(p.imagenes.filter(color=self.rojo))
        azules = list(p.imagenes.filter(color=self.azul))
        self.assertEqual(len(rojas), 3)
        self.assertEqual(len(azules), 3)
        self.assertEqual([i.orden for i in rojas], [0, 1, 2])
        for img in rojas + azules:
            self.assertTrue(img.imagen.name.endswith('.webp'), img.imagen.name)
            self.assertTrue(os.path.exists(img.imagen.path))
            with Image.open(img.imagen.path) as im:
                self.assertEqual(im.format, 'WEBP')
                self.assertLessEqual(max(im.size), 1600)
        # grande 4000x3000 con EXIF 6 -> 3000x4000 -> 1200x1600
        with Image.open(rojas[0].imagen.path) as im:
            self.assertEqual(im.size, (1200, 1600))
        # PNG con transparencia conserva RGBA
        with Image.open(rojas[1].imagen.path) as im:
            self.assertEqual(im.mode, 'RGBA')
            self.assertEqual(im.getpixel((5, 5))[3], 0)
        # pequena no se agranda
        with Image.open(rojas[2].imagen.path) as im:
            self.assertEqual(im.size, (300, 200))
        # principal = la primera de cada color
        self.assertEqual([i.es_principal for i in rojas], [True, False, False])
        self.assertEqual([i.es_principal for i in azules], [True, False, False])

    def test_editar_suma_y_limita_a_seis_con_mensaje(self):
        p = self._crear()
        self._editar(self.rojo, [foto_pequena('g.png'), foto_pequena('h.png')])
        self.assertEqual(p.imagenes.filter(color=self.rojo).count(), 5)
        self.assertEqual(p.imagenes.filter(color=self.azul).count(), 3)  # no se tocan
        ordenes = [i.orden for i in p.imagenes.filter(color=self.rojo)]
        self.assertEqual(ordenes, [0, 1, 2, 3, 4])

        r = self._editar(self.rojo, [foto_pequena('i.png'), foto_pequena('j.png'), foto_pequena('k.png')])
        self.assertEqual(p.imagenes.filter(color=self.rojo).count(), 6)
        self.assertEqual(r.status_code, 302)
        self.assertEqual(r.url, reverse('editar_producto', args=[p.id]))
        msgs = [str(m) for m in get_messages(r.wsgi_request)]
        self.assertTrue(any('máximo es 6' in m and 'omitieron 2' in m for m in msgs), msgs)

        # ya con 6: todo se omite
        self._editar(self.rojo, [foto_pequena('l.png')])
        self.assertEqual(p.imagenes.filter(color=self.rojo).count(), 6)

    def test_archivo_que_no_es_imagen_se_salta_con_aviso(self):
        p = self._crear()
        falso = SimpleUploadedFile('malo.jpg', b'esto no es una imagen', 'image/jpeg')
        r = self._editar(self.azul, [falso, foto_pequena('ok.png')])
        self.assertEqual(p.imagenes.filter(color=self.azul).count(), 4)
        msgs = [str(m) for m in get_messages(r.wsgi_request)]
        self.assertTrue(any('malo.jpg' in m for m in msgs), msgs)

    def test_eliminar_foto_borra_archivo_registro_y_reasigna_principal(self):
        p = self._crear()
        principal = p.imagenes.filter(color=self.rojo).first()
        siguiente = p.imagenes.filter(color=self.rojo)[1]
        ruta = principal.imagen.path
        self.assertTrue(os.path.exists(ruta))

        r = self.client.post(reverse('eliminar_imagen_producto', args=[principal.id]))
        self.assertEqual(r.status_code, 200)
        datos = r.json()
        self.assertTrue(datos['ok'])
        self.assertEqual(datos['restantes'], 2)
        self.assertEqual(datos['principal_id'], siguiente.id)
        self.assertFalse(os.path.exists(ruta))
        self.assertFalse(ImagenProducto.objects.filter(id=principal.id).exists())
        siguiente.refresh_from_db()
        self.assertTrue(siguiente.es_principal)
        self.assertEqual(p.imagenes.filter(color=self.rojo, es_principal=True).count(), 1)

    def test_eliminar_por_get_se_rechaza(self):
        p = self._crear()
        img = p.imagenes.first()
        r = self.client.get(reverse('eliminar_imagen_producto', args=[img.id]))
        self.assertEqual(r.status_code, 405)
        self.assertTrue(ImagenProducto.objects.filter(id=img.id).exists())
        self.assertTrue(os.path.exists(img.imagen.path))

    def test_eliminar_sin_login_redirige_a_login(self):
        p = self._crear()
        img = p.imagenes.first()
        self.client.logout()
        for metodo in (self.client.post, self.client.get):
            r = metodo(reverse('eliminar_imagen_producto', args=[img.id]))
            self.assertEqual(r.status_code, 302)
            self.assertIn('/login/', r.url)
        self.assertTrue(ImagenProducto.objects.filter(id=img.id).exists())

    def test_eliminar_exige_csrf(self):
        p = self._crear()
        img = p.imagenes.first()
        c = Client(enforce_csrf_checks=True)
        c.login(username='admin', password='x')
        r = c.post(reverse('eliminar_imagen_producto', args=[img.id]))
        self.assertEqual(r.status_code, 302)
        self.assertEqual(r.url, '/login/')
        self.assertTrue(ImagenProducto.objects.filter(id=img.id).exists())

    def test_paginas_publicas_y_edicion_responden(self):
        p = self._crear()
        self.assertEqual(self.client.get(reverse('zapato_detalle', args=[p.id])).status_code, 200)
        self.assertEqual(self.client.get(reverse('catalogo_principal')).status_code, 200)
        r = self.client.get(reverse('editar_producto', args=[p.id]))
        self.assertEqual(r.status_code, 200)
        html = r.content.decode()
        self.assertEqual(html.count('btn-eliminar-foto" data-url'), 6)
        self.assertIn('multiple', html)
        r = self.client.post(reverse('filtrar_productos'), data='{}', content_type='application/json')
        self.assertEqual(r.status_code, 200)


class CsrfFalloTests(TestCase):
    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)

    def test_post_sin_token_redirige_al_login_con_mensaje(self):
        r = self.client.post(reverse('logear'), {'username': 'x', 'password': 'y'})
        self.assertEqual(r.status_code, 302)
        self.assertEqual(r.url, '/login/')
        msgs = [str(m) for m in get_messages(r.wsgi_request)]
        self.assertIn('Tu sesión expiró. Vuelve a intentarlo.', msgs)

    def test_post_ajax_sin_token_devuelve_403_json(self):
        r = self.client.post(reverse('logear'), {'username': 'x'},
                             HTTP_X_REQUESTED_WITH='XMLHttpRequest')
        self.assertEqual(r.status_code, 403)
        self.assertEqual(r.json()['error'], 'csrf')
        self.assertEqual(r.json()['redirect'], '/login/')


# ---------------------------------------------------------------------------
# Carrito, configuración de la tienda y zoom del detalle
# ---------------------------------------------------------------------------
import json
from decimal import Decimal
from urllib.parse import parse_qs, urlparse

from django.template import RequestContext, Template
from django.test import RequestFactory

from .context_processors import config_tienda_context
from .models import ConfiguracionTienda


class CarritoBase(TestCase):
    def setUp(self):
        tipo = TipoMarca.objects.create(nombre='Calzado')
        marca = Marca.objects.create(nombre='Adidas')
        marca.tipoProducto.add(tipo)
        modelo = Modelo.objects.create(marca=marca, nombre='Retro Runner')
        modelo.tipoProducto.add(tipo)
        self.azul = Color.objects.create(nombre='Azul', codigo_hex='#2A4FA8')
        self.negro = Color.objects.create(nombre='Negro', codigo_hex='#141118')
        self.t40 = Talla.objects.create(valor='40', tipo='NUM', orden=1)
        self.t41 = Talla.objects.create(valor='41', tipo='NUM', orden=2)
        self.producto = self._producto(modelo, '78.00')
        otro_modelo = Modelo.objects.create(marca=marca, nombre='Otro')
        otro_modelo.tipoProducto.add(tipo)
        self.otro = self._producto(otro_modelo, '95.50', tallas=[self.t41], colores=[self.negro])
        self.url = reverse('carrito_validar')

    def _producto(self, modelo, precio, stock=0, activo=True, descuento=None, tallas=None, colores=None):
        p = Producto.objects.create(modelo=modelo, precio=Decimal(precio), stock=stock, activo=activo,
                                    precio_descuento=Decimal(descuento) if descuento else None)
        p.tallas.set(tallas if tallas is not None else [self.t40, self.t41])
        p.colores.set(colores if colores is not None else [self.azul, self.negro])
        return p

    def _post(self, items):
        return self.client.post(self.url, json.dumps({'items': items}), content_type='application/json')

    def _item(self, producto=None, talla=None, color=None, cantidad=1):
        producto = producto or self.producto
        return {'producto': producto.id, 'talla': (talla or self.t40).id,
                'color': (color or self.azul).id, 'cantidad': cantidad}


class CarritoValidarTests(CarritoBase):
    def test_carrito_valido_devuelve_url_con_numero_de_la_bd_y_total_correcto(self):
        ConfiguracionTienda.objects.filter(pk=1).update(whatsapp='584141112233')
        r = self._post([self._item(cantidad=2), self._item(self.otro, self.t41, self.negro, 1)])
        self.assertEqual(r.status_code, 200)
        d = r.json()
        self.assertTrue(d['ok'])
        self.assertEqual(d['invalidos'], [])
        self.assertEqual(d['total'], '251.50')  # 78*2 + 95.50
        self.assertEqual(d['cantidad'], 3)
        self.assertEqual([ln['subtotal'] for ln in d['items']], ['156.00', '95.50'])
        url = urlparse(d['url_wa'])
        self.assertEqual(url.netloc, 'wa.me')
        self.assertEqual(url.path, '/584141112233')
        texto = parse_qs(url.query)['text'][0]
        self.assertIn('Adidas Retro Runner', texto)
        self.assertIn('Talla: 40 | Color: Azul | Cantidad: 2', texto)
        self.assertIn('Total: $251.50', texto)

    def test_numero_sembrado_por_la_migracion(self):
        r = self._post([self._item()])
        self.assertTrue(r.json()['url_wa'].startswith('https://wa.me/584126505112?text='))

    def test_precio_manipulado_se_ignora_y_se_usa_el_de_la_bd(self):
        item = self._item(cantidad=2)
        item.update({'precio': '0.01', 'price': 1, 'total': '0.02', 'subtotal': '0.02'})
        d = self._post([item]).json()
        self.assertTrue(d['ok'])
        self.assertEqual(d['items'][0]['precio'], '78.00')
        self.assertEqual(d['total'], '156.00')
        self.assertIn('Total%3A%20%24156.00', d['url_wa'])

    def test_usa_precio_de_oferta_si_existe(self):
        self.producto.precio_descuento = Decimal('60.00')
        self.producto.save()
        d = self._post([self._item(cantidad=2)]).json()
        self.assertEqual(d['items'][0]['precio'], '60.00')
        self.assertEqual(d['items'][0]['precio_anterior'], '78.00')
        self.assertEqual(d['total'], '120.00')

    def test_producto_agotado_se_rechaza(self):
        self.producto.stock = 2
        self.producto.save()
        d = self._post([self._item(), self._item(self.otro, self.t41, self.negro)]).json()
        self.assertFalse(d['ok'])
        self.assertIsNone(d['url_wa'])
        self.assertEqual([i['motivo'] for i in d['invalidos']], ['agotado'])
        self.assertEqual(d['invalidos'][0]['producto'], self.producto.id)
        self.assertEqual(d['total'], '95.50')  # las líneas válidas se siguen devolviendo

    def test_producto_inactivo_o_inexistente_se_rechaza(self):
        self.producto.activo = False
        self.producto.save()
        d = self._post([self._item(), {'producto': 999999, 'talla': None, 'color': None, 'cantidad': 1}]).json()
        self.assertFalse(d['ok'])
        self.assertEqual([i['motivo'] for i in d['invalidos']], ['producto', 'producto'])
        self.assertIsNone(d['url_wa'])

    def test_talla_o_color_ajenos_se_rechazan(self):
        # self.otro solo tiene talla 41 y color negro
        d = self._post([self._item(self.otro, self.t40, self.negro),
                        self._item(self.otro, self.t41, self.azul)]).json()
        self.assertFalse(d['ok'])
        self.assertEqual([i['motivo'] for i in d['invalidos']], ['talla', 'color'])
        self.assertEqual(d['items'], [])

    def test_talla_inexistente_o_faltante_con_producto_que_las_maneja(self):
        faltante = self._item()
        faltante['talla'] = None
        d = self._post([faltante, dict(self._item(), talla=987654)]).json()
        self.assertEqual([i['motivo'] for i in d['invalidos']], ['talla', 'talla'])

    def test_cantidad_invalida(self):
        for cantidad in (0, -1, 21, 'x', 1.5, True, None):
            d = self._post([self._item(cantidad=cantidad)]).json()
            self.assertFalse(d['ok'], cantidad)
            self.assertEqual(d['invalidos'][0]['motivo'], 'cantidad', cantidad)

    def test_producto_sin_tallas_ni_colores_no_las_pide(self):
        modelo = Modelo.objects.create(marca=Marca.objects.first(), nombre='Gorra')
        gorra = self._producto(modelo, '10.00', tallas=[], colores=[])
        d = self._post([{'producto': gorra.id, 'talla': None, 'color': None, 'cantidad': 3}]).json()
        self.assertTrue(d['ok'])
        self.assertEqual(d['total'], '30.00')
        self.assertIn('Cantidad%3A%203', d['url_wa'])
        d = self._post([{'producto': gorra.id, 'talla': self.t40.id, 'color': None, 'cantidad': 1}]).json()
        self.assertEqual(d['invalidos'][0]['motivo'], 'talla')

    def test_cuerpo_invalido(self):
        self.assertEqual(self.client.post(self.url, 'no es json', content_type='application/json').status_code, 400)
        self.assertEqual(self._post([]).status_code, 400)
        self.assertEqual(self.client.post(self.url, json.dumps({'items': 'x'}), content_type='application/json').status_code, 400)
        self.assertEqual(self._post([self._item()] * 51).status_code, 400)
        self.assertEqual(self._post(['basura', 5]).json()['invalidos'][0]['motivo'], 'producto')

    def test_solo_post_y_exige_csrf(self):
        self.assertEqual(self.client.get(self.url).status_code, 405)
        estricto = Client(enforce_csrf_checks=True)
        r = estricto.post(self.url, json.dumps({'items': [self._item()]}), content_type='application/json')
        self.assertEqual(r.status_code, 403)

    def test_sin_whatsapp_configurado(self):
        ConfiguracionTienda.objects.all().delete()
        r = self._post([self._item()])
        self.assertEqual(r.status_code, 503)
        self.assertEqual(r.json()['error'], 'sin_whatsapp')


class CarritoProductoTests(CarritoBase):
    def test_devuelve_opciones_reales_del_producto(self):
        r = self.client.get(reverse('carrito_producto', args=[self.otro.id]))
        self.assertEqual(r.status_code, 200)
        d = r.json()
        self.assertEqual(d['precio'], '95.50')
        self.assertEqual([t['valor'] for t in d['tallas']], ['41'])
        self.assertEqual([c['nombre'] for c in d['colores']], ['Negro'])

    def test_tallas_en_orden_y_precio_de_oferta(self):
        self.producto.precio_descuento = Decimal('60')
        self.producto.save()
        d = self.client.get(reverse('carrito_producto', args=[self.producto.id])).json()
        self.assertEqual([t['valor'] for t in d['tallas']], ['40', '41'])
        self.assertEqual((d['precio'], d['precio_anterior']), ('60.00', '78.00'))

    def test_agotado_inactivo_y_no_existe(self):
        self.producto.stock = 2
        self.producto.save()
        self.assertEqual(self.client.get(reverse('carrito_producto', args=[self.producto.id])).status_code, 409)
        self.otro.activo = False
        self.otro.save()
        self.assertEqual(self.client.get(reverse('carrito_producto', args=[self.otro.id])).status_code, 404)
        self.assertEqual(self.client.get(reverse('carrito_producto', args=[99999])).status_code, 404)

    def test_stock_pocas_unidades_y_proximamente_siguen_permitidos(self):
        for stock in (1, 3):
            self.producto.stock = stock
            self.producto.save()
            self.assertEqual(self.client.get(reverse('carrito_producto', args=[self.producto.id])).status_code, 200)
            self.assertTrue(self._post([self._item()]).json()['ok'])


class ConfiguracionTiendaTests(TestCase):
    def test_migracion_siembra_un_solo_registro(self):
        self.assertEqual(ConfiguracionTienda.objects.count(), 1)
        self.assertEqual(ConfiguracionTienda.obtener().whatsapp, '584126505112')

    def test_singleton_siempre_pk_1(self):
        ConfiguracionTienda(whatsapp='584141112233').save()
        self.assertEqual(ConfiguracionTienda.objects.count(), 1)
        self.assertEqual(ConfiguracionTienda.objects.get().whatsapp, '584141112233')

    def test_validacion_del_numero(self):
        from django.core.exceptions import ValidationError
        for malo in ('0412650511', '+584126505112', '58 412', 'abc1234567890', '5841265051121234'):
            with self.assertRaises(ValidationError, msg=malo):
                ConfiguracionTienda(whatsapp=malo).full_clean()
        ConfiguracionTienda(whatsapp='584126505112').full_clean()

    def test_context_processor_expone_config_tienda(self):
        request = RequestFactory().get('/')
        self.assertEqual(config_tienda_context(request)['config_tienda'].whatsapp, '584126505112')
        ConfiguracionTienda.objects.filter(pk=1).update(whatsapp='584140000000')
        html = Template('{{ config_tienda.whatsapp }}').render(RequestContext(request, {}))
        self.assertEqual(html, '584140000000')

    def test_paginas_publicas_usan_el_numero_de_la_bd(self):
        ConfiguracionTienda.objects.filter(pk=1).update(whatsapp='584149998877')
        for nombre in ('catalogo_principal', 'catalogo_Ropa', 'catalogo_accesorio', 'catalogo_descuento', 'contacto'):
            r = self.client.get(reverse(nombre))
            self.assertEqual(r.status_code, 200, nombre)
            html = r.content.decode()
            self.assertIn('https://wa.me/584149998877', html, nombre)
            self.assertIn('https://wa.me/+584149998877', html, nombre)
            self.assertNotIn('584126505112', html, nombre)

    def test_mensaje_wasap_usa_el_numero_de_la_bd(self):
        ConfiguracionTienda.objects.filter(pk=1).update(whatsapp='584149998877')
        datos = {'name': 'Ana', 'subject': 'consulta', 'message': 'Hola'}
        r = self.client.post(reverse('mensaje_wasap'), datos, HTTP_X_REQUESTED_WITH='XMLHttpRequest')
        self.assertIn('phone=584149998877', r.json()['url_wasap'])
        r = self.client.post(reverse('mensaje_wasap'), datos, HTTP_X_REQUESTED_WITH='XMLHttpRequest',
                             HTTP_USER_AGENT='Mozilla/5.0 (iPhone)')
        self.assertIn('phone=584149998877', r.json()['url_wasap'])


class PantallaConfiguracionTests(TestCase):
    def setUp(self):
        self.url = reverse('gestion_configuracion')

    def test_requiere_login(self):
        r = self.client.get(self.url)
        self.assertEqual(r.status_code, 302)
        self.assertTrue(r.url.startswith('/login/'), r.url)
        r = self.client.post(self.url, {'whatsapp': '584140000000'})
        self.assertEqual(r.status_code, 302)
        self.assertEqual(ConfiguracionTienda.obtener().whatsapp, '584126505112')

    def test_editar_numero(self):
        User.objects.create_user('admin', password='x')
        self.client.login(username='admin', password='x')
        self.assertEqual(self.client.get(self.url).status_code, 200)
        r = self.client.post(self.url, {'whatsapp': '+58 414-111 2233'})
        self.assertEqual(r.status_code, 302)
        self.assertEqual(ConfiguracionTienda.obtener().whatsapp, '584141112233')
        self.assertEqual(ConfiguracionTienda.objects.count(), 1)

    def test_numero_invalido_no_se_guarda(self):
        User.objects.create_user('admin', password='x')
        self.client.login(username='admin', password='x')
        r = self.client.post(self.url, {'whatsapp': '12345'})
        self.assertEqual(r.status_code, 200)
        self.assertContains(r, 'Solo dígitos')
        self.assertEqual(ConfiguracionTienda.obtener().whatsapp, '584126505112')


class PaginasConCarritoTests(CarritoBase):
    """Las tarjetas y el detalle muestran Agregar / Agregar al carrito (deshabilitado si está agotado)."""

    def test_tarjetas_con_boton_agregar_y_agotado_deshabilitado(self):
        self.producto.stock = 2
        self.producto.save()
        html = self.client.get(reverse('catalogo_principal')).content.decode()
        self.assertIn(f'class="btn card-add js-add" type="button" data-id="{self.otro.id}"', html)
        self.assertNotIn(f'data-id="{self.producto.id}"', html)
        self.assertIn('<button class="btn card-add" type="button" disabled>Agotado</button>', html)
        self.assertIn('id="sheet-cart"', html)
        self.assertIn('id="cart-count"', html)

    def test_mas_vendidos_tambien_tiene_boton(self):
        self.otro.es_mas_vendido = True
        self.otro.save()
        html = self.client.get(reverse('catalogo_principal')).content.decode()
        self.assertEqual(html.count(f'data-id="{self.otro.id}"'), 2)  # grilla + más vendidos

    def test_detalle_con_carrito_y_zoom(self):
        r = self.client.get(reverse('zapato_detalle', args=[self.producto.id]))
        self.assertEqual(r.status_code, 200)
        html = r.content.decode()
        self.assertIn('Agregar al carrito', html)
        self.assertIn(f'js-add" type="button" data-id="{self.producto.id}"', html)
        self.assertIn('id="viewer"', html)
        self.assertIn('catalogoGeneral/js/zoom.js', html)
        self.assertIn('id="p-colors"', html)  # selector de color de la galería sigue

    def test_detalle_agotado_deshabilita_agregar(self):
        self.producto.stock = 2
        self.producto.save()
        html = self.client.get(reverse('zapato_detalle', args=[self.producto.id])).content.decode()
        self.assertNotIn('js-add', html)
        self.assertIn('disabled><svg', html)
        self.assertIn('Agotado</button>', html)
