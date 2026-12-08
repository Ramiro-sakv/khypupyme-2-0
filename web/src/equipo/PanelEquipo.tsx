import { useEffect, useState } from "react";
import { change, get } from "../infraestructura/clienteApi";
import type { components } from "../api/schema";
import { Aviso, Boton, Tarjeta, TablaDatos, CampoSeleccion, CampoTexto } from "../interfaz/Controles";
import { EstadoCarga, Paginacion } from "../operaciones/ControlesComerciales";
import { nombreComprobante, timestamp } from "../operaciones/modelos";
import type { Page } from "../operaciones/modelos";
import { apiNegocios } from "../negocios/modelos";

type Member = components["schemas"]["TeamMemberInfo"];
type Activity = components["schemas"]["TeamActivityInfo"];
export const nombreRol = (role: string) => role === "cashier" ? "Cajero" : "Encargado de Almacén";

export function PanelEquipo({ business: negocio }: { business: string }) {
  const ruta = apiNegocios + "/" + negocio + "/team";
  const [correo, setEmail] = useState("");
  const [role, setRole] = useState("cashier");
  const [members, setMembers] = useState<Member[]>();
  const [activity, setActivity] = useState<Page<Activity>>();
  const [pagina, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [procesando, setBusy] = useState(false);
  const [revoke, setRevoke] = useState<Member>();
  const reload = () => setRevision((valor) => valor + 1);

  useEffect(() => {
    const ctrl = new AbortController();
    void Promise.all([get<Member[]>(ruta, ctrl.signal), get<Page<Activity>>(ruta + "/activity?page=" + pagina, ctrl.signal)])
      .then(([team, log]) => { if (!ctrl.signal.aborted) { setMembers(team); setActivity(log); } })
      .catch((failure: unknown) => { if (!ctrl.signal.aborted) setError(failure instanceof Error ? failure.message : "No se pudo cargar el equipo."); });
    return () => ctrl.abort();
  }, [ruta, pagina, revision]);

  async function save(remove?: Member) {
    setBusy(true); setFeedback(""); setError("");
    try {
      if (remove) {
        await change(ruta + "/" + remove.accountId, "DELETE");
        setRevoke(undefined);
      } else {
        await change(ruta, "PUT", { email: correo, role });
        setEmail("");
      }
      setFeedback(remove ? "Acceso retirado." : "Puesto guardado.");
      reload();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo guardar el cambio."); }
    finally { setBusy(false); }
  }

  return <Tarjeta>
    <h2>Equipo del negocio</h2>
    <p>Cada empleado entra con su propia cuenta verificada. El puesto se aplica únicamente a este negocio.</p>
    <form className="account-form" onSubmit={(evento) => { evento.preventDefault(); void save(); }}>
      <CampoTexto label="Correo verificado del empleado" type="email" value={correo} maxLength={256} required
        onChange={(evento) => setEmail(evento.target.value)} />
      <CampoSeleccion label="Puesto" value={role} onChange={(evento) => setRole(evento.target.value)}>
        <option value="cashier">Cajero</option><option value="warehouse">Encargado de Almacén</option>
      </CampoSeleccion>
      <Boton type="submit" disabled={procesando}>Guardar puesto</Boton>
    </form>
    {feedback && <Aviso tone="success">{feedback}</Aviso>}
    {error && <Aviso tone="error">{error}</Aviso>}
    {!members ? <EstadoCarga error={error} reload={reload} /> : !members.length ? <p>Todavía no hay empleados asignados.</p> :
      <TablaDatos caption="Accesos activos" columns={["Correo", "Puesto", "Acción"]}
        rows={members.map((member) => ({ id: member.accountId, cells: [member.email, nombreRol(member.role),
          <div className="inline-actions">
            <Boton variant="secondary" disabled={procesando} onClick={() => { setEmail(member.email); setRole(member.role); }}>Editar puesto</Boton>
            <Boton variant="plain" disabled={procesando} onClick={() => setRevoke(member)}>Retirar acceso</Boton>
          </div>,
        ] }))} />}
    {revoke && <div className="account-form"><Aviso>¿Retirar el acceso de {revoke.email} a este negocio?</Aviso>
      <div className="inline-actions"><Boton variant="secondary" disabled={procesando} onClick={() => setRevoke(undefined)}>Cancelar</Boton>
        <Boton disabled={procesando} onClick={() => void save(revoke)}>Confirmar retiro</Boton></div></div>}
    <h3>Actividad del equipo</h3>
    {activity && (activity.items.length ? <>
      <TablaDatos caption="Operaciones confirmadas por empleados" columns={["Fecha", "Cuenta", "Operación", "Referencia"]}
        rows={activity.items.map((elemento) => ({ id: elemento.operationId + elemento.email,
          cells: [timestamp(elemento.at), elemento.email, nombreComprobante(elemento.kind), elemento.entityId] }))} />
      <Paginacion index={pagina} hasMore={activity.hasMore} onChange={setPage} />
    </> : <p>Todavía no hay operaciones del equipo.</p>)}
  </Tarjeta>;
}
