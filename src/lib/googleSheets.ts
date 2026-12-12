export interface DailySheetSyncPayload {
  date: string;
  totalOrders: number;
  delivered: number;
  cancelled: number;
  returned: number;
  pending: number;
  deliveredRevenue: string;
  lostRevenue: string;
  aiNote: string;
  orders: Array<{
    date: string;
    orderNumber: string;
    customerName: string;
    city: string;
    paymentMethod: string;
    status: string;
    itemsSummary: string;
    totalFormatted: string;
  }>;
}

export interface MonthlySheetSyncPayload {
  month: string;
  totalOrders: number;
  delivered: number;
  cancelled: number;
  returned: number;
  deliveryRatePercent: number;
  netRevenue: string;
  lostValue: string;
  aiSummary: string;
}

export interface SpreadsheetInfo {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetTitles: string[];
}

const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

const DAILY_LOG_HEADERS = [
  'Date',
  'Total Orders',
  'Delivered',
  'Cancelled',
  'Returned',
  'Pending',
  'Delivered Revenue',
  'Cancelled & Returned Value',
  'AI Daily Note',
  'Last Synced',
];

const MONTHLY_REPORT_HEADERS = [
  'Month',
  'Total Orders',
  'Total Delivered',
  'Total Cancelled',
  'Total Returned',
  'Delivery Rate (%)',
  'Net Revenue',
  'Lost Value',
  'AI Monthly Summary',
  'Generated At',
];

const ORDER_DETAILS_HEADERS = [
  'Date',
  'Order ID',
  'Customer',
  'City',
  'Payment',
  'Status',
  'Items',
  'Total',
];

export function extractSpreadsheetId(rawInput: string): string {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Google Sheets API error (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) {
        message = errBody.error.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export async function fetchSpreadsheetInfo(
  accessToken: string,
  spreadsheetId: string,
): Promise<SpreadsheetInfo> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties: { title: string };
    sheets: Array<{ properties: { title: string } }>;
  }>(`${SHEETS_BASE}/${cleanId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`, accessToken);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title ?? 'Order Tracker',
    spreadsheetUrl:
      data.spreadsheetUrl ?? `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
    sheetTitles: (data.sheets ?? []).map((s) => s.properties.title),
  };
}

export async function createOrderTrackerSpreadsheet(
  accessToken: string,
  storeName = 'H.I.A Shopbd.com',
): Promise<SpreadsheetInfo> {
  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties: { title: string };
    sheets: Array<{ properties: { title: string } }>;
  }>(SHEETS_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: `${storeName} — Daily & Monthly Order Reports`,
      },
      sheets: [
        { properties: { title: 'Daily Log' } },
        { properties: { title: 'Monthly Report' } },
        { properties: { title: 'Order Details' } },
      ],
    }),
  });

  const spreadsheetId = created.spreadsheetId;

  await sheetsFetch(`${SHEETS_BASE}/${spreadsheetId}/values:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        { range: `'Daily Log'!A1:J1`, values: [DAILY_LOG_HEADERS] },
        { range: `'Monthly Report'!A1:J1`, values: [MONTHLY_REPORT_HEADERS] },
        { range: `'Order Details'!A1:H1`, values: [ORDER_DETAILS_HEADERS] },
      ],
    }),
  });

  return {
    spreadsheetId,
    title: created.properties.title,
    spreadsheetUrl: created.spreadsheetUrl,
    sheetTitles: ['Daily Log', 'Monthly Report', 'Order Details'],
  };
}

async function ensureRequiredTabs(
  accessToken: string,
  spreadsheetId: string,
  requiredTabs: Array<{ title: string; headers: string[] }>,
): Promise<SpreadsheetInfo> {
  const info = await fetchSpreadsheetInfo(accessToken, spreadsheetId);
  const missingTabs = requiredTabs.filter((tab) => !info.sheetTitles.includes(tab.title));

  if (missingTabs.length > 0) {
    await sheetsFetch(`${SHEETS_BASE}/${info.spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        requests: missingTabs.map((tab) => ({
          addSheet: { properties: { title: tab.title } },
        })),
      }),
    });

    await sheetsFetch(`${SHEETS_BASE}/${info.spreadsheetId}/values:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: missingTabs.map((tab) => ({
          range: `'${tab.title}'!A1`,
          values: [tab.headers],
        })),
      }),
    });
  } else {
    // Verify header row exists if sheet was empty
    for (const tab of requiredTabs) {
      const existing = await sheetsFetch<{ values?: string[][] }>(
        `${SHEETS_BASE}/${info.spreadsheetId}/values/${encodeURIComponent(`'${tab.title}'!A1:A1`)}`,
        accessToken,
      );
      if (!existing.values || existing.values.length === 0) {
        await sheetsFetch(
          `${SHEETS_BASE}/${info.spreadsheetId}/values/${encodeURIComponent(`'${tab.title}'!A1`)}?valueInputOption=USER_ENTERED`,
          accessToken,
          {
            method: 'PUT',
            body: JSON.stringify({ values: [tab.headers] }),
          },
        );
      }
    }
  }

  return fetchSpreadsheetInfo(accessToken, info.spreadsheetId);
}

