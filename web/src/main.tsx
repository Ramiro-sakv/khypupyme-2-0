// Punto de entrada del frontend. Vite carga este archivo desde index.html y React monta App en el elemento root de esa página.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Aplicacion } from "./Aplicacion";
import "./infraestructura/instalacion/instalarWeb";

// Carga primero los estilos de base y después los de cada área para respetar la prioridad de la cascada.
import "./estilos.css";
import "./interfaz/interfaz.css";
import "./cuentas/cuentas.css";
import "./espacio-negocio.css";
import "./negocios/negocios.css";
import "./operaciones/comercio.css";
import "./operaciones/operaciones.css";
import "./planes/plan.css";

// Este contenedor conecta el HTML inicial con React. A partir de aquí, los componentes deciden qué se dibuja dentro de la página.
const root = document.getElementById("root");
if (!root) throw new Error("No se encontró el contenedor de KhypuPyme.");

createRoot(root).render(
  <StrictMode>
    <Aplicacion />
  </StrictMode>,
);
