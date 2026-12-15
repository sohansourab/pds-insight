export function escapeCsvCell(value: string | null): string {
  const cell = value ?? "";
  const safeValue = /^[\s]*[=+\-@]/.test(cell) ? `'${cell}` : cell;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

export function toCsv(headers: string[], rows: Array<Array<string | null>>): string {
  return [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ].join("\r\n");
}
