use std::{fs, io::ErrorKind, path::PathBuf, ptr::null};
use tauri::{AppHandle, Manager};
use windows_sys::Win32::Foundation::LocalFree;
use windows_sys::Win32::Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};

const ERROR: &str = "No se pudo acceder a la sesión protegida.";

fn ruta_secreto(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    if !matches!(name, "token" | "handshake") {
        return Err(ERROR.into());
    }
    let carpeta = app.path().app_local_data_dir().map_err(|_| ERROR)?;
    fs::create_dir_all(&carpeta).map_err(|_| ERROR)?;
    Ok(carpeta.join(format!("{name}.dpapi")))
}

fn proteger(bytes: &[u8], cifrar: bool) -> Result<Vec<u8>, String> {
    let entrada = CRYPT_INTEGER_BLOB {
        cbData: bytes.len().try_into().map_err(|_| ERROR)?,
        pbData: bytes.as_ptr().cast_mut(),
    };
    let mut salida = CRYPT_INTEGER_BLOB::default();
    // DPAPI allocates the salida buffer for both operations and requires LocalFree.
    unsafe {
        let resultado = if cifrar {
            CryptProtectData(
                &entrada,
                null(),
                null(),
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut salida,
            )
        } else {
            CryptUnprotectData(
                &entrada,
                std::ptr::null_mut(),
                null(),
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut salida,
            )
        };
        if resultado == 0 || salida.pbData.is_null() {
            return Err(ERROR.into());
        }
        let copia = std::slice::from_raw_parts(salida.pbData, salida.cbData as usize).to_vec();
        if !cifrar {
            std::ptr::write_bytes(salida.pbData, 0, salida.cbData as usize);
        }
        LocalFree(salida.pbData.cast());
        Ok(copia)
    }
}

#[tauri::command]
pub fn native_save(app: AppHandle, name: String, value: String) -> Result<(), String> {
    if value.is_empty() || value.len() > 65536 {
        return Err(ERROR.into());
    }
    let ruta = ruta_secreto(&app, &name)?;
    let temporal = ruta.with_extension("pending");
    fs::write(&temporal, proteger(value.as_bytes(), true)?).map_err(|_| ERROR)?;
    fs::rename(temporal, ruta).map_err(|_| ERROR.into())
}

#[tauri::command]
pub fn native_load(app: AppHandle, name: String) -> Result<Option<String>, String> {
    match fs::read(ruta_secreto(&app, &name)?) {
        Ok(datos) => String::from_utf8(proteger(&datos, false)?)
            .map(Some)
            .map_err(|_| ERROR.into()),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err(ERROR.into()),
    }
}

#[tauri::command]
pub fn native_clear(app: AppHandle, name: String) -> Result<(), String> {
    match fs::remove_file(ruta_secreto(&app, &name)?) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        Err(_) => Err(ERROR.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::proteger;

    #[test]
    fn protege_la_sesion_del_usuario_actual() {
        let secreto = b"fictitious-pilot-session";
        let protegido = proteger(secreto, true).unwrap();
        assert_ne!(secreto.as_slice(), protegido);
        assert_eq!(secreto.as_slice(), proteger(&protegido, false).unwrap());
    }
}
