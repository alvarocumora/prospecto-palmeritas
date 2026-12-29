# Consulta asistida de patentes mineras por rol

Desde la raíz del repositorio, indicar el rol nacional minero con dígito verificador y el año que interesa. El año del aviso puede diferir del período de la patente.

```bash
python3 scripts/patentes_tgr.py 031020847-7 2026
```

1. El comando coteja el número y el DV en las dos vistas de SERNAGEOMIN. Si falta el derecho o hay identificadores o comunas incompatibles, devuelve `revisar_catastro`. Un registro único tampoco garantiza la vigencia de la concesión.
2. Con una coincidencia única revisa que el [portal de patentes de TGR](https://tgr.gob.cl/patentes-mineras/) siga anunciando ambos canales por rol y que la página de formularios conserve la ruta del trámite. Solo solicita páginas públicas, sin transmitir rol, DV o período a Tesorería. Los enlaces podrían requerir una sesión interactiva.
3. Ante `consulta_humana_requerida`, ingresar los tres campos en la [consulta de formularios](https://tgr.gob.cl/tramites-tgr/consulta-formularios-de-pago-por-rol/). Para obtener evidencia, elegir «Generar Certificado por ROL» en el portal de patentes. Verificar la autenticidad del documento y comprobar que acredite el pago del mismo derecho y período. La consulta pide reCAPTCHA y el acceso al certificado puede exigir verificación humana. El comando no envía formularios ni inicia pagos.

El código de salida 0 indica que la ficha quedó preparada, 1 que requiere revisar las fuentes o el catastro y 2 que los parámetros son inválidos. La patente siempre queda `sin_verificar`. Ni una nómina de remate, ni un formulario emitido, ni la ausencia de resultados acreditan por sí solos el estado de pago. El comando no publica datos en Git ni guarda documentos, credenciales o sesiones.

## Comprobación con datos reales

El 29 de diciembre de 2026 el ejemplo de Inca de Oro devolvió el identificador de concesión 557326 en Diego de Almagro y los dos canales oficiales de Tesorería. El mismo número con DV 0 fue rechazado por discordancia. La prueba no consultó el pago del contribuyente.

Las pruebas locales se ejecutan con `python3 -m unittest discover -s tests/boletin -p test_patentes_tgr.py`.
