package bo.khypupyme.piloto;

import android.app.Activity;
import android.content.Context;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.PluginCall;

final class ImpresionComprobante {
    private ImpresionComprobante() { }

    static void abrir(Activity actividad, PluginCall llamada) {
        String titulo = llamada.getString("title", "");
        String html = llamada.getString("html", "");
        if (!titulo.matches("[a-zA-Z0-9_-]{1,60}") || html.isEmpty() || html.length() > 512_000) {
            llamada.reject("Contenido de impresión inválido.");
            return;
        }

        actividad.runOnUiThread(() -> {
            PrintManager gestor = (PrintManager) actividad.getSystemService(Context.PRINT_SERVICE);
            if (gestor == null || actividad.isFinishing()) {
                llamada.reject("La impresión del sistema no está disponible.");
                return;
            }

            // Una vista aislada evita imprimir los controles y conserva el comprobante hasta que termina el diálogo.
            WebView vista = new WebView(actividad);
            vista.getSettings().setBlockNetworkLoads(true);
            vista.getSettings().setAllowFileAccess(false);
            vista.getSettings().setAllowContentAccess(false);
            vista.getSettings().setJavaScriptEnabled(false);
            vista.setWebViewClient(new WebViewClient() {
                private boolean entregado;

                @Override
                public void onPageFinished(WebView pagina, String url) {
                    if (entregado) return;
                    entregado = true;
                    try {
                        PrintDocumentAdapter adaptador = pagina.createPrintDocumentAdapter(titulo);
                        gestor.print(titulo, new PrintDocumentAdapter() {
                            @Override public void onStart() { adaptador.onStart(); }

                            @Override public void onLayout(PrintAttributes anteriores, PrintAttributes nuevas,
                                    CancellationSignal cancelar, LayoutResultCallback resultado, Bundle extras) {
                                adaptador.onLayout(anteriores, nuevas, cancelar, resultado, extras);
                            }

                            @Override public void onWrite(PageRange[] paginas, ParcelFileDescriptor destino,
                                    CancellationSignal cancelar, WriteResultCallback resultado) {
                                adaptador.onWrite(paginas, destino, cancelar, resultado);
                            }

                            @Override public void onFinish() {
                                try { adaptador.onFinish(); }
                                finally { pagina.destroy(); }
                            }
                        }, new PrintAttributes.Builder().build());
                        llamada.resolve();
                    } catch (RuntimeException error) {
                        pagina.destroy();
                        llamada.reject("No se pudo abrir el diálogo de impresión.");
                    }
                }

                @Override
                public void onReceivedError(WebView pagina, WebResourceRequest solicitud, WebResourceError error) {
                    if (entregado || !solicitud.isForMainFrame()) return;
                    entregado = true;
                    pagina.destroy();
                    llamada.reject("No se pudo preparar el comprobante para imprimir.");
                }
            });
            vista.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
        });
    }
}
