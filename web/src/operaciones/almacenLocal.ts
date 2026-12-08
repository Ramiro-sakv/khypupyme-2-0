// Administra IndexedDB para los borradores y las solicitudes en curso. Cada clase de registro tiene sus claves y reglas de actualización.

import type { Command } from "./modelos";

export type MarcaBorrador = { key: string; revision: string };
export type RegistroBorrador<T> = MarcaBorrador & { value: T };
export type SolicitudPendiente = { scope: string; command: Command; draft?: MarcaBorrador };
type Store = "drafts" | "pending";

let opened: Promise<IDBDatabase> | undefined;
// Abre el almacenamiento del navegador. En una primera visita se crean los almacenes que usan los formularios.
function baseDeDatos() {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const solicitud = indexedDB.open("khypupyme2-commerce", 1);
    solicitud.onupgradeneeded = () => {
      solicitud.result.createObjectStore("drafts");
      solicitud.result.createObjectStore("pending");
    };
    solicitud.onsuccess = () => resolve(solicitud.result);
    solicitud.onerror = () => { opened = undefined; reject(solicitud.error); };
  });
  return opened;
}

// Ejecuta la lectura y el cambio bajo la misma transacción local. Revisar la revisión y guardar por separado permitiría que dos pestañas se pisaran.
async function edit<T, R>(nombre: Store, key: string, modo: IDBTransactionMode,
  apply: (store: IDBObjectStore, value: T | undefined, transaction: IDBTransaction) => R,
  writableScope?: string): Promise<R> {
  const db = await baseDeDatos();
  const stores: Store[] = modo === "readwrite" && (nombre === "pending" || writableScope) ? ["pending", "drafts"] : [nombre];
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, modo);
    const store = tx.objectStore(nombre);
    const solicitud = store.get(key);
    let resultado: R;
    let failure: unknown;
    tx.oncomplete = () => resolve(resultado);
    tx.onabort = () => reject(failure ?? tx.error);
    function applyChange() {
      try { resultado = apply(store, solicitud.result as T | undefined, tx); }
      catch (error) { failure = error; tx.abort(); }
    }
    solicitud.onsuccess = () => {
      if (!writableScope) { applyChange(); return; }
      const retired = tx.objectStore("pending").get("retired:" + writableScope);
      retired.onsuccess = () => {
        if (retired.result) { failure = new Error("Este espacio ya fue eliminado."); tx.abort(); return; }
        const closing = tx.objectStore("pending").get("closing:" + writableScope);
        closing.onsuccess = () => {
          if (closing.result) { failure = new Error("La confirmación del borrado está en curso."); tx.abort(); }
          else applyChange();
        };
      };
    };
  });
}

export function leerBorrador<T>(key: string) {
  return edit<RegistroBorrador<T>, RegistroBorrador<T> | undefined>("drafts", key, "readonly", (_, valor) => valor);
}

// Compara la versión esperada con la guardada antes de reemplazar el borrador.
export function guardarBorrador<T>(key: string, valor: T, expected: string | undefined) {
  return edit<RegistroBorrador<T>, MarcaBorrador>("drafts", key, "readwrite", (store, actual) => {
    if (actual?.revision !== expected) throw new Error("El borrador guardado cambió en otra ventana. Carga su versión antes de continuar.");
    const stamp = { key, revision: crypto.randomUUID() };
    store.put({ ...stamp, value: valor }, key);
    return stamp;
  }, key.split(":").slice(0, 2).join(":"));
}

export function consultarSolicitudPendiente(scope: string) {
  return edit<SolicitudPendiente, SolicitudPendiente | undefined>("pending", scope, "readonly", (_, valor) => valor);
}

export async function pendientesPorCuenta(accountId: string) {
  const db = await baseDeDatos();
  const prefix = accountId + ":";
  return new Promise<boolean>((resolve, reject) => {
    const consulta = db.transaction("pending", "readonly").objectStore("pending")
      .count(IDBKeyRange.bound(prefix, prefix + "\uffff"));
    consulta.onsuccess = () => resolve(consulta.result > 0);
    consulta.onerror = () => reject(consulta.error);
  });
}

export function limpiarAmbitoPractica(scope: string) {
  return edit<SolicitudPendiente, void>("pending", scope, "readwrite", (store, _, tx) => {
    store.delete(scope);
    store.put(true, "retired:" + scope);
    store.delete("closing:" + scope);
    const drafts = tx.objectStore("drafts");
    drafts.delete(IDBKeyRange.bound(scope + ":", scope + ":\uffff"));
  });
}

// Marca el contexto que se está preparando para borrar. Así otro flujo local puede saber que hay una baja en curso.
export function bloquearPorBaja(scope: string) {
  return edit<SolicitudPendiente, void>("pending", scope, "readwrite", (store, pending) => {
    if (pending) throw new Error("Consulta la operación pendiente de este navegador antes de borrar.");
    store.put(true, "closing:" + scope);
  });
}

export function desbloquearPorBaja(scope: string) {
  return edit<SolicitudPendiente, void>("pending", scope, "readwrite", (store) => { store.delete("closing:" + scope); });
}

export function bajaBloqueada(scope: string) {
  return edit<boolean, boolean>("pending", "closing:" + scope, "readonly", (_, valor) => !!valor);
}

// Restringe los envíos sin resolver del mismo contexto. Una segunda pestaña obtiene el registro existente en lugar de tomar su lugar.
export function reservarSolicitud(registro: SolicitudPendiente) {
  return edit<SolicitudPendiente, SolicitudPendiente>("pending", registro.scope, "readwrite", (store, actual) => {
    if (actual) return actual;
    store.add(registro, registro.scope);
    return registro;
  }, registro.scope);
}

// Al confirmar se puede retirar el borrador asociado. La revisión protege un borrador posterior aunque pertenezca a la misma pantalla.
export function retirarSolicitud(registro: SolicitudPendiente, confirmed: boolean) {
  return edit<SolicitudPendiente, void>("pending", registro.scope, "readwrite", (store, actual, tx) => {
    if (actual?.command.operationId !== registro.command.operationId) return;
    store.delete(registro.scope);
    const stamp = actual.draft;
    if (!confirmed || !stamp) return;
    const drafts = tx.objectStore("drafts");
    const get = drafts.get(stamp.key);
    get.onsuccess = () => {
      if ((get.result as MarcaBorrador | undefined)?.revision === stamp.revision) drafts.delete(stamp.key);
    };
  });
}
