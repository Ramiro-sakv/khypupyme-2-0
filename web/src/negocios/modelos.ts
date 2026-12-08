// Da nombres cortos a los tipos de negocios definidos en OpenAPI. Permite usar los mismos campos que anuncia la API en varias pantallas.

import type { components } from "../api/schema";

export type FichaNegocio = components["schemas"]["BusinessCard"];
export type PerfilNegocio = components["schemas"]["BusinessProfile"];
export type OperatingPolicy = components["schemas"]["OperatingPolicy"];
export type ListaNegocios = components["schemas"]["BusinessPage"];
export type SeleccionNegocio = components["schemas"]["SelectedBusiness"];
export type IndustryOption = components["schemas"]["IndustryOption"];

export const apiNegocios = "/api/v1/businesses";
