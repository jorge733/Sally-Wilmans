import { edadNino, edades, fechaCorta, fechaHora, fechaLarga, fechaSalida, hayDato, nombreNino, rangoDias } from "@/lib/format";
import { diasInscritos, diasSemana, textoSemanaInscrita } from "@/lib/salida-utils";
import type { Inscripcion, Nino, Salida, Semana } from "@/lib/types";

type Props = {
  salida: Salida;
  semana?: Semana;
  dia: string | null;
  inscripciones: Inscripcion[];
};

type Fila = Nino & { insc: Inscripcion };

/** Apellidos primero, para pasar lista como en el colegio. */
function claveOrden(n: Nino): string {
  return [n.apellidoPaterno, n.apellidoMaterno, n.nombre].filter(Boolean).join(" ");
}

function Casilla() {
  return <span className="hoja-casilla" aria-hidden />;
}

/**
 * Hoja para imprimir y llevar a la salida: lista de asistencia con casillas de llegada y retiro,
 * datos de salud destacados y los teléfonos a mano. Solo se ve al imprimir.
 */
export function HojaSalida({ salida, semana, dia, inscripciones }: Props) {
  const filas: Fila[] = inscripciones
    .flatMap((i) => i.ninos.map((n) => ({ ...n, insc: i })))
    .sort((a, b) => claveOrden(a).localeCompare(claveOrden(b), "es", { sensitivity: "base" }));
  const conSalud = filas.filter((n) => hayDato(n.salud) || hayDato(n.alergias));
  const conComentarios = inscripciones.filter((i) => hayDato(i.comentarios));
  // Semana sin día elegido: una casilla por cada día de la semana.
  const diasCols = semana && !dia ? diasSemana(semana) : [];
  const conFechas = salida.semanas.length > 0 && !semana;

  const cuando = dia
    ? fechaLarga(dia, true)
    : semana
      ? `Semana del ${rangoDias(semana.inicio, semana.fin)}`
      : fechaSalida(salida, true);

  return (
    <div className="hoja-salida">
      <header className="hoja-encabezado">
        <div>
          <p className="hoja-club">Club de la Montaña · Lista para la salida</p>
          <h1 className="hoja-titulo">{salida.titulo}</h1>
          <p className="hoja-cuando">{cuando}</p>
          <dl className="hoja-datos">
            <div>
              <dt>Horario</dt>
              <dd>
                {salida.horaInicio} a {salida.horaFin} h
              </dd>
            </div>
            {hayDato(salida.puntoEncuentro) && (
              <div>
                <dt>Encuentro</dt>
                <dd>{salida.puntoEncuentro}</dd>
              </div>
            )}
            {hayDato(salida.lugar) && (
              <div>
                <dt>Lugar</dt>
                <dd>{salida.lugar}</dd>
              </div>
            )}
            <div>
              <dt>Edades</dt>
              <dd>{edades(salida.edadMin, salida.edadMax)}</dd>
            </div>
          </dl>
        </div>
        <div className="hoja-resumen">
          <div className="hoja-total">
            <b>{filas.length}</b>
            <span>{filas.length === 1 ? "niño inscrito" : "niños inscritos"}</span>
          </div>
          <div className="hoja-conteo">
            <span>Llegaron:</span> <i />
          </div>
          <div className="hoja-conteo">
            <span>Retirados:</span> <i />
          </div>
          <div className="hoja-conteo">
            <span>Encargado/a:</span> <i />
          </div>
        </div>
      </header>

      {conSalud.length > 0 && (
        <section className="hoja-salud">
          <h2>⚠ Atención: salud y alergias ({conSalud.length})</h2>
          <ul>
            {conSalud.map((n, i) => (
              <li key={i}>
                <b>{nombreNino(n)}</b>
                {hayDato(n.alergias) && (
                  <>
                    {" "}
                    · <u>Alergias:</u> {n.alergias}
                  </>
                )}
                {hayDato(n.salud) && <> · {n.salud}</>}
                {n.grupoSanguineo && <> · Grupo {n.grupoSanguineo}</>}
                {n.insc.centroMedico && <> · Centro médico: {n.insc.centroMedico}</>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {filas.length === 0 ? (
        <p className="hoja-vacia">Todavía no hay inscripciones.</p>
      ) : (
        <table className="hoja-tabla">
          <thead>
            <tr>
              <th className="hoja-num">N°</th>
              {diasCols.length > 0 ? (
                diasCols.map((f) => {
                  const c = fechaCorta(f);
                  return (
                    <th key={f} className="hoja-check">
                      {c.semana}
                      <br />
                      {c.dia}
                    </th>
                  );
                })
              ) : (
                <>
                  <th className="hoja-check">Llegó</th>
                  <th className="hoja-check">Se fue</th>
                </>
              )}
              <th>Niño o niña</th>
              {conFechas && <th>Fechas</th>}
              <th>Salud</th>
              <th>Apoderado</th>
              <th>Emergencia</th>
              <th>Autorizado a retirar</th>
              <th className="hoja-firma">Hora y firma de retiro</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((n, i) => {
              const alerta = hayDato(n.salud) || hayDato(n.alergias);
              const elegida = semana && n.insc.semanas?.find((w) => w.id === semana.id);
              const vaEl = (f: string) => Boolean(elegida && diasInscritos(elegida).includes(f));
              return (
                <tr key={i} className={alerta ? "hoja-alerta" : undefined}>
                  <td className="hoja-num">{i + 1}</td>
                  {diasCols.length > 0 ? (
                    diasCols.map((f) => (
                      <td key={f} className="hoja-check">
                        {vaEl(f) ? <Casilla /> : <span className="hoja-no">—</span>}
                      </td>
                    ))
                  ) : (
                    <>
                      <td className="hoja-check">
                        <Casilla />
                      </td>
                      <td className="hoja-check">
                        <Casilla />
                      </td>
                    </>
                  )}
                  <td>
                    <b className="hoja-nombre">
                      {alerta && "⚠ "}
                      {nombreNino(n)}
                    </b>
                    <div className="hoja-sub">
                      {edadNino(n)}
                      {n.rut && (
                        <>
                          {" · "}
                          <span className="whitespace-nowrap">{n.rut}</span>
                        </>
                      )}
                    </div>
                    {n.insc.estado === "por_confirmar" && <div className="hoja-pago">Pago por confirmar</div>}
                  </td>
                  {conFechas && (
                    <td className="hoja-sub">
                      {n.insc.semanas?.map((w) => (
                        <div key={w.id}>{textoSemanaInscrita(w)}</div>
                      ))}
                    </td>
                  )}
                  <td>
                    {hayDato(n.alergias) && (
                      <div>
                        <b>Alergias:</b> {n.alergias}
                      </div>
                    )}
                    {hayDato(n.salud) && <div>{n.salud}</div>}
                    {!alerta && <span className="hoja-no">Sin observaciones</span>}
                    {n.grupoSanguineo && <div className="hoja-sub">Grupo {n.grupoSanguineo}</div>}
                  </td>
                  <td>
                    {n.insc.apoderado.nombre}
                    <div className="hoja-tel">{n.insc.apoderado.telefono}</div>
                  </td>
                  <td>
                    {n.insc.emergencia.nombre}
                    {hayDato(n.insc.emergencia.relacion) && (
                      <span className="hoja-sub"> ({n.insc.emergencia.relacion})</span>
                    )}
                    <div className="hoja-tel">{n.insc.emergencia.telefono}</div>
                  </td>
                  <td>
                    {n.insc.retiro ? (
                      <>
                        {n.insc.retiro.nombre}
                        <div className="hoja-tel">{n.insc.retiro.telefono}</div>
                      </>
                    ) : (
                      <span className="hoja-no">El apoderado</span>
                    )}
                  </td>
                  <td className="hoja-firma" />
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {conComentarios.length > 0 && (
        <section className="hoja-bloque">
          <h2>Lo que nos contaron las familias</h2>
          <ul>
            {conComentarios.map((i) => (
              <li key={i.id}>
                <b>{i.ninos.map(nombreNino).join(", ")}:</b> {i.comentarios}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="hoja-bloque hoja-notas">
        <h2>Notas de la salida</h2>
        <div />
        <div />
        <div />
      </section>

      <p className="hoja-pie">Impreso el {fechaHora(Date.now())} · Datos confidenciales: no dejar a la vista ni botar sin romper.</p>
    </div>
  );
}
