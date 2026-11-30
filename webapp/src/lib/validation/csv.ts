export function parseCSVRecords(content: string): { rows: string[][]; error?: string } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let quoteClosed = false;
  const text = content.replace(/^\uFEFF/, '');

  const finishRow = () => {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
    row = [];
    field = '';
    quoteClosed = false;
  };

  for (let i = 0; i < text.length; i += 1) {
    const character = text[i];
    if (inQuotes) {
      if (character === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (character === '"') {
        inQuotes = false;
        quoteClosed = true;
      } else {
        field += character;
      }
    } else if (quoteClosed) {
      if (character === ',') {
        row.push(field);
        field = '';
        quoteClosed = false;
      } else if (character === '\n' || character === '\r') {
        finishRow();
        if (character === '\r' && text[i + 1] === '\n') i += 1;
      } else if (!/\s/.test(character)) {
        return { rows: [], error: 'CSV contains invalid characters after a quoted field.' };
      }
    } else if (character === '"') {
      if (field.trim() !== '') {
        return { rows: [], error: 'CSV contains a misplaced quote.' };
      }
      field = '';
      inQuotes = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      finishRow();
      if (character === '\r' && text[i + 1] === '\n') i += 1;
    } else {
      field += character;
    }
  }

  if (inQuotes) return { rows: [], error: 'CSV contains an unclosed quoted field.' };
  if (field !== '' || row.length > 0 || quoteClosed) finishRow();
  return { rows };
}
