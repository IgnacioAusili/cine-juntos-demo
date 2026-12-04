<p align="left">
  <img align="middle" src="docs/readme-header.svg" width="460" height="48" alt="Logo de Cine Juntos, con un ícono de reproducción y la frase &quot;Mirar, chatear y compartir&quot;." />
  &emsp;&emsp;&emsp;&emsp;&emsp;&emsp;&emsp;&emsp;&emsp;&emsp;&emsp;&emsp;
  <a href="https://github.com/IgnacioAusili/cine-juntos-demo/blob/main/LICENSE"><img align="middle" src="https://img.shields.io/badge/Licencia-GPL--3.0-blue?style=flat" alt="El proyecto usa la licencia GPL-3.0."></a>
  <a href="https://github.com/IgnacioAusili/cine-juntos-demo/stargazers"><img align="middle" src="https://img.shields.io/github/stars/IgnacioAusili/cine-juntos-demo?style=flat&amp;label=Stars" alt="Cantidad de estrellas del repositorio en GitHub."></a>
  <br />
</p>
<p align="left">
  <a href="#cómo-usarlo">Cómo usarlo</a> · <a href="#uso-local">Uso local</a> · <a href="#cómo-instalarlo">Cómo instalarlo</a> · <a href="#detalles-técnicos">Detalles técnicos</a> · <a href="#acerca-de">Acerca de</a> · <a href="#licencia">Licencia</a> · <a href="#disclaimer">Disclaimer</a>
  <br />
</p>

Cine Juntos nace como un proyecto de código abierto (open source) que propone una de tantas formas de ofrecer un espacio en el que se puedan compartir videos entre las personas, verlos en tiempo real y poder conversar mientras los están viendo, a través de una plataforma web.

La experiencia se basa en salas que pueden crearse libremente mediante un código de acceso. Este código permite que otras personas se sumen y participen en esa sala. Una vez dentro, pueden ver el contenido que se está compartiendo en ese momento o cargar el contenido que deseen.

La interfaz se adapta razonablemente a diferentes dispositivos y tamaños. Además, también está disponible para instalar como aplicación web desde un navegador compatible, tanto en PC como en móvil.

El proyecto no aloja ni guarda videos, sino que utiliza enlaces directos a archivos de video aportados por los usuarios.

&nbsp;

![Pantalla de inicio de Cine Juntos, con el formulario para crear una sala o entrar a otra](docs/screenshots/lobby.gif)

<p align="center">
  <a href="docs/screenshots/sala.png"><img src="docs/screenshots/sala.png" width="48%" alt="Sala de Cine Juntos sin video cargado, con el reproductor vacío y el chat abierto a la derecha. En el chat se leen &quot;Holaa 👋&quot;, &quot;Qué ponemos?&quot;, &quot;Hola&quot;, &quot;No sé, no tengo nada en mente, vos?&quot;, &quot;Mmm, se me ocurre algo&quot; y &quot;¡Sorpréndeme!&quot;."></a>
  <a href="docs/screenshots/sala-video.png"><img src="docs/screenshots/sala-video.png" width="48%" alt="Sala de Cine Juntos con un video de una flor en reproducción y el chat abierto junto al reproductor. Se leen &quot;¡¡¡Uala!!!&quot;, &quot;Wow, qué lindo video, de dónde lo sacaste?" y &quot;Es un clásico, un video de prueba de Mozilla para desarrolladores web&quot;."></a>
</p>

<p align="center">
  <img src="docs/screenshots/lobby-movil.gif" width="48%" alt="Pantalla de inicio de Cine Juntos en un celular, con el formulario para crear una sala o entrar a otra" />
  <img src="docs/screenshots/sala-movil.png" width="48%" alt="Sala de Cine Juntos en un celular en vista vertical, con el campo para cargar un video y el chat a la vista. Se leen &quot;Estoy desde el móvil, pero no sé cómo ver el reproductor, me sale solo el chat 😭😭&quot; y la respuesta &quot;Eso es porque estás en la vista vertical 😅 Probá contraer el chat con la flechita o cambiarlo para que aparezca abajo o girá el teléfono para ver el contenido en horizontal, te puede resultar más cómodo&quot;." />
