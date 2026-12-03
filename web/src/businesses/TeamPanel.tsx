import { useEffect, useState } from "react";
import { change, get } from "../api/client";
import type { components } from "../api/schema";
import { Alert, Button, Card, DataTable, SelectField, TextField } from "../ui/Primitives";
import { LoadFeedback, Pages } from "../commerce/CommerceUi";
import { documentName, timestamp } from "../commerce/models";
import type { Page } from "../commerce/models";
import { businessApi } from "./models";

type Member = components["schemas"]["TeamMemberInfo"];
type Activity = components["schemas"]["TeamActivityInfo"];
export const roleName = (role: string) => role === "cashier" ? "Cajero" : "Encargado de Almacén";

export function TeamPanel({ business }: { business: string }) {
  const path = businessApi + "/" + business + "/team";
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("cashier");
  const [members, setMembers] = useState<Member[]>();
  const [activity, setActivity] = useState<Page<Activity>>();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revoke, setRevoke] = useState<Member>();
  const reload = () => setRevision((value) => value + 1);

  useEffect(() => {
    const ctrl = new AbortController();
    void Promise.all([get<Member[]>(path, ctrl.signal), get<Page<Activity>>(path + "/activity?page=" + page, ctrl.signal)])
      .then(([team, log]) => { if (!ctrl.signal.aborted) { setMembers(team); setActivity(log); } })
      .catch((failure: unknown) => { if (!ctrl.signal.aborted) setError(failure instanceof Error ? failure.message : "No se pudo cargar el equipo."); });
    return () => ctrl.abort();
  }, [path, page, revision]);

  async function save(remove?: Member) {
    setBusy(true); setFeedback(""); setError("");
    try {
      if (remove) {
        await change(path + "/" + remove.accountId, "DELETE");
        setRevoke(undefined);
      } else {
        await change(path, "PUT", { email, role });
        setEmail("");
      }
      setFeedback(remove ? "Acceso retirado." : "Puesto guardado.");
      reload();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo guardar el cambio."); }
    finally { setBusy(false); }
  }

  return <Card>
    <h2>Equipo del negocio</h2>
    <p>Cada empleado entra con su propia cuenta verificada. El puesto se aplica únicamente a este negocio.</p>
    <form className="account-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <TextField label="Correo verificado del empleado" type="email" value={email} maxLength={256} required
        onChange={(event) => setEmail(event.target.value)} />
      <SelectField label="Puesto" value={role} onChange={(event) => setRole(event.target.value)}>
        <option value="cashier">Cajero</option><option value="warehouse">Encargado de Almacén</option>
      </SelectField>
      <Button type="submit" disabled={busy}>Guardar puesto</Button>
    </form>
    {feedback && <Alert tone="success">{feedback}</Alert>}
    {error && <Alert tone="error">{error}</Alert>}
    {!members ? <LoadFeedback error={error} reload={reload} /> : !members.length ? <p>Todavía no hay empleados asignados.</p> :
      <DataTable caption="Accesos activos" columns={["Correo", "Puesto", "Acción"]}
        rows={members.map((member) => ({ id: member.accountId, cells: [member.email, roleName(member.role),
          <div className="inline-actions">
            <Button variant="secondary" disabled={busy} onClick={() => { setEmail(member.email); setRole(member.role); }}>Editar puesto</Button>
            <Button variant="plain" disabled={busy} onClick={() => setRevoke(member)}>Retirar acceso</Button>
          </div>,
        ] }))} />}
    {revoke && <div className="account-form"><Alert>¿Retirar el acceso de {revoke.email} a este negocio?</Alert>
      <div className="inline-actions"><Button variant="secondary" disabled={busy} onClick={() => setRevoke(undefined)}>Cancelar</Button>
        <Button disabled={busy} onClick={() => void save(revoke)}>Confirmar retiro</Button></div></div>}
    <h3>Actividad del equipo</h3>
    {activity && (activity.items.length ? <>
      <DataTable caption="Operaciones confirmadas por empleados" columns={["Fecha", "Cuenta", "Operación", "Referencia"]}
        rows={activity.items.map((item) => ({ id: item.operationId + item.email,
          cells: [timestamp(item.at), item.email, documentName(item.kind), item.entityId] }))} />
      <Pages index={page} hasMore={activity.hasMore} onChange={setPage} />
    </> : <p>Todavía no hay operaciones del equipo.</p>)}
  </Card>;
}
