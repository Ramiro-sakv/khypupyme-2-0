package bo.khypupyme.piloto;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "PilotBridge")
public class PuentePiloto extends Plugin {
    private static final String CLAVE = "khypupyme2-pilot-session";
    private static final String ERROR_SESION = "No se pudo acceder a la sesión protegida.";
    private static final String ERROR_ARCHIVO = "No se pudo guardar el archivo.";

    @PluginMethod
    public void start(PluginCall llamada) {
        try {
            Uri url = Uri.parse(llamada.getString("url", ""));
            if (!url.toString().startsWith(BuildConfig.PILOT_ORIGIN + "/connect/authorize?")
                    || !"https".equals(url.getScheme())) {
                llamada.reject("El destino de ingreso no corresponde al piloto.");
                return;
            }
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, url));
            llamada.resolve();
        } catch (RuntimeException error) { llamada.reject("No se pudo abrir el navegador."); }
    }

    @PluginMethod
    public void callback(PluginCall llamada) {
        getActivity().runOnUiThread(() -> {
            Intent intencion = getActivity().getIntent();
            Uri uri = intencion == null ? null : intencion.getData();
            JSObject respuesta = new JSObject();
            if (uri != null && uri.toString().startsWith("bo.khypupyme.piloto:/oauth/callback?")) {
                respuesta.put("value", uri.toString());
                intencion.setData(null);
            }
            llamada.resolve(respuesta);
        });
    }

    @PluginMethod
    public void load(PluginCall llamada) {
        try {
            String cifrado = preferencias().getString(nombreSecreto(llamada), null);
            JSObject respuesta = new JSObject();
            if (cifrado != null) {
                byte[] empaquetado = Base64.decode(cifrado, Base64.NO_WRAP);
                ByteBuffer lector = ByteBuffer.wrap(empaquetado);
                byte[] iv = new byte[12];
                lector.get(iv);
                byte[] datos = new byte[lector.remaining()];
                lector.get(datos);
                Cipher cifrador = Cipher.getInstance("AES/GCM/NoPadding");
                cifrador.init(Cipher.DECRYPT_MODE, clave(), new GCMParameterSpec(128, iv));
                respuesta.put("value", new String(cifrador.doFinal(datos), StandardCharsets.UTF_8));
            }
            llamada.resolve(respuesta);
        } catch (Exception error) { llamada.reject(ERROR_SESION); }
    }

    @PluginMethod
    public void save(PluginCall llamada) {
        try {
            String nombre = nombreSecreto(llamada);
            byte[] datos = llamada.getString("value", "").getBytes(StandardCharsets.UTF_8);
            if (datos.length == 0 || datos.length > 65536) throw new IllegalArgumentException();
            Cipher cifrador = Cipher.getInstance("AES/GCM/NoPadding");
            cifrador.init(Cipher.ENCRYPT_MODE, clave());
            byte[] cifrado = cifrador.doFinal(datos);
            byte[] iv = cifrador.getIV();
            if (iv.length != 12) throw new IllegalStateException();
            String codificado = Base64.encodeToString(ByteBuffer.allocate(iv.length + cifrado.length)
                .put(iv).put(cifrado).array(), Base64.NO_WRAP);
            if (!preferencias().edit().putString(nombre, codificado).commit()) throw new IllegalStateException();
            llamada.resolve();
        } catch (Exception error) { llamada.reject(ERROR_SESION); }
    }

    @PluginMethod
    public void clear(PluginCall llamada) {
        try {
            if (!preferencias().edit().remove(nombreSecreto(llamada)).commit()) throw new IllegalStateException();
            llamada.resolve();
        } catch (Exception error) { llamada.reject(ERROR_SESION); }
    }

    @PluginMethod
    public void printReceipt(PluginCall llamada) {
        ImpresionComprobante.abrir(getActivity(), llamada);
    }

    @PluginMethod
    public void saveFile(PluginCall llamada) {
        String nombre = llamada.getString("name", "");
        if (!nombre.matches("[a-zA-Z0-9_-]+[.](pdf|json|xml)")) { llamada.reject(ERROR_ARCHIVO); return; }
        Intent intencion = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intencion.addCategory(Intent.CATEGORY_OPENABLE);
        intencion.setType(nombre.endsWith(".pdf") ? "application/pdf" :
            nombre.endsWith(".xml") ? "application/xml" : "application/json");
        intencion.putExtra(Intent.EXTRA_TITLE, nombre);
        startActivityForResult(llamada, intencion, "resultadoGuardado");
    }

    @ActivityCallback
    private void resultadoGuardado(PluginCall llamada, ActivityResult resultado) {
        if (llamada == null) return;
        Intent seleccion = resultado.getData();
        if (resultado.getResultCode() != android.app.Activity.RESULT_OK || seleccion == null || seleccion.getData() == null) {
            llamada.resolve();
            return;
        }
        try (OutputStream archivo = getContext().getContentResolver().openOutputStream(seleccion.getData(), "wt")) {
            if (archivo == null) { llamada.reject(ERROR_ARCHIVO); return; }
            archivo.write(Base64.decode(llamada.getString("content", ""), Base64.NO_WRAP));
        } catch (Exception error) { llamada.reject(ERROR_ARCHIVO); return; }
        llamada.resolve();
    }

    private SharedPreferences preferencias() {
        return getContext().getSharedPreferences(CLAVE, Context.MODE_PRIVATE);
    }

    private static String nombreSecreto(PluginCall llamada) {
        String nombre = llamada.getString("name", "");
        if (!"handshake".equals(nombre) && !"token".equals(nombre)) throw new IllegalArgumentException();
        return nombre;
    }

    private static synchronized SecretKey clave() throws Exception {
        KeyStore almacen = KeyStore.getInstance("AndroidKeyStore");
        almacen.load(null);
        if (almacen.getKey(CLAVE, null) instanceof SecretKey existente) return existente;
        KeyGenerator generador = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generador.init(new KeyGenParameterSpec.Builder(CLAVE, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generador.generateKey();
    }
}
