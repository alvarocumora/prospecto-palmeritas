# Revisión registral con link privado

Una revisión tiene dos contenidos que nunca se mezclan:

| Quién la abre    | Dónde                        | De dónde lee                                    |
| ---------------- | ---------------------------- | ----------------------------------------------- |
| Cliente con link | `/review/$token` (en inglés) | `registry_reviews`                              |
| Super admin      | `/dashboard/revisiones`      | `registry_reviews` + `registry_review_internal` |

## Reglas

- **Este repositorio es público.** Ningún catastro de cliente, informe ni nombre va en `src/`,
  `public/`, `docs/` ni en pruebas. El único contenido versionado es el ejemplo inventado
  `src/test/fixtures/registry-review.example.json`.
- `clientReviewSchema` y `internalReviewSchema` son estrictos: un campo que no corresponde hace
  fallar la carga.
- Del token se guarda solo el hash. El link vence a los 30 días y se puede cambiar o anular.
- La página lleva `noindex`, no está en el sitemap y su vista previa no dice de quién es.
- Los archivos viven en el bucket privado `registry-reviews`: `client/<id>/` para el PDF que baja el
  cliente e `internal/<id>/` para lo demás. Se entregan con una URL firmada de 10 minutos.

## Cargar una revisión

1. Aplicar `supabase/migrations/20261229170000_registry_reviews.sql`.
2. En `/dashboard/revisiones`, **Cargar revisión** con el archivo `.json`
   (`format: "geocapitals-registry-review/1"`, con `client` e `internal`).
3. Subir el PDF del cliente y los archivos internos en la misma pantalla.
4. Revisar la pestaña «Lo que ve el cliente» y recién ahí crear el link.

El contrato completo está en `src/lib/registryReview/content.ts`.

## Plano

MapLibre con el relieve de `/api/terrain`, igual que el resto del 2D. El proyecto va en azul lleno y lo
que se superpone en línea cortada, dibujada encima. Una concesión sin polígono se lista como «Not
drawn»; no se inventa su forma.
