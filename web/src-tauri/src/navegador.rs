use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::State;
use url::Url;

const URL_RETORNO: &str = "http://127.0.0.1:43823";
const ORIGEN: &str = match option_env!("KHYPU_NATIVE_ORIGIN") {
    Some(value) => value,
    None => "https://khypupyme2-piloto.onrender.com",
};

#[derive(Default)]
pub struct RetornoIngreso(Arc<Mutex<Option<String>>>);

#[tauri::command]
pub fn native_start(url: String, callback: State<RetornoIngreso>) -> Result<(), String> {
    let destino = Url::parse(&url).map_err(|_| "Destino inválido.")?;
    if destino.origin().ascii_serialization() != ORIGEN
        || destino.path() != "/connect/authorize"
        || destino.fragment().is_some()
        || !destino.username().is_empty()
        || destino.password().is_some()
    {
        return Err("El destino de ingreso no corresponde al piloto.".into());
    }
    let estado = destino
        .query_pairs()
        .find(|(key, _)| key == "state")
        .map(|(_, value)| value.into_owned())
        .filter(|value| {
            value.len() == 43
                && value
                    .bytes()
                    .all(|ch| ch.is_ascii_alphanumeric() || ch == b'_' || ch == b'-')
        })
        .ok_or("Falta el estado del ingreso.")?;
    let receptor = TcpListener::bind(("127.0.0.1", 43823))
        .map_err(|_| "Ya hay un ingreso usando el puerto 43823.")?;
    receptor
        .set_nonblocking(true)
        .map_err(|_| "No se pudo preparar el regreso.")?;
    *callback
        .0
        .lock()
        .map_err(|_| "No se pudo preparar el regreso.")? = None;

    Command::new("rundll32.exe")
        .creation_flags(0x08000000)
        .arg("url.dll,FileProtocolHandler")
        .arg(destino.as_str())
        .spawn()
        .map_err(|_| "No se pudo abrir el navegador.")?;

    let destino_retorno = callback.0.clone();
    std::thread::spawn(move || {
        let inicio = Instant::now();
        while inicio.elapsed() < Duration::from_secs(300) {
            if let Ok((mut conexion, _)) = receptor.accept() {
                if let Some(url) = aceptar_retorno(&mut conexion, &estado) {
                    if let Ok(mut actual) = destino_retorno.lock() {
                        *actual = Some(url);
                    }
                    break;
                }
            } else {
                std::thread::sleep(Duration::from_millis(100));
            }
        }
    });
    Ok(())
}

fn aceptar_retorno(conexion: &mut TcpStream, estado: &str) -> Option<String> {
    conexion
        .set_read_timeout(Some(Duration::from_secs(2)))
        .ok()?;
    conexion
        .set_write_timeout(Some(Duration::from_secs(2)))
        .ok()?;
    let mut linea = String::new();
    BufReader::new((&mut *conexion).take(8192))
        .read_line(&mut linea)
        .ok()?;
    let retorno = leer_retorno(&linea, estado);
    let (estado_http, mensaje) = if retorno.is_some() {
        ("200 OK", "Ya puedes volver a KhypuPyme.")
    } else {
        (
            "400 Bad Request",
            "Esta solicitud no corresponde al ingreso abierto.",
        )
    };
    let _ = write!(conexion, "HTTP/1.1 {estado_http}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n{mensaje}", mensaje.len());
    retorno
}

fn leer_retorno(linea: &str, estado: &str) -> Option<String> {
    let mut partes = linea.split_whitespace();
    if partes.next()? != "GET" {
        return None;
    }
    let ruta = partes.next()?;
    if !ruta.starts_with("/callback?") {
        return None;
    }
    let url = Url::parse(&format!("{URL_RETORNO}{ruta}")).ok()?;
    let mut estados = url.query_pairs().filter(|(key, _)| key == "state");
    let valido =
        estados.next().is_some_and(|(_, value)| value == estado) && estados.next().is_none();
    valido.then(|| url.into())
}

#[tauri::command]
pub fn native_callback(callback: State<RetornoIngreso>) -> Result<Option<String>, String> {
    Ok(callback
        .0
        .lock()
        .map_err(|_| "No se pudo recuperar el regreso.")?
        .take())
}

#[cfg(test)]
mod tests {
    use super::leer_retorno;

    #[test]
    fn solo_acepta_el_ingreso_abierto() {
        assert!(leer_retorno("GET /callback?code=example&state=own HTTP/1.1", "own").is_some());
        assert!(leer_retorno("GET /callback?code=example&state=other HTTP/1.1", "own").is_none());
        assert!(leer_retorno("GET /callback?state=own&state=other HTTP/1.1", "own").is_none());
        assert!(leer_retorno("GET /elsewhere?state=own HTTP/1.1", "own").is_none());
    }
}
