# Recomendador de canciones con BFS y DFS

Proyecto de Inteligencia Artificial que recomienda canciones de un catálogo recorriendo un grafo con búsqueda en anchura (BFS) y búsqueda en profundidad (DFS).

## Cómo funciona

1. Se lee `catalogo_canciones.csv`.
2. Se calcula la similitud entre cada par de canciones:

   | Coincidencia | Puntos |
   |---|---|
   | Mismo artista o intérprete | 6 |
   | Género similar | hasta 3.5 |
   | Mismo compositor | 3 |
   | Mismo año o un año de diferencia | 1.8 |
   | De 2 a 4 años de diferencia | 0.9 |
   | Mismo álbum | 2 |

3. Cada canción se conecta con sus 12 canciones más parecidas. El resultado es un grafo no dirigido.
4. Desde la canción elegida se recorre el grafo con BFS o DFS. Cada canción visitada que comparte al menos un atributo con la de origen se guarda como candidata.
5. Las candidatas se ordenan por similitud. En caso de empate gana la que está a menos saltos del origen y luego la que se visitó primero.

## BFS y DFS

Los dos algoritmos usan la misma estructura y solo cambian en el orden en que sacan las canciones pendientes (la frontera).

| | BFS (anchura) | DFS (profundidad) |
|---|---|---|
| Frontera | Cola (FIFO) | Pila (LIFO) |
| Orden de exploración | Nivel por nivel | Una rama hasta el fondo y luego regresa |
| Árbol de búsqueda | Ancho y de pocos niveles | Angosto y de muchos niveles |
| Complejidad | O(V + E) | O(V + E) |

```js
const nodo = algoritmo === 'BFS' ? frontera[cabeza++] : frontera.pop();
```

En ambos se lleva un conjunto de visitados para no repetir canciones, ya que el grafo tiene ciclos. Cada canción guarda la canción desde la que fue descubierta; esas relaciones forman el árbol de búsqueda que se muestra en pantalla.

Al terminar, los dos recorren todo el grafo y llegan a las mismas recomendaciones. La diferencia está en cuándo las encuentran: BFS encuentra primero las canciones cercanas al origen, mientras que DFS puede encontrarlas al final porque antes recorre ramas profundas.

## Estructura

```
index.html
estilos.css
motor.js                 lectura del CSV, similitud, grafo, BFS y DFS
app.js                   interfaz, árbol, red y recomendaciones
catalogo_canciones.csv
```

## Ejecutar localmente

```
python -m http.server 8000
```

Abrir `http://localhost:8000`.

## Despliegue

El flujo `.github/workflows/pages.yml` publica el proyecto en GitHub Pages en cada push a `main`.
