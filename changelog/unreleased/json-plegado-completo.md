---
type: Fixed
---
**Plegar en el editor del JSON ya no se queda a medias:** en un JSON largo, plegar «pages» (o «Plegar todo») podía ocultar solo una parte del bloque y dejar visibles las últimas líneas, porque el plegado se calculaba con el texto aún sin analizar. Ahora se completa el análisis antes de plegar y los plegados que se desplazan al cambiar el texto (aplicar o importar un JSON, editar) se recalculan desde su línea, como en VS Code.
