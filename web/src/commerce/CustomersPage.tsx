import { useState } from "react";
import { Button, Card, DataTable } from "../ui/Primitives";
import { useCommerceData } from "./CommerceContext";
import { CommerceHeading, LoadFeedback, NoRecords, Pages, SearchForm } from "./CommerceUi";
import { CustomerEditor } from "./CustomerEditor";
import type { Customer, Page } from "./models";

export function CustomersPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Customer | "new" | null>(null);
  const data = useCommerceData<Page<Customer>>("/customers?" + new URLSearchParams({ search, page: String(page) }));

  return <div className="commerce-stack">
    <CommerceHeading title="Clientes"><Button icon="plus" onClick={() => setEditing("new")}>Nuevo cliente</Button></CommerceHeading>
    {editing && <CustomerEditor key={editing === "new" ? "new" : editing.id} customer={editing === "new" ? undefined : editing}
      onClose={() => setEditing(null)} onSaved={() => setEditing(null)} />}
    <Card>
      <SearchForm label="Buscar por nombre, código o teléfono" onSearch={(value) => { setSearch(value); setPage(1); }} />
      {!data.data ? <LoadFeedback {...data} /> : data.data.items.length === 0 ? <NoRecords>Los clientes registrados aparecerán aquí.</NoRecords> :
        <DataTable caption="Clientes registrados" columns={["Cliente", "Código", "Teléfono", "Acción"]}
          rows={data.data.items.map((customer) => ({ id: customer.id, cells: [
            customer.name, customer.code ?? "—", customer.phone || "—", <Button variant="secondary" onClick={() => setEditing(customer)}>Editar</Button>,
          ] }))} />}
      <Pages index={page} hasMore={data.data?.hasMore} onChange={setPage} />
    </Card>
  </div>;
}