</p>

![Sala de Cine Juntos en un celular en vista horizontal, con el reproductor a la izquierda y el chat abierto a la derecha. Se lee "Mientras carga el video, mira el afiche de presentación que hice, te gusta?" junto a la imagen del afiche, la respuesta dice "Está muy bueno, tiene los mismos colores de la página".](docs/screenshots/sala-movil-horizontal.png)

## Cómo usarlo

Para probar el proyecto, podés usar la [demo de Cine Juntos publicada mediante GitHub Pages](https://ignacioausili.github.io/cine-juntos-demo/). Desde ahí podés entrar a las salas y compartir la experiencia con más personas. Pero para hacerlo, **necesitás configurar tu propio "proyecto de Firebase"**, un servicio de Google que la página requiere para compartir la información de la sala entre sus participantes. Firebase suele ofrecer una cuota gratuita, sujeta a límites de uso. La demo te explica la funcion y te guía paso a paso sobre cómo configurarlo. Si querés más información, también podés consultar el apartado [Servicios de Firebase](#servicios-de-firebase).


Una vez dentro de la página, estos son los pasos generales:

1. Escribí el nombre que quieras que se vea en el chat.
2. Apretá en el botón **Crear sala** para iniciar una sala nueva o también podés ingresar un código o enlace de invitación y apretar **Entrar**.
3. Compartí el enlace de invitación para que las demás personas entren con la misma configuración de Firebase. Si compartís solo el código, quienes todavía no tengan esa configuración deberán pegarla también.
4. Pegá un enlace HTTPS directo a un archivo de video y apretá en el botón **Cargar**. Solo permite formatos que pueda reproducir el navegador, como MP4, WebM, Ogg, MOV y M4V. Entre otras opciones, podés usar [![Símbolo de reproducción dentro de un arco azul](docs/assets/branding/videopuente-readme-16.svg) VideoPuente](https://github.com/IgnacioAusili/VideoPuente), un programa de mi autoría para hostear videos temporalmente.
5. Usá el reproductor para reproducir, pausar, cambiar la velocidad o avanzar y retroceder. En una sala compartida, esos cambios se sincronizan para los participantes.
6. Conversá en el chat de la sala. Podés moverlo, ocultarlo o abrirlo sobre el reproductor según el espacio que prefieras.

Los enlaces a páginas de YouTube, Google Drive o Vimeo normalmente no son enlaces directos al archivo de video y no sirven en el campo del reproductor. Sí hay otros servicios que ofrecen enlaces directos al archivo. También podés usar [![Símbolo de reproducción dentro de un arco azul](docs/assets/branding/videopuente-readme-16.svg)](https://github.com/IgnacioAusili/VideoPuente) [VideoPuente](https://github.com/IgnacioAusili/VideoPuente), un programa que diseñé para hostear temporalmente videos desde tu computadora y compartirlos mediante un enlace HTTPS directo. En todos los casos, el servidor o servicio debe permitir que el navegador acceda al archivo y lo reproduzca.

**Atajos de teclado:** también existen algunos atajos para hacer más cómoda la experiencia, como puede ser `Tab` para controlar el chat interno del reproductor. También podés usar `F` para activar la pantalla completa y `M` para silenciar el video, entre otros.

## Uso local

El proyecto es de código abierto, así que podés descargarlo completo y levantar/hostear la página desde tu computadora. Si está conectada a una red local, los dispositivos conectados a esa misma red pueden acceder a la página y compartir una sala sin necesidad de configurar Firebase. Para entrar desde cada dispositivo, abrí en su navegador la dirección IP de la computadora anfitriona junto con el puerto, por ejemplo, `http://192.168.1.25:8080`. El script para levantarla, explicado más abajo, te debería mostrar la dirección que tenés que usar.

### Descargar el proyecto

Si tenés Git instalado, podés descargar el proyecto desde la consola con estos comandos:

```bash
git clone https://github.com/IgnacioAusili/cine-juntos-demo.git
cd cine-juntos-demo
```

Si no tenés Git, pero sí `curl`, podés descargar el proyecto en formato ZIP desde la consola:

```bash
curl -L -o cine-juntos-demo.zip https://github.com/IgnacioAusili/cine-juntos-demo/archive/refs/heads/main.zip
```

También podés descargarlo desde el apartado [Releases](https://github.com/IgnacioAusili/cine-juntos-demo/releases), en formato ZIP. Una vez descargado, extraé el ZIP y ya tenés el proyecto.

### Ejecutarlo en tu red local

Podés levantar la página en Windows, macOS o Linux:

- En Windows, abrí [`iniciar-local.bat`](iniciar-local.bat).
- En macOS o Linux, ejecutá `sh` [`iniciar-local.sh`](iniciar-local.sh) desde la carpeta del proyecto.

El script prepara las dependencias, levanta la página y muestra la dirección para acceder desde otros dispositivos de la misma red. Los requisitos de Node.js y la configuración del firewall se explican en [Inicio en red local](#inicio-en-red-local).

## Cómo instalarlo

Cine Juntos es una página web, así que no se necesita instalarlo. Sin embargo, los navegadores compatibles permiten “instalarlo” como app: se abre una ventana del navegador dedicada únicamente a la página, lo que puede resultar más cómodo, principalmente en el móvil. El proyecto contempla esta función. Si querés utilizarla, podés seguir estos pasos:

1. Abrí [Cine Juntos](https://ignacioausili.github.io/cine-juntos-demo/) en el navegador de tu dispositivo.
2. Abrí el menú del navegador y elegí **Instalar app** o **Agregar a pantalla de inicio**. El nombre de la opción puede variar según el navegador.
3. Confirmá la instalación. Después vas a poder abrir Cine Juntos desde el escritorio o la pantalla de inicio.

Si lo instalaste desde la [demo de Cine Juntos en GitHub Pages](https://ignacioausili.github.io/cine-juntos-demo/), la app depende de que esa página siga disponible y funcionando. Si lo instalás desde otra dirección/host, dependerá de que ese sitio siga disponible.

## Detalles técnicos

- **Interfaz:** HTML, CSS y JavaScript en módulos, sin framework de frontend.
- **Build:** Vite genera los recursos optimizados y los nombres con hash de contenido.
- **Reproductor:** usa el elemento `<video>` de HTML5 y enlaces directos a archivos compatibles con el navegador.
- **Salas compartidas:** usa Firebase cuando hay una configuración disponible y ofrece un transporte local como alternativa.
- **PWA (App web):** se incluye un manifiesto y sus íconos para instalarlo desde los navegadores compatibles.
- **Despliegue:** GitHub Actions compila el proyecto con `npm run build` y publica `dist/` en GitHub Pages.

**Algunas consideraciones: En ** `scripts/` esta `dev-server.js` que sirve la página en modo desarrollo para y mantiene el relay local que permite compartir salas entre navegadores de la misma red para testear cambios. Muestra el estado del servidor y los errores en la terminal. Al cambiar `DEBUG_MODE` a `true` en `src/core/debug-mode.js` y recargar la página, se habilitan las rutas de prueba y algunas facilidades de diagnóstico.

Se incluyen algunas protecciones anti-spam básicas para limitar mensajes e imágenes repetidos o enviados demasiado seguido, los cambios de nombre, la creación de salas, la cantidad de participantes y la frecuencia de las acciones del reproductor. Si querés ajustar esos límites, están en `src/core/anti-spam-config.js`. Los valores se cargan al iniciar los módulos, así que hay que recargar la página después de modificarlos. Como se aplican en el cliente, no reemplazan las reglas de seguridad del servidor.

### Algunos comandos útiles

```bash
npm install                         # Instala las dependencias
npm run start:local                 # Levanta la página en la red local
npm run firewall:lan                # Permite el acceso desde la red local
npm run firewall:lan -- --remove    # Quita el permiso del firewall
npm run build                       # Genera la versión para publicar en dist/
npm run preview                     # Previsualiza localmente la última compilación
npm run lint                        # Ejecuta todos los linters
npm run lint:js                     # Revisa JavaScript
npm run lint:css                    # Revisa CSS y sus reglas de proyecto
npm run lint:html                   # Genera y revisa el HTML
```

### Arquitectura

El proyecto sigue una arquitectura basada en los principios de **FSD (Feature-Sliced Design)**, de manera pragmática para evitar cierta verbosidad que supondría implementar estrictamente todos sus lineamientos.

Por otra parte, los estilos CSS se organizan siguiendo **ITCSS (Inverted Triangle CSS)**, mientras que **BEM (Block Element Modifier)** se utiliza como convención para nombrar bloques, elementos y modificadores.

También se adoptó un criterio orientado a **evitar los llamados “números mágicos”**, definiendo variables para los distintos parámetros de diseño y ubicándolas al comienzo de cada archivo CSS. Estas se organizan desde los ajustes más generales, como paneles y contenedores, hasta los más específicos, como botones y textos.

Para mantener estos criterios de manera consistente durante el desarrollo, **se incorporaron distintos lints**, algunos desarrollados por mí y otros de terceros. No obstante, es posible que estos criterios no siempre se apliquen de manera uniforme en todo el código, ni que los lints detecten o señalen correctamente todas las desviaciones respecto de ellos.

Hay lints para **JavaScript (ESLint)**, **CSS (Stylelint y verificaciones propias de valores compartidos, nombres de propiedades y orden de componentes)** y **HTML (html-validate)**. `npm run lint` ejecuta todas estas comprobaciones.

También en el proyecto se utiliza **Node.js** para facilitar las tareas de desarrollo, como ejecutar los scripts, generar el HTML a partir de las plantillas, compilar los módulos y estilos con Vite y levantar el servidor local que permite compartir salas entre dispositivos de la red local, pero no es estrictamente necesario.

Por último, el proyecto utiliza **Vite** como herramienta de construcción para procesar los módulos de JavaScript, los estilos CSS y los archivos HTML, generando una versión optimizada lista para producción. Esto para mantener una organización modular del código sin tener que recurrir a un framework de interfaz.

```text
JS, HTML
src/
├── main.js                # Inicialización y coordinación
├── index.template.html    # Plantilla HTML principal
├── core/                  # Utilidades y acceso compartido al DOM
├── state/                 # Estado de sesión, reproductor, chat e interfaz
├── services/              # Transporte Firebase y transporte local
└── features/              # Funcionalidades separadas por dominio

CSS
public/styles/
├── tokens.css             # Valores globales de diseño
├── layout/ components/    # Estructura y componentes
└── mobile/ lobby/ player/ # Vistas y ajustes responsive

OTROS
scripts/
├── dev-server.js              # Servidor local y relay de salas en red
├── build-html.js              # Ensambla el HTML desde sus plantillas
└── ...                        # Inicio local, firewall y verificaciones
```

### Servicios de Firebase

Se usa Firebase como servicio en la nube para compartir los datos de cada participante con el resto de los participantes en una misma sala. Mediante Firebase Authentication se crea un usuario anónimo con un identificador propio. Así, no hace falta registrarse ni ingresar un correo o contraseña al entrar a una sala, y mediante las reglas de seguridad de Firebase se puede controlar el acceso.

Firebase Realtime Database guarda temporalmente los datos de cada sala, en el proyecto de Firebase configurado para la página. No son un historial permanente: cuando se desconecta el último participante, la aplicación elimina los datos de esa sala. Mientras está activa, la base avisa a los navegadores de los cambios para mantener sincronizados el video cargado y su reproducción, como también los datos del chat. Así, las acciones de una persona se reflejan en las demás sin que tengan que actualizar la página.

La configuración de Firebase se puede establecer en `public/firebase-config.js` o pegar completa en el diálogo de conexión. Una persona configura su proyecto; al validarla, la app la incorpora al enlace de invitación. Las demás personas usan ese enlace y se conectan al proyecto de quien creó la sala, sin configurar uno propio.

El proyecto debe tener habilitados Firebase Authentication anónima y Realtime Database, con reglas adecuadas para las rutas de las salas. La configuración web es visible para el navegador y no es una contraseña; las reglas controlan el acceso a los datos. Para enviar audios por el chat también hace falta Firebase Cloud Storage con sus reglas configuradas; el repositorio incluye `storage.rules`.

La aplicación intenta conectarse a Firebase cuando hay una configuración disponible. Si no está configurado o la conexión falla, usa el transporte local: las pestañas del mismo navegador se comunican entre sí y, al levantar la página con `scripts/dev-server.js`, el relay del servidor permite compartir salas entre dispositivos de la red local sin Firebase.

### Inicio en red local

Los scripts [`iniciar-local.bat`](iniciar-local.bat) y [`iniciar-local.sh`](iniciar-local.sh) preparan lo necesario para levantar la página. Si no encuentran Node.js 22 o superior, descargan una versión compatible en una carpeta de tu usuario. Hace falta conexión a Internet y, en macOS o Linux, `curl` o `wget`. También instalan las dependencias si faltan y configuran el firewall para permitir conexiones desde la red local, lo que puede pedir permisos de administrador. En Windows y Linux, la regla se limita al puerto TCP del servidor y a la subred local. En macOS, se autoriza Node.js en el firewall de aplicaciones. Después muestran la dirección IP y el puerto para acceder desde otros dispositivos. Dejá abierta la terminal mientras uses la página. Si Node.js ya está instalado, podés usar `npm run start:local` directamente.

Si otros dispositivos no pueden conectarse, ejecutá `npm run firewall:lan`. Para quitar la regla, ejecutá `npm run firewall:lan -- --remove`. Ambos comandos usan el [`script de configuración del firewall`](scripts/configure-lan-firewall.js).

### Compilación

Para compilar el proyecto necesitás Node.js 22 o superior y sus dependencias instaladas. El proceso arma `index.html` a partir de la plantilla y sus fragmentos, luego Vite procesa los módulos, los estilos y los recursos para generar una versión optimizada. El resultado listo para producción queda en la carpeta `dist/`. Para revisar el resultado antes de publicarlo podés ejecutar `npm run preview`.

## Acerca de

El proyecto nació a partir de un pedido freelance. Después seguí desarrollándolo y mejorándolo para usarlo yo mismo. Ya existen varias ofertas de este mismo estilo, pero se buscaba cubrir algunos requisitos que no suelen estar presentes en las opciones habituales. A partir de ese pedido fui agregando funciones y dándole al proyecto mi pequeño toque personal. También tuve que adaptarlo para poder publicarlo como código abierto.

Le puse mucho cariño y traté de resolver errores y detalles que note que suelen generar fricción en las experiencias que llegué a probar de distintas plataformas. El chat, por ejemplo, en particular, fue creciendo bastante: permite responder mensajes, enviar audios e imágenes, compartir GIF, usar emojis y reacciones, y abrir imágenes en un visor, entre otras cosas. Quizás terminó siendo demasiado complejo para el tamaño del proyecto, y al haberlo desarrollado yo solo, es posible que todavía queden errores o casos de uso por cubrir en toda la página.

Me gustaría seguir agregándole cosas, aunque también hay que saber cuándo parar. Tal vez más adelante incorpore nuevas funciones. Puede que también me hayan quedado cosas sin contemplar en el README, queda esa investigación como desafío para los que les interese. Lo comparto por si a alguien le interesa cómo funciona, o quiere usarlo o modificarlo: algunas funciones y animaciones me fueron particularmente complicadas de desarrollar, te invito a ver como funciona el proyecto por vos mismo. Si tenés dudas o sugerencias, podés [abrir un issue en el proyecto](https://github.com/IgnacioAusili/cine-juntos-demo/issues) o escribirme por correo. Espero que te resulte útil!!

## Licencia

Este proyecto se distribuye bajo la licencia [**GNU General Public License v3.0 o posterior**](https://www.gnu.org/licenses/gpl-3.0.html). Consultá el archivo [LICENSE](LICENSE) para ver los términos completos.

## Disclaimer

Cine Juntos se ofrece como una demostración del proyecto, sin garantía de disponibilidad, funcionamiento ininterrumpido ni adecuación a un uso particular. La aplicación no aloja ni distribuye videos. Cada usuario es responsable de los enlaces y mensajes que comparte, de contar con los derechos necesarios sobre el contenido y de respetar las leyes aplicables.
