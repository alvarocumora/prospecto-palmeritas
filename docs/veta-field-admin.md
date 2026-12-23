# Soporte de Veta Field

En /dashboard/admin, el superadministrador abre Veta Field. La vista consulta hasta 200 mensajes recientes de contacto del piloto y soporte. La consulta usa los controles de administración y personal que ya protegen la bandeja general. Para cambiar el estado de un caso se utiliza la bandeja de entrada existente. Actualizar la pestaña después del cambio.

El formulario de /faena conserva el origen veta-faena-piloto para las solicitudes anteriores. Para reportes usa veta-field-soporte. El canal de contacto guarda el mensaje y notifica al equipo por correo. Los campos de diagnóstico son voluntarios y declarados por quien escribe. No solicitar coordenadas, claves, capturas de producción ni credenciales.

Los contactos se cuentan por correo normalizado dentro de la muestra. Un mensaje de soporte no acredita identidad, membresía ni actividad de un dispositivo. La bandeja y la consulta de proyectos son independientes.

## Consulta de proyectos de Veta

En la pestaña Veta Field, el administrador puede iniciar una sesión personal de Veta en el navegador. La contraseña se envía directamente al servicio de autenticación de Veta. El panel solo conserva el token de acceso en memoria y descarta el de renovación. La vista caduca a los 15 minutos o antes si expira el token. Desconectar borra la vista y solicita el cierre local de esa sesión de Veta. Ante un corte de red no se puede confirmar la revocación del token en el servidor.

La lista parte de proyecto_miembros y la identidad de esa sesión. Al seleccionar un proyecto se consulta miembros_de y plan_field. Se conserva el control de acceso de Veta. No hay cuenta de servicio, acceso global a otras empresas, escritura sobre proyectos ni lectura de bitácoras o fotos. Los MiB representan almacenamiento agregado del proyecto. Una cuota inactiva es distinta de una consulta fallida. Al cambiar de proyecto, el panel retira la consulta anterior.

Para ensayar con dos proyectos autorizados, cambiar rápidamente entre ambos y volver a consultar tras retirar la membresía en uno. Comprobar que no persiste el detalle anterior. Desconectar y confirmar que la sesión web de GeoCapitals sigue activa.

## Verificación previa al piloto

1. Probar con datos ficticios en un entorno de prueba con entrega de correo deshabilitada o interceptada.
2. Comprobar que los visitantes y las cuentas de cliente no acceden a la bandeja. Validar el acceso de un superadministrador y la separación de las consultas de otros productos.
3. Enviar una solicitud de acceso y un reporte de mapa desde /faena. Filtrar por plataforma, versión y estado. Confirmar que el estado se conserva tras recargar.
4. Acordar con Veta un contrato de lectura de métricas agregadas y autorizadas antes de incorporar cuentas activas, incidentes automáticos o última sincronización. No vincular personas por coincidencia de correo.
