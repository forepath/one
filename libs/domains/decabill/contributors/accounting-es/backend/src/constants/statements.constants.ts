import { type StatementLayout } from '@forepath/decabill/backend/util-contributor-host';

export const BALANCE_SHEET: StatementLayout = {
  key: 'ES-PYMES-BALANCE',
  name: 'Balance de PYMES (PGC PYMES, RD 1515/2007, tercera parte)',
  kind: 'balance_sheet',
  assets: [
    {
      code: 'BS.ANC',
      label: 'A) Activo no corriente',
      children: [
        { code: 'BS.ANC.I', label: 'I. Inmovilizado intangible' },
        { code: 'BS.ANC.II', label: 'II. Inmovilizado material' },
        { code: 'BS.ANC.V', label: 'V. Inversiones financieras a largo plazo' },
      ],
    },
    {
      code: 'BS.AC',
      label: 'B) Activo corriente',
      children: [
        { code: 'BS.AC.I', label: 'I. Existencias' },
        {
          code: 'BS.AC.II',
          label: 'II. Deudores comerciales y otras cuentas a cobrar',
          children: [
            { code: 'BS.AC.II.1', label: '1. Clientes por ventas y prestaciones de servicios' },
            { code: 'BS.AC.II.3', label: '3. Otros deudores' },
          ],
        },
        { code: 'BS.AC.IV', label: 'IV. Inversiones financieras a corto plazo' },
        { code: 'BS.AC.V', label: 'V. Periodificaciones a corto plazo' },
        { code: 'BS.AC.VI', label: 'VI. Efectivo y otros activos líquidos equivalentes' },
      ],
    },
  ],
  equityAndLiabilities: [
    {
      code: 'BS.PN',
      label: 'A) Patrimonio neto – A-1) Fondos propios',
      children: [
        { code: 'BS.PN.I', label: 'I. Capital' },
        { code: 'BS.PN.III', label: 'III. Reservas' },
        { code: 'BS.PN.V', label: 'V. Resultados de ejercicios anteriores' },
        { code: 'BS.PN.VII', label: 'VII. Resultado del ejercicio' },
        { code: 'BS.PN.TIT', label: 'Titular de la explotación (empresarios individuales, cta. 550)' },
      ],
    },
    { code: 'BS.PNC', label: 'B) Pasivo no corriente' },
    {
      code: 'BS.PC',
      label: 'C) Pasivo corriente',
      children: [
        { code: 'BS.PC.II', label: 'II. Deudas a corto plazo' },
        {
          code: 'BS.PC.IV',
          label: 'IV. Acreedores comerciales y otras cuentas a pagar',
          children: [
            { code: 'BS.PC.IV.1', label: '1. Proveedores' },
            { code: 'BS.PC.IV.2', label: '2. Otros acreedores' },
          ],
        },
        { code: 'BS.PC.V', label: 'V. Periodificaciones a corto plazo' },
      ],
    },
  ],
  resultPosition: 'BS.PN.VII',
};

export const PROFIT_AND_LOSS: StatementLayout = {
  key: 'ES-PYMES-PYG',
  name: 'Cuenta de pérdidas y ganancias de PYMES (PGC PYMES, RD 1515/2007, tercera parte)',
  kind: 'profit_and_loss',
  lines: [
    { code: 'PL.1', label: '1. Importe neto de la cifra de negocios', sign: 1 },
    { code: 'PL.2', label: '2. Variación de existencias de productos terminados y en curso de fabricación', sign: 1 },
    { code: 'PL.4', label: '4. Aprovisionamientos', sign: -1 },
    { code: 'PL.5', label: '5. Otros ingresos de explotación', sign: 1 },
    { code: 'PL.6', label: '6. Gastos de personal', sign: -1 },
    { code: 'PL.7', label: '7. Otros gastos de explotación', sign: -1 },
    { code: 'PL.8', label: '8. Amortización del inmovilizado', sign: -1 },
    { code: 'PL.11', label: '11. Deterioro y resultado por enajenaciones del inmovilizado', sign: 1 },
    { code: 'PL.12', label: '12. Ingresos financieros', sign: 1 },
    { code: 'PL.13', label: '13. Gastos financieros', sign: -1 },
    { code: 'PL.15', label: '15. Diferencias de cambio', sign: 1 },
    { code: 'PL.17', label: '17. Impuestos sobre beneficios', sign: -1 },
  ],
};

export const CASH_BASIS: StatementLayout = {
  key: 'ES-EDS',
  name: 'Rendimiento de actividades económicas – estimación directa simplificada (criterio de caja, art. 7.2 RIRPF)',
  kind: 'cash_basis',
  lines: [
    {
      code: 'ED.I',
      label: 'Ingresos',
      sign: 1,
      children: [
        { code: 'ED.I.ventas', label: 'Importe neto de la cifra de negocios', sign: 1 },
        { code: 'ED.I.otros', label: 'Otros ingresos', sign: 1 },
      ],
    },
    {
      code: 'ED.G',
      label: 'Gastos fiscalmente deducibles',
      sign: -1,
      children: [
        { code: 'ED.G.consumos', label: 'Consumos de explotación', sign: -1 },
        { code: 'ED.G.servext', label: 'Otros servicios exteriores', sign: -1 },
        { code: 'ED.G.financ', label: 'Gastos financieros', sign: -1 },
        { code: 'ED.G.amort', label: 'Dotaciones para amortización del inmovilizado', sign: -1 },
        { code: 'ED.G.otros', label: 'Otros gastos fiscalmente deducibles', sign: -1 },
      ],
    },
  ],
};
