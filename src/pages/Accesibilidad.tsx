import type { ReactNode } from 'react'
import { useTituloPagina } from '../hooks/useTituloPagina'

const TITULO = 'Declaración de accesibilidad'
const FECHA_REVISION = '18 de diciembre de 2026'

const claseEnlace =
  'rounded font-semibold text-acento underline underline-offset-4 hover:text-texto'

function Seccion({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-bold text-texto sm:text-2xl">
        {titulo}
      </h2>
      {children}
    </section>
  )
}

function Tecla({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-borde bg-secundario px-1.5 py-0.5 font-mono text-sm text-texto">
      {children}
    </kbd>
  )
}

const ATAJOS: { teclas: ReactNode; accion: string }[] = [
  { teclas: <Tecla>Tab</Tecla>, accion: 'Primer Tab de cada página: muestra «Saltar al contenido».' },
  {
    teclas: (
      <>
        <Tecla>Tab</Tecla> / <Tecla>Shift</Tecla> + <Tecla>Tab</Tecla>
      </>
    ),
    accion: 'Avanzar o retroceder entre enlaces, campos y botones.',
  },
  {
    teclas: (
      <>
        <Tecla>Enter</Tecla> / <Tecla>Espacio</Tecla>
      </>
    ),
    accion: 'Activar el botón o enlace que tiene el foco.',
  },
  { teclas: <Tecla>Esc</Tecla>, accion: 'Cerrar diálogos y el menú en celular; en el chat, volver al campo de mensaje.' },
  { teclas: <Tecla>Enter</Tecla>, accion: 'En el chat: enviar el mensaje.' },
  {
    teclas: (
      <>
        <Tecla>Shift</Tecla> + <Tecla>Enter</Tecla>
      </>
    ),
    accion: 'En el chat: escribir una nueva línea.',
  },
]

function Accesibilidad() {
  useTituloPagina(TITULO)
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-10 text-texto-suave">
      <header className="flex flex-col gap-3">
        <h1 tabIndex={-1} className="text-3xl font-bold wrap-break-word text-texto sm:text-4xl">
          {TITULO}
        </h1>
        <p>
          Salón de Estudio quiere que cualquier estudiante pueda registrarse, entrar a una sala, chatear, usar su
          cámara y micrófono y compartir su pantalla, también si usa solo el teclado o un lector de pantalla.
        </p>
        <p className="text-sm">Última revisión: {FECHA_REVISION}.</p>
      </header>

      <Seccion id="estado" titulo="Estado de cumplimiento">
        <p>
          La aplicación se diseñó y se revisó con las{' '}
          <a
            href="https://www.w3.org/TR/WCAG22/"
            className={claseEnlace}
            target="_blank"
            rel="noreferrer"
          >
            Pautas de Accesibilidad para el Contenido Web (WCAG) 2.2
            <span className="sr-only"> (se abre en una pestaña nueva)</span>
          </a>
          , niveles A y AA. Es <strong className="text-texto">parcialmente conforme</strong>: cumple la mayoría
          de los criterios y las excepciones se explican más abajo.
        </p>
      </Seccion>

      <Seccion id="que-puedes-hacer" titulo="Qué puedes hacer">
        <ul className="flex list-disc flex-col gap-2 pl-6">
          <li>Usar todas las pantallas solo con el teclado, con el foco siempre visible.</li>
          <li>
            Usar la aplicación con un lector de pantalla como NVDA o VoiceOver: los botones dicen su estado (por ejemplo, «Micrófono
            apagado») y se anuncian los mensajes nuevos, quién entra o sale de la sala y quién está presentando.
          </li>
          <li>Ampliar el texto hasta el 200 % y usarla en celular en vertical u horizontal sin perder contenido.</li>
          <li>Leer textos y controles con contraste suficiente sobre el fondo oscuro (mínimo 4,5:1 en texto).</li>
          <li>Seguir usando el chat aunque no des permiso de cámara o micrófono.</li>
          <li>Corregir errores en los formularios: cada campo explica qué falta y conserva lo que escribiste.</li>
        </ul>
      </Seccion>

      <Seccion id="atajos" titulo="Teclas útiles">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Teclas y lo que hacen en Salón de Estudio</caption>
          <thead>
            <tr className="border-b border-borde text-texto">
              <th scope="col" className="py-2 pr-4 font-semibold">
                Tecla
              </th>
              <th scope="col" className="py-2 font-semibold">
                Qué hace
              </th>
            </tr>
          </thead>
          <tbody>
            {ATAJOS.map(({ teclas, accion }) => (
              <tr key={accion} className="border-b border-borde align-top">
                <td className="py-2 pr-4 whitespace-nowrap">{teclas}</td>
                <td className="py-2">{accion}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Seccion>

      <Seccion id="limitaciones" titulo="Limitaciones conocidas">
        <ul className="flex list-disc flex-col gap-2 pl-6">
          <li>
            <strong className="text-texto">Pantallas compartidas por otros participantes.</strong> Son imágenes en
            vivo: un lector de pantalla no puede leer su contenido. Pide a quien presenta que describa lo que muestra
            o que comparta el documento por el chat.
          </li>
          <li>
            <strong className="text-texto">Audio de la llamada sin subtítulos.</strong> La aplicación no genera
            subtítulos automáticos de lo que se habla. El chat sirve como alternativa escrita.
          </li>
          <li>
            <strong className="text-texto">Compartir pantalla en celular.</strong> Los navegadores móviles no lo
            permiten; en celular puedes ver lo que otros comparten, pero no presentar.
          </li>
          <li>
            <strong className="text-texto">Inicio de sesión con Google.</strong> Se abre una ventana de Google cuya
            accesibilidad no depende de nosotros.
          </li>
        </ul>
      </Seccion>

      <Seccion id="como-revisamos" titulo="Cómo lo revisamos">
        <ul className="flex list-disc flex-col gap-2 pl-6">
          <li>Revisión de los criterios WCAG 2.2 A y AA en todas las pantallas, en computador y en celular.</li>
          <li>Recorrido completo de las tareas principales solo con teclado y con el lector de pantalla NVDA.</li>
          <li>Auditorías automáticas con Lighthouse y axe en las pantallas principales.</li>
          <li>Pruebas de usabilidad con cuatro estudiantes que no conocían la aplicación.</li>
        </ul>
        <p>
          Navegadores con los que se probó: Chrome, Edge y Firefox en computador, y Chrome en celular, en sus
          versiones recientes.
        </p>
      </Seccion>

      <Seccion id="contacto" titulo="Cuéntanos si algo no funciona">
        <p>
          Si encuentras una barrera de accesibilidad, escríbenos en el{' '}
          <a
            href="https://github.com/MiniProyecto-II"
            className={claseEnlace}
            target="_blank"
            rel="noreferrer"
          >
            repositorio del proyecto en GitHub
            <span className="sr-only"> (se abre en una pestaña nueva)</span>
          </a>
          . Indica la pantalla, qué intentabas hacer y qué navegador o lector de pantalla usas. Respondemos en un
          plazo de cinco días hábiles.
        </p>
        <p className="text-sm">
          Salón de Estudio es un proyecto académico del Equipo 7 del curso Proyecto Integrador, Universidad del
          Valle.
        </p>
      </Seccion>
    </article>
  )
}

export default Accesibilidad
