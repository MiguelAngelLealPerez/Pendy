# Correcciones de login, listas y pendientes

Se comparó el código con MejoraSJR.zip sin sustituir la configuración Firebase del proyecto.

## Problemas encontrados

- Las rutas usaban CanActivate en vez de canActivate: Angular no ejecutaba el guard.
- La ruta de pendientes no estaba protegida.
- El selector todo.card no coincidía con la etiqueta todo-card de la plantilla.
- El login no redirigía a las listas y los servicios ocultaban errores de Firebase.
- Las listas estaban en users/{uid}/list, pero los pendientes se guardaban en lists/{listId}/todos.
- La carga de listas dependía de una lectura de sesión que podía completarse antes del login.
- No había acceso visible para crear listas ni mensajes para colecciones vacías.

## Firebase

En el proyecto appswebprogresivas, abre Firestore Database > Reglas.
Copia el contenido completo de firestore.rules y pulsa Publicar.
Son las mismas reglas proporcionadas: cada usuario accede únicamente a sus documentos.

Estructura utilizada por el código corregido:

    users/{uid}
    users/{uid}/list/{listId}
    users/{uid}/list/{listId}/todos/{todoId}

No pegues estas reglas en Realtime Database: la aplicación usa Cloud Firestore.

En Authentication, habilita Google como proveedor de inicio de sesión.
En Configuración > Dominios autorizados, comprueba localhost y el dominio donde publiques la aplicación.
Los proyectos nuevos pueden no incluir localhost automáticamente.

No se modificaron ni verificaron las reglas publicadas, credenciales ni configuración remota.
Los errores locales encontrados explican por qué podía faltar el login; no demuestran que alguna credencial haya vencido.

Si ya existen pendientes en la antigua colección lists/{listId}/todos, no aparecerán en la nueva ruta.
No se borraron ni migraron esos datos: primero debe verificarse a qué usuario pertenece cada lista.

Documentación:
- https://firebase.google.com/docs/firestore/security/rules-conditions
- https://firebase.google.com/docs/auth/web/google-signin
- https://firebase.google.com/docs/auth/faq-and-troubleshooting

## Ejecutar y verificar

La terminal no tenía una versión activa de Node. Para validar se utilizó la instalación existente de Node 16.20.2,
anteponiendo su carpeta al PATH solo en el proceso de prueba, sin cambiar la configuración global.

Activa una versión de Node compatible con este proyecto antiguo antes de ejecutar npm start.
Por ejemplo, con la instalación local que se usó para validar, en PowerShell:

    $env:PATH = "$env:LOCALAPPDATA\Author Software\nvm\installs\v16.20.2;" + $env:PATH
    npm.cmd start

Abre http://localhost:4200.

1. Sin sesión, entrar a /, /new o /lists/ID debe redirigir a /login.
2. Inicia sesión con Google: debe abrir Mis listas o la ruta solicitada.
3. Abre /new, escribe un nombre y guarda (se restauró el diseño original, sin enlaces nuevos).
4. Dentro de la lista, crea un pendiente: debe aparecer y el formulario debe limpiarse.
5. Vuelve a Mis listas y recarga para comprobar persistencia.
6. Cierra sesión y prueba otra cuenta: no debe mostrar datos de la anterior.
7. Si Firestore rechaza una lectura o escritura, debe aparecer un mensaje visible.

Pruebas locales completadas:
- TypeScript sin emisión.
- Compilación de producción (ng build --prod).
- Compilación del servidor de desarrollo (ng serve).
- node scripts/check-firebase-flow.js: rutas privadas, lectura y creación de listas/pendientes,
  validación de campos vacíos, cambio de cuenta, cierre de sesión, guards y propagación de errores del login.
  Estas pruebas usan Firebase simulado, no validan las reglas publicadas en el servicio.

La herramienta de navegador no estuvo disponible. Falta verificar visualmente y completar el flujo con una cuenta real.
El formulario /registro preexistente no implementa registro con correo/contraseña; el acceso funcional es con Google.

Diseño: se restauraron las plantillas originales, incluidos iconos, botones y tarjetas.
Se mantienen los mensajes solo cuando ocurre un error y el bloqueo de doble envío durante el guardado.
