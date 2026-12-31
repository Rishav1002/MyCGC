/**
 * Clean display formatters and sanitization guards for CGC ERP strings.
 */

export function toTitleCase(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  const minor = new Set(['a', 'an', 'of', 'in', 'on', 'and', 'with', 'for', 'from', 'to', 'the', 'at', 'by']);
  const acronyms = new Set([
    'mca',
    'bca',
    'btech',
    'mtech',
    'mba',
    'bba',
    'cse',
    'aiml',
    'ds',
    'ai',
    'ml',
    'it',
    'ece',
    'set',
    'dbms',
    'sql',
    'iot',
    'oop',
    'oops',
    'os',
    'cn',
    'daa',
    'ii',
    'iii',
    'iv',
  ]);
  return trimmed
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((token, idx) => {
      if (/^\s+$/.test(token)) return ' ';
      if (token === '-') return '-';
      if (idx > 0 && minor.has(token)) return token;
      if (acronyms.has(token)) return token.toUpperCase();
      return token.charAt(0).toUpperCase() + token.slice(1);
    })
    .join('')
    .replace(/\s+/g, ' ');
}

export function formatSemester(raw: string): string {
  const cleaned = raw.trim().replace(/^sem(?:ester)?[\s:-]*/i, '').trim();
  return cleaned ? `Sem ${cleaned}` : '';
}

export function formatSection(raw: string): string {
  const cleaned = raw.trim().replace(/^sec(?:tion)?[\s:-]*/i, '').trim();
  return cleaned ? `Sec ${cleaned}` : '';
}

function detectSpecialization(trimmed: string): { short: string; full: string } | null {
  if (/ai\s*[&/-]?\s*ml|artificial intelligence.*machine learning/i.test(trimmed)) {
    return { short: 'AI/ML', full: 'AI & ML' };
  }
  if (/data\s*science|\bds\b/i.test(trimmed)) {
    return { short: 'DS', full: 'Data Science' };
  }
  if (/computer\s*science|\bcse\b/i.test(trimmed)) {
    return { short: 'CSE', full: 'CSE' };
  }
  if (/artificial\s*intelligence|\bai\b/i.test(trimmed)) {
    return { short: 'AI', full: 'Artificial Intelligence' };
  }
  if (/information\s*tech|\bit\b/i.test(trimmed)) {
    return { short: 'IT', full: 'IT' };
  }
  if (/cyber\s*security/i.test(trimmed)) {
    return { short: 'Cyber', full: 'Cyber Security' };
  }
  if (/electronics|\bece\b/i.test(trimmed)) {
    return { short: 'ECE', full: 'ECE' };
  }
  if (/mechanical|\bme\b/i.test(trimmed)) {
    return { short: 'ME', full: 'Mechanical' };
  }
  if (/civil/i.test(trimmed)) {
    return { short: 'Civil', full: 'Civil' };
  }
  return null;
}

export function formatProgram(raw: string, compact = false): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  if (compact) {
    const spec = detectSpecialization(trimmed);
    if (/master of computer application|\bmca\b/i.test(trimmed)) {
      return spec ? `MCA · ${spec.full}` : 'MCA';
    }
    if (/bachelor of technology|\bb\.?\s*tech\b/i.test(trimmed)) {
      return spec ? `B.Tech · ${spec.full}` : 'B.Tech';
    }
    if (/master of technology|\bm\.?\s*tech\b/i.test(trimmed)) {
      return spec ? `M.Tech · ${spec.full}` : 'M.Tech';
    }
    if (/bachelor of computer application|\bbca\b/i.test(trimmed)) {
      return spec ? `BCA · ${spec.full}` : 'BCA';
    }
    if (/bachelor of business|\bbba\b/i.test(trimmed)) return 'BBA';
    if (/master of business|\bmba\b/i.test(trimmed)) return 'MBA';
  }
  return toTitleCase(trimmed);
}

export function formatProgramShort(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  const spec = detectSpecialization(trimmed);
  if (/master of computer application|\bmca\b/i.test(trimmed)) {
    return spec ? `MCA · ${spec.short}` : 'MCA';
  }
  if (/bachelor of technology|\bb\.?\s*tech\b/i.test(trimmed)) {
    return spec ? `B.Tech · ${spec.short}` : 'B.Tech';
  }
  if (/master of technology|\bm\.?\s*tech\b/i.test(trimmed)) {
    return spec ? `M.Tech · ${spec.short}` : 'M.Tech';
  }
  if (/bachelor of computer application|\bbca\b/i.test(trimmed)) {
    return spec ? `BCA · ${spec.short}` : 'BCA';
  }
  if (/bachelor of business|\bbba\b/i.test(trimmed)) return 'BBA';
  if (/master of business|\bmba\b/i.test(trimmed)) return 'MBA';
  return formatProgram(raw, true);
}

