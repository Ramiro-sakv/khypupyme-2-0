// Ejecuta los recorridos existentes contra una instancia temporal de PostgreSQL.
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { once } from "node:events";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const scenarios = JSON.parse(readFileSync(new URL("./scenarios.json", import.meta.url), "utf8"));
const project = "server/KhypuPyme.Api";
const configuration = process.env.KHYPU_TEST_CONFIGURATION ?? "Release";
if (!["Debug", "Release"].includes(configuration)) throw new Error("Usa Debug o Release para las pruebas.");
const pgPort = process.env.KHYPU_TEST_PG_PORT ?? "55432";
const psql = process.env.KHYPU_TEST_PSQL ?? "psql";
const db = "khypupyme2_test";
const apiOrigin = "http://127.0.0.1:5183";
const roles = { owner: db + "_owner", app: db + "_app" };
const passwords = { owner: randomBytes(24).toString("hex"), app: randomBytes(24).toString("hex") };

if (!/^[0-9]+$/.test(pgPort) || Number(pgPort) < 1024 || Number(pgPort) > 65535 || Number(pgPort) === 5432) {
  throw new Error("Usa una instancia temporal de PostgreSQL en un puerto distinto al de desarrollo.");
}

function run(command, args, options = {}) {
  return execFileSync(command, args, { cwd: root, stdio: ["pipe", "inherit", "inherit"], ...options });
}

const pg = ["-X", "-w", "-h", "127.0.0.1", "-p", pgPort, "-v", "ON_ERROR_STOP=1"];
const clean = run(psql, [...pg, "-U", "postgres", "-d", "postgres", "-Atc",
  "SELECT NOT EXISTS (SELECT FROM pg_database WHERE datname = 'khypupyme2_test') AND NOT EXISTS (SELECT FROM pg_roles WHERE rolname IN ('khypupyme2_test_owner', 'khypupyme2_test_app'));"],
{ encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
if (clean !== "t") throw new Error("La instancia de integración debe empezar con una base y roles de prueba nuevos.");

// El puerto de la API debe estar libre para que los recorridos hablen con este proceso.
const testPort = createServer().listen(5183, "127.0.0.1");
await once(testPort, "listening");
await new Promise((resolve, reject) => testPort.close((error) => error ? reject(error) : resolve()));

const databaseEnv = { ...process.env, KHYPU_BOOTSTRAP_OWNER_PASSWORD: passwords.owner, KHYPU_BOOTSTRAP_APP_PASSWORD: passwords.app };
run(psql, [...pg, "-U", "postgres", "-d", "postgres", "-v", "database_name=" + db, "-v", "owner_name=" + roles.owner,
  "-v", "app_name=" + roles.app, "-f", "scripts/db/bootstrap-postgres.sql"], { env: databaseEnv });

const mailbox = mkdtempSync(join(tmpdir(), "khypupyme-integration-"));
const env = { ...process.env, ASPNETCORE_ENVIRONMENT: "Development", DOTNET_ENVIRONMENT: "Development",
  Email__MailboxPath: mailbox, Google__ClientId: "", Google__ClientSecret: "", KHYPU_TEST_PSQL: psql, KHYPU_TEST_PG_PORT: pgPort,
  Logging__LogLevel__Default: "Warning" };
delete env.PGPASSWORD;
delete env.KHYPU_TEST_PLAYWRIGHT;
const connection = (role) => "Host=127.0.0.1;Port=" + pgPort + ";Database=" + db +
  ";Username=" + roles[role] + ";Password=" + passwords[role];
const apiRoot = join(root, project);
const apiAssembly = join(apiRoot, "bin", configuration, "net10.0", "KhypuPyme.Api.dll");
async function testBlock(block) {
  const api = spawn("dotnet", [apiAssembly, "--urls", apiOrigin], { cwd: apiRoot, env, stdio: ["ignore", "inherit", "inherit"] });
  const closed = new Promise((resolve) => api.once("close", resolve));
  try {
    await once(api, "spawn");

    let available = false;
    for (let attempt = 0; attempt < 60 && api.exitCode === null; attempt++) {
      // La respuesta puede agotar el tiempo al leer su cuerpo mientras arranca la API.
      const ready = await fetch(apiOrigin + "/api/v1/health/database", { signal: AbortSignal.timeout(2500) })
        .then(async (response) => response.ok && (await response.json()).status === "available")
        .catch(() => false);
      if (ready) {
        available = true;
        break;
      }
      await delay(250);
    }
    if (!available) throw new Error("La API de integración no quedó disponible.");

    run(process.execPath, ["scripts/tests/" + scenarios[block]], { env, input: JSON.stringify(passwords) });
  } finally {
    if (api.exitCode === null && api.signalCode === null) api.kill();
    await closed;
  }
}

try {
  run("dotnet", ["ef", "database", "update", "--project", project, "--configuration", configuration, "--no-build"],
    { env: { ...env, ConnectionStrings__KhypuPyme: connection("owner") } });
  run(psql, [...pg, "-U", roles.owner, "-d", db, "-v", "app_name=" + roles.app, "-f", "scripts/db/grant-application.sql"],
    { env: { ...env, PGPASSWORD: passwords.owner } });

  env.ConnectionStrings__KhypuPyme = connection("app");
  run("dotnet", [apiAssembly, "--register-native-clients"], { cwd: apiRoot, env });

  // Cada grupo inicia una sesión de servidor propia, con sus límites de intentos por separado.
  for (const block of ["2", "4", "5", "6", "7a", "team"]) await testBlock(block);
} finally {
  const mailboxPath = relative(tmpdir(), mailbox);
  if (mailboxPath.startsWith("khypupyme-integration-") && !isAbsolute(mailboxPath)) {
    rmSync(mailbox, { recursive: true, force: true });
  }
}
