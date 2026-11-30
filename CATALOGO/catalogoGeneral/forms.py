import re

from django import forms

from .models import ConfiguracionTienda


class ConfiguracionTiendaForm(forms.ModelForm):
    # Más largo que el campo del modelo (15) para aceptar "+58 412-650 5112"; se limpia abajo y el modelo valida los dígitos.
    whatsapp = forms.CharField(label='WhatsApp de pedidos', max_length=30,
                               help_text=ConfiguracionTienda._meta.get_field('whatsapp').help_text,
                               widget=forms.TextInput(attrs={'inputmode': 'numeric', 'autocomplete': 'off', 'placeholder': '584126505112'}))

    class Meta:
        model = ConfiguracionTienda
        fields = ['whatsapp']

    def clean_whatsapp(self):
        # Acepta "+58 412-650 5112" y lo guarda como 584126505112; el validador del modelo exige solo dígitos.
        return re.sub(r'[\s\-\(\)\+\.]', '', self.cleaned_data['whatsapp'])
