#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod navegador;
mod sesion;

use base64::{engine::general_purpose::STANDARD, Engine};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
async fn native_save_file(app: AppHandle, name: String, content: String) -> Result<(), String> {
    let (nombre_base, extension_archivo) =
        name.rsplit_once('.').ok_or("Nombre de archivo inválido.")?;
    if nombre_base.is_empty()
        || !nombre_base.bytes().all(|caracter| {
            caracter.is_ascii_alphanumeric() || caracter == b'-' || caracter == b'_'
        })
        || !matches!(extension_archivo, "pdf" | "json" | "xml")
    {
        return Err("Nombre de archivo inválido.".into());
    }
    let bytes = STANDARD
        .decode(content)
        .map_err(|_| "Contenido de archivo inválido.")?;
    let extension_archivo = extension_archivo.to_owned();
    tauri::async_runtime::spawn_blocking(move || {
        let seleccionado = app
            .dialog()
            .file()
            .add_filter("KhypuPyme", &[&extension_archivo])
            .set_file_name(name)
            .blocking_save_file();
        if let Some(destino) = seleccionado {
            let ruta = destino.into_path().map_err(|_| "Ubicación inválida.")?;
            std::fs::write(ruta, bytes).map_err(|_| "No se pudo guardar el archivo.")?;
        }
        Ok(())
    })
    .await
    .map_err(|_| "No se pudo abrir el diálogo de archivos.".to_owned())?
}

#[tauri::command]
fn native_print_receipt(window: tauri::WebviewWindow) -> Result<(), String> {
    window
        .print()
        .map_err(|_| "No se pudo abrir el diálogo de impresión.".into())
}

fn main() {
    tauri::Builder::default()
        .manage(navegador::RetornoIngreso::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri::plugin::Builder::<_, ()>::new("pilot-navigation")
                .on_navigation(|_, url| {
                    url.scheme() == "https" && url.host_str() == Some("tauri.localhost")
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            navegador::native_start,
            navegador::native_callback,
            sesion::native_load,
            sesion::native_save,
            sesion::native_clear,
            native_save_file,
            native_print_receipt
        ])
        .run(tauri::generate_context!())
        .expect("No se pudo iniciar KhypuPyme.");
}