export function formatFeeType(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed === trimmed.toUpperCase() ? toTitleCase(trimmed) : trimmed;
}

export function hasRealValue(raw?: string | null): boolean {
  if (!raw) return false;
  const v = raw.trim().toLowerCase();
  return v !== '' && v !== 'n/a' && v !== 'na' && v !== '-' && v !== '--' && v !== 'null';
}

const SHORT_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function extractDateParts(
  raw?: string | null,
  slashOrder: 'dmy' | 'mdy' = 'dmy',
): { dd: string; mm: string; yyyy: string } | null {
  if (!raw) return null;
  const t = raw.trim();
  if (!t) return null;

  // YYYY-MM-DD
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return {
      yyyy: iso[1],
      mm: iso[2].padStart(2, '0'),
      dd: iso[3].padStart(2, '0'),
    };
  }

  // DD-MM-YYYY
  const dmyDash = t.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (dmyDash) {
    return {
      dd: dmyDash[1].padStart(2, '0'),
      mm: dmyDash[2].padStart(2, '0'),
      yyyy: dmyDash[3],
    };
  }

  // DD/MM/YYYY or MM/DD/YYYY
  const slash = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    if (slashOrder === 'mdy') {
      if (a <= 12 && b <= 31) {
        return {
          dd: String(b).padStart(2, '0'),
          mm: String(a).padStart(2, '0'),
          yyyy: slash[3],
        };
      }
    } else if (a <= 12 && b > 12) {
      return {
        dd: String(b).padStart(2, '0'),
        mm: String(a).padStart(2, '0'),
        yyyy: slash[3],
      };
    }
    return {
      dd: String(a).padStart(2, '0'),
      mm: String(b).padStart(2, '0'),
      yyyy: slash[3],
    };
  }

  // "27 Nov 2026"
  const dMonY = t.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/);
  if (dMonY) {
    const mIdx = SHORT_MONTHS.indexOf(dMonY[2].slice(0, 3).toLowerCase());
    if (mIdx >= 0) {
      return {
        dd: dMonY[1].padStart(2, '0'),
        mm: String(mIdx + 1).padStart(2, '0'),
        yyyy: dMonY[3],
      };
    }
  }

  // "Nov 27, 2026"
  const monDY = t.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (monDY) {
    const mIdx = SHORT_MONTHS.indexOf(monDY[1].slice(0, 3).toLowerCase());
    if (mIdx >= 0) {
      return {
        dd: monDY[2].padStart(2, '0'),
        mm: String(mIdx + 1).padStart(2, '0'),
        yyyy: monDY[3],
      };
    }
  }

  return null;
}

/**
 * Infers whether a batch of ERP event slash-dates uses MM/DD/YYYY (portal default) or DD/MM/YYYY,
 * so even previously cached snapshots render every event date consistently in DD/MM/YYYY.
 */
export function detectSlashDateOrder(
  samples: Array<string | undefined | null>,
): 'dmy' | 'mdy' {
  let sawMdyOnly = false;
  let sawDmyOnly = false;
  for (const raw of samples) {
    const m = raw?.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) continue;
    const first = Number(m[1]);
    const second = Number(m[2]);
    if (first <= 12 && second > 12) sawMdyOnly = true;
    else if (first > 12 && second <= 12) sawDmyOnly = true;
  }
  if (sawMdyOnly && !sawDmyOnly) return 'mdy';
  return 'dmy';
}

export function formatDateDdMmYyyy(
  raw?: string | null,
  slashOrder: 'dmy' | 'mdy' = 'dmy',
): string {
  const p = extractDateParts(raw, slashOrder);
  return p ? `${p.dd}/${p.mm}/${p.yyyy}` : (raw || '').trim();
}

export function formatDateDdMm(raw?: string | null): string {
  const p = extractDateParts(raw);
  return p ? `${p.dd}/${p.mm}` : (raw || '').trim();
}

/** Formats percentages up to `maxDecimals` (default 2, e.g. 90.17, 90.2, 100) without trailing zeros. */
export function formatPct(value: number, maxDecimals = 2): string {
  if (!Number.isFinite(value)) return '0';
  const factor = Math.pow(10, maxDecimals);
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return String(rounded);
}

/** Validates untrusted external URLs strictly for HTTPS links (blocks http, javascript, data). */
export function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}
