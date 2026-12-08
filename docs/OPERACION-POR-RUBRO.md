# Operación diaria de los 17 rubros

Estas referencias describen flujos de comercios, fabricantes y productos. Las decisiones para KhypuPyme se basan en las pantallas y transacciones disponibles en 2.0. Las referencias de otros países se usan para entender la operación. Los ejemplos son ficticios y los importes están en bolivianos.

## Mercadería, lotes y retornables

| Rubro | Cómo se trabaja | Qué ayuda a controlarlo en KhypuPyme | Caso para validar con el comerciante |
|---|---|---|---|
| Abarrotes y minimercado | Se recibe por caja o presentación y parte del stock se vende suelto o por peso. La fecha del lote determina qué sale primero. | Inicio abre el lector, Compras y el filtro de lotes. Los avisos separan fichas por reponer, lotes por vencer y lotes vencidos. El cobro valida lotes vendibles y usa primero el de vencimiento más próximo. [Loyverse · Presentaciones](https://support.loyverse.com/en/articles/3961065-how-to-purchase-items-by-boxes-and-sell-them-by-the-piece) · [Odoo · FEFO](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/shipping_receiving/removal_strategies/fefo.html) | Dos cajas de 24 a Bs 120. Vender cinco a Bs 7 deja 43. Preguntar cómo registran cajas mixtas y si cuentan por presentación o por unidad. |
| Bebidas y distribuidora | El despacho incluye cajas, unidades y en productos retornables un intercambio físico de envases. También puede haber una devolución sin venta. | Envases muestra pendientes por cliente y tipo. Elegir una fila carga el cliente para registrar lo que devuelve. Inicio también abre los despachos de hoy. [Coca-Cola Bolivia · Retornabilidad](https://www.micoca-cola.bo/retornabilidad) | Seis botellas a Bs 7,50 suman Bs 45. Si regresan dos envases quedan cuatro por recuperar. Confirmar si el negocio controla botellas y cajas retornables por separado. |
| Cosméticos y cuidado personal | Se identifica cada presentación y tono. La fecha de la etiqueta y el plazo tras apertura corresponden a momentos distintos. | Inicio abre búsqueda por marca, presentación o tono, compra por lote y lotes apartados. La ficha conserva la duración tras apertura y la compra registra la fecha declarada del lote. [FDA · Vida útil de cosméticos](https://www.fda.gov/cosmetics/cosmetics-labeling/shelf-life-and-expiration-dating-cosmetics) | Un labial de Bs 42 con plazo tras apertura de 12 meses conserva ese dato en la ficha. Revisar cómo separan el producto de muestra y dónde anotan su apertura. |
| Productos para mascotas | Al fraccionar una bolsa importa saber de qué lote salió cada venta. El código se toma de la etiqueta original. | Acceso a compra por peso, disponibilidad por lote y venta desde el origen elegido. Reposición y vencimientos mantienen sus unidades. [FDA · Lote de alimento para mascotas](https://www.fda.gov/animal-veterinary/animal-health-literacy/save-your-pet-food-lot-number) | Un lote de 15 kg vendido en 1,5 kg a Bs 18,50/kg deja 13,5 kg con el mismo origen. Observar si abren varias bolsas del mismo producto a la vez. |

## Mostrador y productos identificados

| Rubro | Cómo se trabaja | Qué ayuda a controlarlo en KhypuPyme | Caso para validar con el comerciante |
|---|---|---|---|
| Calzado | Se vende un par por modelo, talla y color. Un cambio exige comprobar la variante disponible y su importe. | Inicio enlaza a variantes sin stock y al historial filtrado a ventas para empezar el cambio desde el comprobante. [New Balance · Tallas y ajuste](https://www.newbalance.com/faqs/product-sizing/) · [Shopify POS · Cambios](https://help.shopify.com/en/manual/sell-in-person/shopify-pos/order-management/exchange) | Cambiar un par de Bs 150 por uno de Bs 160 requiere Bs 10 de diferencia y stock en la talla nueva. Confirmar cómo anotan talla y ancho cuando cambian de fabricante. |
| Electrónica y accesorios | Se cuentan accesorios por cantidad y los equipos identificados por unidad. La misma serie se consulta al vender, devolver o atender una garantía. | Inicio ofrece recepción, historial por serie y listado de inspección. Los accesorios y equipos pueden cobrarse juntos. [Odoo · Trazabilidad por serie](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/product_management/product_tracking/serial_numbers.html) | Cobrar una tableta de Bs 890 con un cable de Bs 25. Confirmar qué series buscan, como la de equipo, caja o fabricante. |
| Ferretería y herramientas | En mostrador se busca por referencia, medida o estante. Algunos productos llegan por rollo y se venden cortados por metro. | Inicio abre búsqueda de estante, compra por rollo y reposición. La ficha mantiene el largo declarado por rollo y el saldo en su unidad. [Ferretería Galba · Cable por metro](https://galba.com.bo/producto/cable-flexible-4-mm-por-metro/) | De dos rollos de 50 m salen 12,5 m a Bs 7,25/m. Quedan 87,5 m. Preguntar cómo identifican sobrantes en rollos abiertos. |
| Repuestos y accesorios de vehículos | El código original y sus equivalencias ayudan a encontrar una pieza. La compatibilidad depende del vehículo y los años declarados. | Inicio abre Almacén con filtros técnicos, venta y faltantes. La aplicación presenta la compatibilidad que guardó el negocio. [eBay Motors · Compatibilidad de piezas](https://pages.ebay.com/motors/compatibility/SellerTools/eBaySellerTools.html) | Localizar por referencia equivalente un filtro de Bs 65 para Hilux 2015 y comprobar que el año 2016 queda fuera si la ficha acaba en 2015. Validar cómo confirman versiones de motor. |
| Librería y papelería | Una compra puede mezclar artículos y servicios de impresión. Antes de cobrar se acuerdan tamaño, color, copias y caras. | Inicio lleva a Venta, tarifas del catálogo y ejemplo en Ayuda. La impresión calcula caras cobradas y hojas usadas. [FedEx Office · Opciones de impresión](https://www.office.fedex.com/default/document-printing) | Tres copias de cinco caras a Bs 0,50 cuestan Bs 7,50. A doble cara ocupan nueve hojas. Revisar cómo cobran anillado y acabados cuando los ofrecen. |

## Materiales y entregas

| Rubro | Cómo se trabaja | Qué ayuda a controlarlo en KhypuPyme | Caso para validar con el comerciante |
|---|---|---|---|
| Muebles y decoración | Se confirma disponibilidad y dimensiones, se cotiza y después se coordina retiro o entrega. | Despachos separa pendientes, de hoy, atrasados, preparados, completados y cancelados. Se busca por venta, cliente o dirección. La entrega conserva el stock descontado en la venta. [IKEA · Entrega a domicilio](https://www.ikea.com/us/en/customer-service/knowledge/articles/e0c19dc1-9cg1-45f7-82e4-3941b64dbb09.html) | Vender un escritorio de Bs 450, prepararlo para retiro y cerrarlo al recoger. Preguntar cuándo consideran preparado un mueble que requiere armado. |
| Cerámicas y revestimientos | Se calcula cobertura con merma y se comprueba tono y calibre para que las cajas correspondan a la instalación. | Inicio enlaza cotización, consulta por combinación y despachos preparados. El cálculo muestra cajas necesarias, cobertura y excedente. [Marazzi · Tono y calibre](https://www.marazziusa.com/style-and-design/resources/faqs) · [Marazzi · Calculadora](https://www.marazzigroup.com/installation/laying-solutions/) | 12 m² con 10 % de merma necesitan 10 cajas de 1,44 m². A Bs 129 por caja son Bs 1.290. Preguntar cómo etiquetan devoluciones de cajas y piezas sueltas. |
| Cementos y aglomerantes | Se vende por presentación declarada. Abrir bolsas para granel implica transferir masa y costo desde el lote. | Inicio abre existencias, venta y reposición. En una ficha habilitada, abrir bolsas mantiene el lote de origen y su valor. [SOBOCE · Cemento El Puente](https://soboce.com/wp-content/uploads/2025/03/ficha-tecnica-cemento-el-puente-ip-40.pdf) | Abrir dos bolsas de 50 kg a Bs 62 transfiere 100 kg y Bs 124 de valor. Confirmar si el comercio vende granel y cuándo registra bolsas dañadas. |

## Servicios y oficios

| Rubro | Cómo se trabaja | Qué ayuda a controlarlo en KhypuPyme | Caso para validar con el comerciante |
|---|---|---|---|
| Peluquería y belleza | La agenda reserva un intervalo según servicio y duración. Cancelar libera el tiempo. La atención sin cita se cobra desde venta rápida. | Inicio presenta la agenda antes del resumen financiero. El listado busca por cliente o cita. Cancelar exige motivo y confirmación del titular y conserva el registro. [Square · Agenda para belleza](https://squareup.com/help/us/en/article/5354-square-appointments-guide) | Un corte de Bs 45 dura 40 minutos. Cancelarlo libera ese intervalo. Validar cuánto tiempo extra reservan para limpieza o espera. |
| Limpieza y mantenimiento | La visita depende de dirección, fecha, tareas y materiales. Los consumibles internos se distinguen de los que se cobran. | Inicio abre programación, atrasados y listos para cobrar. Se busca por orden, cliente o dirección y se muestra el presupuesto en el listado. [Odoo · Hojas de trabajo en campo](https://www.odoo.com/documentation/18.0/applications/services/field_service/worksheets.html) | Trabajo de Bs 180 con dos paños previstos y un limpiador. Confirmar cómo el equipo anota materiales usados y cuándo los cobra. |
| Servicios profesionales | Se acuerdan entregables y fecha, se aprueba el presupuesto y se cobra el trabajo realizado. | Inicio muestra compromisos de la próxima semana y cobro de terminados. Cada trabajo sigue vinculado a una sola venta. [Odoo · Hitos del proyecto](https://www.odoo.com/documentation/19.0/applications/services/project/project_management/project_milestones.html) | Informe y presentación por Bs 340. Revisar cuándo el cliente considera cada entregable aceptado. |
| Taller y reparación | Se recibe el equipo, se diagnostica, se aprueba el presupuesto y se reparte tiempo entre reparación y espera de repuestos. | Una orden en reparación puede quedar en espera con el repuesto faltante. Para marcarla lista debe reanudarse. Inicio abre esa cola de forma directa. [Odoo · Órdenes de reparación](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/repairs/repair_orders.html) | Reparación de Bs 120 esperando una batería. Registrar qué falta, reanudar y cobrar repuesto y mano de obra. Confirmar quién avisa al cliente y cómo ubican el equipo recibido. |
| Artesanía y productos terminados | Las piezas listas se venden de inmediato. Los encargos requieren especificaciones, presupuesto y fecha prometida. | Inicio separa cobrar piezas listas de tomar un encargo y consultar compromisos próximos. [Etsy · Personalización](https://help.etsy.com/hc/en-us/articles/360000344528-How-to-Offer-Personalized-Listings) | Canasta lista a Bs 65 y encargo personalizado a Bs 85. Confirmar qué especificaciones conviene fijar antes de empezar a producir. |

## Dónde vive la regla de cada rubro

En el backend abre `server/KhypuPyme.Api/Rubros` y en la web abre `web/src/rubros`. En esta tabla las carpetas sin el prefijo `Rubros` están directamente dentro del proyecto C# o de `web/src`. Todos los perfiles conservan su identificador.

| Rubro | Id | Backend | Web |
| --- | --- | --- | --- |
| Maderas y barraca | `timber` | `Rubros/Maderas` | `rubros/maderas` |
| Tienda de barrio / 24 horas | `convenience` | `Rubros/Lotes` | `rubros/lotes` |
| Ropa y accesorios | `clothing` | `Rubros/Variantes`, `Devoluciones` | `rubros/variantes`, `devoluciones` |
| Electrodomésticos | `appliances` | `Rubros/Equipos` | `rubros/equipos` |
| Abarrotes y minimercado | `grocery` | `Rubros/Lotes` | `rubros/lotes` |
| Bebidas y distribuidora | `beverages` | `Rubros/Lotes`, `Rubros/Envases` | `rubros/lotes`, `rubros/envases` |
| Cosméticos y cuidado personal | `cosmetics` | `Rubros/Lotes`, `Rubros/Perfiles` | `rubros/lotes`, `rubros/perfiles` |
| Productos para mascotas | `pets` | `Rubros/Lotes` | `rubros/lotes` |
| Calzado | `footwear` | `Rubros/Variantes`, `Devoluciones` | `rubros/variantes`, `devoluciones` |
| Electrónica y accesorios | `electronics` | `Rubros/Equipos`, `Ventas` | `rubros/equipos`, `operaciones` |
| Ferretería y herramientas | `hardware` | `Rubros/Especialidades`, `Rubros/Lotes` | `rubros/especialidades`, `rubros/lotes` |
| Repuestos y accesorios de vehículos | `spareParts` | `Rubros/Especialidades`, `Catalogo` | `rubros/especialidades`, `inventario` |
| Librería y papelería | `stationery` | `Rubros/Especialidades` | `rubros/impresion` |
| Muebles y decoración | `furniture` | `Rubros/Materiales`, `Entregas` | `rubros/materiales`, `entregas` |
| Cerámicas y revestimientos | `ceramics` | `Rubros/Materiales`, `Rubros/Lotes` | `rubros/materiales`, `rubros/lotes` |
| Cementos y aglomerantes | `cement` | `Rubros/Materiales`, `Rubros/Lotes` | `rubros/materiales`, `rubros/lotes` |
| Peluquería y belleza | `beauty` | `Servicios` | `servicios` |
| Limpieza y mantenimiento | `cleaning` | `Servicios` | `servicios` |
| Servicios profesionales | `professional` | `Servicios` | `servicios` |
| Taller y reparación | `repair` | `Servicios` | `servicios` |
| Artesanía y productos terminados | `crafts` | `Servicios`, `Ventas` | `servicios`, `operaciones` |

- El catálogo central de perfiles vive en `Rubros/Perfiles/CatalogoRubros.cs`. La web agrupa las acciones y alertas de Inicio en `rubros/perfiles/recorridos.ts` y `rubros/perfiles/OperacionesRubro.tsx`.
- Los trabajos y citas comparten `Servicios/OperacionesTrabajo.cs` y `servicios/PantallasTrabajo.tsx`. Las transiciones protegidas dejan evidencia en la auditoría.
- Compras, ventas, devoluciones y cobros comparten la [transacción comercial](../server/KhypuPyme.Api/Operaciones/TransaccionComercial.cs). Conserva el contexto del negocio y la solicitud cuando añadas una regla compartida.
