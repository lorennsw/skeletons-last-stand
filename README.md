# SKELETONS: LAST STAND

Acción, supervivencia y RPG 3D low-poly en el navegador. Juegas como un esqueleto guerrero, solo o
online (cooperativo y PvP) con un servidor autoritativo.

**Tecnologías:** Three.js · Vite · Node.js · Express · Socket.IO. Sin servicios de pago obligatorios.

## Instalar y ejecutar

Requisitos: Node.js 20.19 o superior (recomendado 22).

```bash
npm install
npm run dev
```

- Juego: http://localhost:5173
- Servidor: http://localhost:3001 (estado en `/health`)

Para probar el multijugador, abre dos pestañas: en una crea una sala y en la otra únete con el código.

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor y cliente en modo desarrollo |
| `npm test` | Pruebas de simulación y de servidor |
| `npm run build` | Compila el frontend en `client/dist` |
| `npm run preview` | Sirve la compilación local |
| `npm start` | Servidor en producción |

## Controles

| Tecla | Acción |
| --- | --- |
| WASD / flechas | Moverse (relativo a la cámara) |
| Ratón | Apuntar |
| Click izquierdo / derecho | Ataque / habilidad |
| Shift | Esquivar (invulnerable durante el impulso) |
| E | Abrir cofres |
| 1 · 2 · 3 | Poción · Elixir de furia · Bomba |
| Rueda | Zoom |
| Q / R | Rotar cámara (actívalo en Ajustes) |
| Esc | Menú (pausa solo en solitario) |

El juego necesita teclado y ratón. La interfaz se adapta a pantallas pequeñas, pero no hay controles táctiles.

## Contenido

- **Clases:** Warrior (torbellino), Archer (lluvia de flechas), Necromancer (invoca esqueletos), Assassin (golpe sombrío).
- **Modos:**
  - *Cooperative Survival* (2–4 online, o 1 en solitario): oleadas crecientes, jefe cada 5, recompensas y resurrección al final de cada oleada.
  - *PvP Arena* (2–8): todos contra todos, 3 minutos o 20 eliminaciones.
  - *Dungeon Run* (1–4): 9 salas generadas, cofres y el Rey Esqueleto en la sala más lejana.
- **Enemigos:** Skeleton Warrior, Skeleton Archer, Zombie, Dark Knight, Skeleton Mage, Skeleton King.
- **Mapas:** Cementerio Maldito, Bosque de los Muertos, Mazmorra del Rey Esqueleto.
- **Progresión:** monedas, XP, niveles, armas, armaduras, reliquias, consumibles y el *Bone System*.

## Arquitectura

```
shared/src/        Reglas del juego (sin DOM ni red)
  sim/GameSim.js   Simulación: jugadores, entradas, botín, snapshots
  sim/combat.js    Ataques, proyectiles, habilidades, daño
  sim/ai.js        IA de enemigos, jefe e invocaciones
  sim/modes.js     Reglas de cooperativo, PvP y mazmorra
  maps.js, collision.js, movement.js, nav.js
  classes.js, enemies.js, items.js, progression.js   Configuración y balance
server/src/        index.js, app.js (HTTP/CORS/Socket.IO), rooms.js (salas y reconexión)
client/src/
  game/            Render: motor, mundo, modelos, efectos, controles, GameView
  net/             Conexión y sesiones (local u online)
  ui/              Menús, lobby y HUD
  storage.js       Perfil y ajustes guardados en el navegador
```

Los modelos, efectos y sonidos se generan por código, así que no hay ficheros de assets.

### Cómo funciona el multijugador

- El servidor simula a 30 Hz y envía el estado 15 veces por segundo. El cliente solo envía intenciones
  (dirección, apuntado, botones); posiciones, golpes, daño y resultados los decide el servidor.
- El cliente predice su propio movimiento y lo corrige con el estado del servidor; el resto se interpola.
- Si se corta la conexión o recargas la pestaña, tu hueco se reserva 30 segundos. Si se desconectan
  todos, la partida se congela. Si el anfitrión sale, otro jugador hereda la sala.

### Límites conocidos

- **El progreso se guarda en el navegador** (`localStorage`), no en una base de datos. Se puede editar a
  mano: el servidor recorta los valores a límites legales, pero en cooperativo y mazmorra confía en
  ellos. El PvP ignora el equipo y las mejoras, así que ahí no influye.
- **Las salas viven en memoria:** un reinicio o redespliegue del servidor las elimina. Sirve para una sola
  instancia.
- No se puede entrar a una partida ya empezada (sí reconectar a la tuya).

## Desplegar

### 1. Subir a GitHub

Crea un repositorio vacío y, desde esta carpeta:

```bash
git init -b main
git add .
git commit -m "Skeletons: Last Stand"
git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
git push -u origin main
```

### 2. Backend en Render

1. En https://render.com elige **New → Blueprint** y selecciona el repositorio (usa `render.yaml`).
2. Define `CLIENT_ORIGIN` con el origen de tu página, **sin ruta**: `https://TU_USUARIO.github.io`.
   Admite varios separados por comas.
3. Copia la URL del servicio y comprueba que `https://TU-SERVICIO.onrender.com/health` responde `{"ok":true,...}`.

Configuración manual equivalente: *Web Service*, Build `npm ci --omit=dev`, Start `npm start`,
directorio raíz vacío.

El plan gratuito duerme el servicio tras un rato sin tráfico; la primera conexión puede tardar cerca de
un minuto (el juego lo avisa y espera).

### 3. Frontend en GitHub Pages

1. **Settings → Pages → Source:** *GitHub Actions*.
2. **Settings → Secrets and variables → Actions → Variables:** crea `VITE_SERVER_URL` con la URL de Render.
3. **Actions → Deploy frontend to GitHub Pages → Run workflow** (o haz push a `main`).

La URL del servidor también se puede cambiar dentro del juego en **Settings**. Sin servidor, el modo en
solitario sigue funcionando.

## Variables de entorno

| Variable | Dónde | Descripción |
| --- | --- | --- |
| `PORT` | Servidor | Puerto (Render lo define solo) |
| `CLIENT_ORIGIN` | Servidor | Orígenes permitidos por CORS |
| `VITE_SERVER_URL` | Build del cliente | URL del backend |

Hay ejemplos en `server/.env.example` y `client/.env.example`. Para usarlo en local con un fichero:
`node --env-file=server/.env server/src/index.js`.