async function upsertRowByFirstColumn(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  keyValue: string,
  rowValues: Array<string | number>,
): Promise<'updated' | 'appended'> {
  const colARes = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_BASE}/${spreadsheetId}/values/${encodeURIComponent(`'${tabName}'!A:A`)}`,
    accessToken,
  );

  const rows = colARes.values ?? [];
  const existingRowIndex = rows.findIndex((r, idx) => idx > 0 && r[0] === keyValue);

  if (existingRowIndex >= 1) {
    const rowNumber = existingRowIndex + 1;
    const range = `'${tabName}'!A${rowNumber}`;
    await sheetsFetch(
      `${SHEETS_BASE}/${spreadsheetId}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [rowValues] }),
      },
    );
    return 'updated';
  }

  await sheetsFetch(
    `${SHEETS_BASE}/${spreadsheetId}/values/${encodeURIComponent(`'${tabName}'!A:A`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values: [rowValues] }),
    },
  );
  return 'appended';
}

export async function syncDailyLogToSheet(
  accessToken: string,
  spreadsheetId: string,
  payload: DailySheetSyncPayload,
): Promise<{ action: 'updated' | 'appended'; ordersSynced: number; spreadsheetUrl: string }> {
  const info = await ensureRequiredTabs(accessToken, spreadsheetId, [
    { title: 'Daily Log', headers: DAILY_LOG_HEADERS },
    { title: 'Order Details', headers: ORDER_DETAILS_HEADERS },
  ]);

  const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);

  const action = await upsertRowByFirstColumn(accessToken, info.spreadsheetId, 'Daily Log', payload.date, [
    payload.date,
    payload.totalOrders,
    payload.delivered,
    payload.cancelled,
    payload.returned,
    payload.pending,
    payload.deliveredRevenue,
    payload.lostRevenue,
    payload.aiNote,
    timestamp,
  ]);

  // Upsert or append individual dated order rows in Order Details (dedup by Order ID in column B)
  let ordersSynced = 0;
  if (payload.orders.length > 0) {
    const existingDetails = await sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_BASE}/${info.spreadsheetId}/values/${encodeURIComponent(`'Order Details'!A:B`)}`,
      accessToken,
    );
    const existingRows = existingDetails.values ?? [];

    for (const order of payload.orders) {
      const rowValues = [
        order.date,
        `#${order.orderNumber}`,
        order.customerName,
        order.city,
        order.paymentMethod,
        order.status,
        order.itemsSummary,
        order.totalFormatted,
      ];
      const matchIdx = existingRows.findIndex(
        (r, idx) => idx > 0 && r[1] === `#${order.orderNumber}`,
      );
      if (matchIdx >= 1) {
        const rowNum = matchIdx + 1;
        await sheetsFetch(
          `${SHEETS_BASE}/${info.spreadsheetId}/values/${encodeURIComponent(`'Order Details'!A${rowNum}`)}?valueInputOption=USER_ENTERED`,
          accessToken,
          {
            method: 'PUT',
            body: JSON.stringify({ values: [rowValues] }),
          },
        );
      } else {
        await sheetsFetch(
          `${SHEETS_BASE}/${info.spreadsheetId}/values/${encodeURIComponent(`'Order Details'!A:H`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
          accessToken,
          {
            method: 'POST',
            body: JSON.stringify({ values: [rowValues] }),
          },
        );
      }
      ordersSynced += 1;
    }
  }

  return {
    action,
    ordersSynced,
    spreadsheetUrl: info.spreadsheetUrl,
  };
}

export async function syncMonthlyReportToSheet(
  accessToken: string,
  spreadsheetId: string,
  payload: MonthlySheetSyncPayload,
): Promise<{ action: 'updated' | 'appended'; spreadsheetUrl: string }> {
  const info = await ensureRequiredTabs(accessToken, spreadsheetId, [
    { title: 'Monthly Report', headers: MONTHLY_REPORT_HEADERS },
  ]);

  const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);

  const action = await upsertRowByFirstColumn(
    accessToken,
    info.spreadsheetId,
    'Monthly Report',
    payload.month,
    [
      payload.month,
      payload.totalOrders,
      payload.delivered,
      payload.cancelled,
      payload.returned,
      `${payload.deliveryRatePercent}%`,
      payload.netRevenue,
      payload.lostValue,
      payload.aiSummary,
      timestamp,
    ],
  );

  return {
    action,
    spreadsheetUrl: info.spreadsheetUrl,
  };
}
