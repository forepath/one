import { type VatReturnDefinition } from '@forepath/decabill/backend/util-contributor-host';

import { DEVENGADO, DEDUCIBLE, RESULT } from './chart-of-accounts.constants';

export const M303: VatReturnDefinition = {
  key: 'ES-303',
  name: 'Modelo 303 – IVA autoliquidación',
  kind: 'periodic',
  periods: ['quarter', 'month'],
  boxes: [
    { box: '01', label: 'Régimen general 4 % – base imponible', kind: 'base' },
    { box: '03', label: 'Régimen general 4 % – cuota', kind: 'tax' },
    { box: '04', label: 'Régimen general 10 % – base imponible', kind: 'base' },
    { box: '06', label: 'Régimen general 10 % – cuota', kind: 'tax' },
    { box: '07', label: 'Régimen general 21 % – base imponible', kind: 'base' },
    { box: '09', label: 'Régimen general 21 % – cuota', kind: 'tax' },
    { box: '10', label: 'Adquisiciones intracomunitarias de bienes y servicios – base', kind: 'base' },
    { box: '11', label: 'Adquisiciones intracomunitarias de bienes y servicios – cuota', kind: 'tax' },
    { box: '12', label: 'Otras operaciones con inversión del sujeto pasivo – base', kind: 'base' },
    { box: '13', label: 'Otras operaciones con inversión del sujeto pasivo – cuota', kind: 'tax' },
    { box: '14', label: 'Modificación de bases', kind: 'manual' },
    { box: '15', label: 'Modificación de cuotas', kind: 'manual' },
    { box: '27', label: 'Total cuota devengada', kind: 'computed', formula: DEVENGADO },
    { box: '28', label: 'Por cuotas soportadas en operaciones interiores corrientes – base', kind: 'base' },
    { box: '29', label: 'Por cuotas soportadas en operaciones interiores corrientes – cuota', kind: 'tax' },
    {
      box: '31',
      label: 'Por cuotas soportadas en operaciones interiores con bienes de inversión – cuota',
      kind: 'manual',
    },
    {
      box: '36',
      label: 'En adquisiciones intracomunitarias de bienes y servicios corrientes – base',
      kind: 'computed',
      formula: '10',
    },
    { box: '37', label: 'En adquisiciones intracomunitarias de bienes y servicios corrientes – cuota', kind: 'tax' },
    { box: '41', label: 'Rectificación de deducciones – cuota', kind: 'manual' },
    { box: '45', label: 'Total a deducir', kind: 'computed', formula: DEDUCIBLE },
    { box: '46', label: 'Resultado régimen general', kind: 'computed', formula: RESULT },
    { box: '59', label: 'Entregas intracomunitarias de bienes y prestaciones de servicios', kind: 'base' },
    { box: '60', label: 'Exportaciones y operaciones asimiladas', kind: 'base' },
    { box: '120', label: 'Operaciones no sujetas por reglas de localización (excepto casilla 123)', kind: 'base' },
    {
      box: '123',
      label: 'Operaciones no sujetas por reglas de localización acogidas a ventanilla única',
      kind: 'base',
    },
    { box: '78', label: 'Cuotas a compensar de periodos anteriores aplicadas en este periodo', kind: 'manual' },
    { box: '70', label: 'A deducir (autoliquidación complementaria)', kind: 'manual' },
    { box: '71', label: 'Resultado de la liquidación', kind: 'computed', formula: `${RESULT} - 78 - 70` },
  ],
  resultBox: '71',
  filingChannel: 'AEAT – Sede electrónica (certificado electrónico / Cl@ve)',
  filingUrl: 'https://sede.agenciatributaria.gob.es',
  dueRule:
    '1st–20th of the month after the quarter (Q4: 1–30 January); monthly filers (REDEME / large companies) 1st–30th ' +
    'of the following month (January: end of February; December: 30 January)',
};

export const M390: VatReturnDefinition = {
  ...M303,
  key: 'ES-390',
  name: 'Modelo 390 – resumen anual de IVA (casillas en formato 303)',
  kind: 'annual',
  periods: ['year'],
  dueRule: '1–30 January of the following year (not required for SII filers)',
};

export const M349: VatReturnDefinition = {
  key: 'ES-349',
  name: 'Modelo 349 – declaración recapitulativa de operaciones intracomunitarias',
  kind: 'ec_sales_list',
  periods: ['month', 'quarter'],
  boxes: [],
  filingChannel: 'AEAT – Sede electrónica',
  filingUrl: 'https://sede.agenciatributaria.gob.es',
  // Quarterly only when intra-EU supplies stayed ≤ 50 000 € in the quarter and the previous four quarters.
  dueRule: '1st–20th of the month after the period (Q4 / December: 1–30 January)',
};

export const M369: VatReturnDefinition = {
  key: 'EU-OSS',
  name: 'Modelo 369 – ventanilla única (régimen de la Unión)',
  kind: 'oss',
  periods: ['quarter'],
  boxes: [],
  filingChannel: 'AEAT – Sede electrónica',
  filingUrl: 'https://sede.agenciatributaria.gob.es',
  dueRule: 'End of the month after the quarter; payment must arrive by the same date',
};
