# ![Cine Juntos — Mirar, chatear y compartir.](docs/readme-header.svg)

Cine Juntos nace como un proyecto de código abierto (open source) que propone una de tantas formas de ofrecer un espacio en el que distintas personas puedan compartir videos, ver lo mismo en tiempo real y conversar mientras lo ven, a través de una plataforma web.

La experiencia se basa en salas que pueden crearse libremente mediante un código de acceso. Este código permite que otras personas se sumen y participen en esa sala. Una vez dentro, pueden cargar el contenido que deseen reproducir o ver el que ya fue compartido.

La interfaz se adapta razonablemente a diferentes dispositivos y tamaños. Además, también está disponible para instalar como aplicación web desde un navegador compatible, tanto en PC como en móvil.

El proyecto no aloja ni guarda videos, sino que utiliza enlaces directos a archivos de video aportados por los usuarios.

&nbsp;

![Portada de Cine Juntos](docs/screenshots/lobby.gif)

| Sala en escritorio |
| --- |
| ![Reproductor de video y chat dentro de una sala](docs/screenshots/sala.png) |

| Portada móvil (iPhone 15) | Portada en tablet (iPad Pro de 11 pulgadas) |
| --- | --- |
| ![Cine Juntos en un iPhone 15](docs/screenshots/movil.png) | ![Cine Juntos en un iPad Pro de 11 pulgadas](docs/screenshots/tablet.png) |

| Diálogo para retomar un video | Chat con una imagen |
| --- | --- |
| ![Diálogo que pregunta si se quiere retomar el video desde el tiempo guardado](docs/screenshots/dialogo-retomar.png) | ![Mensaje de chat con una imagen adjunta](docs/screenshots/chat-imagen.png) |

| Respuesta a un mensaje | Cita y emojis |
| --- | --- |
| ![Respuesta que cita el mensaje con la imagen y muestra emojis](docs/screenshots/chat-respuesta.png) | ![Mensaje con formato de cita y conversación con emojis](docs/screenshots/chat-cita-emojis.png) |

## Cómo usarla

1. Escribí el nombre que quieras mostrar en el chat.
2. Elegí **Crear sala** para iniciar una sala nueva, o ingresá un código o enlace de invitación y seleccioná **Entrar**.
3. Compartí el código o enlace de la sala con las personas que quieras invitar.
4. Pegá un enlace HTTPS directo a un archivo de video y presioná **Cargar**. Se admiten formatos que pueda reproducir el navegador, como MP4, WebM, Ogg, MOV y M4V.
5. Usá el reproductor para reproducir, pausar, cambiar la velocidad o avanzar y retroceder. En una sala compartida, esos cambios se sincronizan para los participantes.
6. Conversá en el chat de la sala. Podés moverlo, ocultarlo o abrirlo sobre el reproductor según el espacio que prefieras.

Para compartir una sala entre distintos dispositivos hace falta una conexión Firebase configurada. Si todavía no está disponible, podés entrar sin conexión para explorar la aplicación en ese navegador; esa sala local no se comparte con otras personas.

Los enlaces a páginas de YouTube, Google Drive o Vimeo normalmente no son enlaces directos al archivo de video y no sirven en el campo del reproductor. El servidor que aloja el video también debe permitir que el navegador lo reproduzca.

## Cómo instalarla

### Instalarla como aplicación

1. Abrí [Cine Juntos](https://ignacioausili.github.io/cine-juntos-demo/) en el navegador de tu dispositivo.
2. Abrí el menú del navegador y elegí **Instalar app** o **Agregar a pantalla de inicio**. El nombre de la opción puede variar según el navegador.
3. Confirmá la instalación. Después vas a poder abrir Cine Juntos desde el escritorio o la pantalla de inicio.

La portada incluye el botón **Ver cómo**, con una guía visual para encontrar esta opción en el navegador.

### Ejecutarla desde el código fuente

Necesitás Node.js 22 o una versión compatible con las dependencias del proyecto.

```bash
git clone https://github.com/IgnacioAusili/cine-juntos-demo.git
cd cine-juntos-demo
npm install
node scripts/dev-server.js --port 8080
```

Luego abrí [http://localhost:8080](http://localhost:8080). Para generar la versión lista para publicar, ejecutá:

```bash
npm run build
```

El resultado queda en `dist/`. El workflow de GitHub Pages de este repositorio ejecuta ese build y publica esa carpeta cuando hay cambios en la rama `main`.

## Detalles técnicos

- **Interfaz:** HTML, CSS y JavaScript en módulos, sin framework de frontend.
- **Build:** Vite genera los recursos optimizados y los nombres con hash de contenido.
- **Reproductor:** usa el elemento `<video>` de HTML5 y enlaces directos a archivos compatibles con el navegador.
- **Salas compartidas:** Firebase Authentication con acceso anónimo y Firebase Realtime Database para el estado de reproducción y el chat. Sin Firebase, está disponible el modo local para explorar la página.
- **PWA:** incluye un manifiesto y sus íconos para instalarla desde navegadores compatibles.
- **Despliegue:** GitHub Actions compila el proyecto con `npm run build` y publica `dist/` en GitHub Pages.

Para usar Firebase en una instalación propia, creá un proyecto, habilitá el inicio de sesión anónimo y Realtime Database, y cargá la configuración web del proyecto en `public/firebase-config.js` o desde el diálogo de conexión de la aplicación. La configuración web es visible para el navegador: protegé la base con reglas de seguridad adecuadas para tu despliegue.

Comandos disponibles para desarrollo:

```bash
npm run build       # Genera dist/
npm run preview     # Sirve localmente el último build
npm run lint        # Ejecuta los linters del proyecto
```

## Acerca de

Cine Juntos es un proyecto comunitario de código abierto pensado como una base sencilla para compartir contenido de video y conversar durante la reproducción. Las personas que participan pueden aportar el enlace del contenido, crear una sala e invitar a otras mediante un código.

## Licencia

Este proyecto se distribuye bajo la licencia **GNU General Public License v3.0 o posterior (GPL-3.0-or-later)**. Consultá el archivo [LICENSE](LICENSE) para ver los términos completos.

## Disclaimer

Cine Juntos se ofrece como una demostración del proyecto, sin garantía de disponibilidad, funcionamiento ininterrumpido ni adecuación a un uso particular. La aplicación no aloja ni distribuye videos. Cada usuario es responsable de los enlaces y mensajes que comparte, de contar con los derechos necesarios sobre el contenido y de respetar las leyes aplicables. Las personas que mantienen el proyecto no se responsabilizan por el contenido reproducido ni por el uso que se le dé a la aplicación.
