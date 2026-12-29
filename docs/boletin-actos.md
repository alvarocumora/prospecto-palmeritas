# Actos del Boletín y catastro chileno

El proceso diario toma las tres ediciones más recientes de `data/boletin-cl/recientes.json`. Depende de la cobertura de ese índice. Una edición ausente requiere revisión. Cada ejecución vuelve a consultar SERNAGEOMIN y puede cambiar el resultado de un cotejo anterior. El historial de Git conserva cada versión publicada.

Los PDF se descargan en memoria desde el Diario Oficial y se comprueba el CVE del texto. El archivo público `actos/AAAA-MM-DD-edición.json` conserva enlace, CVE, tipo, SHA-256 del PDF verificado y resultado del cruce. No se archivan el documento, sus textos, nombres de titulares ni RUT. El flujo de PR solo produce un artefacto temporal con índices. La publicación diaria desde main se puede desactivar con `BOM_ACTOS_ENABLED=false`.

## Interpretación

- `unico` exige un rol minero explícito con dígito verificador concordante y un solo ID de concesión y comuna al consultar PSAD56 19 y WGS84. La misma concesión puede aparecer en ambas vistas. Se incluyen los registros eliminados. Es una vinculación documental al catastro consultado, sin certificar vigencia, dominio, ubicación puntual ni estado histórico.
- `solo_comuna` indica varios identificadores con la misma comuna. No asignar geometría.
- `ambiguo`, `discordante`, `sin_coincidencia`, `varios_roles` y `sin_rol_explicito` quedan para revisión. No se elige el primer derecho de una nómina ni se localiza por el tribunal.
- El denominador es la cantidad de CVE distintos del tipo en las ediciones leídas. Con cero documentos no se estima una tasa. Los PDF sin texto verificable y los errores de red quedan pendientes.

## Patentes

La [Tesorería General de la República](https://tgr.gob.cl/patentes-mineras/) ofrece «Generar Certificado por ROL» y [consulta de formularios por rol](https://tgr.gob.cl/tramites-tgr/consulta-formularios-de-pago-por-rol/). La comprobación requiere revisar el rol, período y contenido del certificado. Este proceso no accede a cuentas ni automatiza esa consulta. Todo aviso conserva `patente=sin_verificar`, incluso cuando figura en una nómina de remate.

## Segunda lectura por inscripción minera

Para renuncias, prórrogas y sentencias con CVE verificado y sin rol minero reconocible se busca una única concesión nombrada junto a la comuna del terreno. Quedan excluidas las nóminas de remate y las referencias contradictorias. Una dirección de notificación o la sede del juzgado no bastan.

El campo `campos_detectados` indica qué datos se reconocieron, sin guardar sus valores extraídos. Con nombre y comuna se consultan ambas vistas. Si también constan fojas, número y año, se busca además el asiento. Se exige concordancia de los cinco datos y el mismo ID en las dos vistas para `unico` con `metodo=nombre_comuna_inscripcion`. Cuando falta la inscripción y las vistas coinciden en una sola concesión, `candidato_sin_inscripcion` queda para revisión sin ID ni comuna publicados. Una respuesta truncada o una consulta fallida impide publicar el lote.

La [consulta asistida en Tesorería](patentes-tgr.md) se ejecuta aparte con el rol validado y el período que interesa. No se usa automáticamente el año del aviso.
