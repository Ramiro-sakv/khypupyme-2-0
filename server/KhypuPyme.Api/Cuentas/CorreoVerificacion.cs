using System.Net;

namespace KhypuPyme.Api.Accounts;

internal static class CorreoVerificacion
{
    public static (string Subject, string Text, string Html) Create(string purpose, string code)
    {
        var recovery = purpose == CodigosCorreo.Recovery;
        var subject = recovery
            ? "Restablece tu contraseña de KhypuPyme"
            : "Confirma tu correo en KhypuPyme";
        var titulo = recovery ? "Restablece tu contraseña" : "Confirma tu correo";
        var instruction = recovery
            ? "Ingresa este código en KhypuPyme para elegir una nueva contraseña."
            : "Ingresa este código en KhypuPyme para terminar de crear tu cuenta.";
        var validity = $"El código vence en {CodigosCorreo.ValidityMinutes} minutos y se puede usar una sola vez.";
        const string safety = "Si no solicitaste este código, puedes ignorar el correo. No compartas el código con nadie.";

        var texto = $"""
            KhypuPyme

            {titulo}
            {instruction}

            {code}

            {validity}
            {safety}
            """;

        // Los estilos en línea mantienen el formato en clientes de correo con soporte de CSS limitado.
        var html = $$"""
            <!doctype html>
            <html lang="es">
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <title>{{subject}}</title>
            </head>
            <body style="margin:0;background-color:#f3f5f0;color:#182b24;font-family:Arial,sans-serif;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f3f5f0;">
                <tr>
                  <td align="center" style="padding:32px 16px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#ffffff;border:1px solid #dbe5dc;border-radius:12px;">
                      <tr>
                        <td bgcolor="#11443a" style="padding:18px 22px;border-radius:11px 11px 0 0;color:#ffffff;font-size:20px;font-weight:bold;">
                          KhypuPyme
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:24px 22px;">
                          <h1 style="margin:0 0 12px;color:#11443a;font-size:25px;line-height:1.25;">{{titulo}}</h1>
                          <p style="margin:0 0 20px;font-size:16px;line-height:1.5;">{{instruction}}</p>
                          <p style="margin:0 0 12px;padding:16px 8px;background-color:#eaf3ee;border:1px solid #c5ded1;border-radius:8px;text-align:center;">
                            <span style="display:block;color:#28594b;font-size:14px;">Código de verificación</span>
                            <strong style="display:block;margin-top:6px;color:#11443a;font-family:Consolas,monospace;font-size:32px;line-height:1.25;letter-spacing:0.16em;">{{WebUtility.HtmlEncode(code)}}</strong>
                          </p>
                          <p style="margin:0;font-size:14px;line-height:1.5;color:#3d5148;">{{validity}}</p>
                          <p style="margin:20px 0 0;padding-top:14px;border-top:1px solid #dbe5dc;font-size:14px;line-height:1.5;color:#3d5148;">{{safety}}</p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </body>
            </html>
            """;

        return (subject, texto, html);
    }
}
