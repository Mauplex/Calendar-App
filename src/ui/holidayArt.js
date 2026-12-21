// Colors and simple line-art SVGs for U.S. federal holidays, keyed by base name (no " (observed)").
import { baseHolidayName } from '../lib/holidays.js'

const S = (p)=>`<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
export const HOLIDAY_ART = {
 "New Year's Day":["#e2b714",S('<path d="M30 20l6 16M50 14v18M70 20l-6 16"/><circle cx="50" cy="62" r="20"/><path d="M50 52v10l7 5"/>')],
 "Martin Luther King Jr. Day":["#8fb3ff",S('<path d="M20 78h60"/><path d="M50 20c-12 10-12 26 0 36c12-10 12-26 0-36z"/><path d="M50 56v22"/>')],
 "Washington's Birthday":["#8fb3ff",S('<path d="M22 80h56M28 80V44M72 80V44M40 80V44M60 80V44M20 44h60L50 22z"/>')],
 "Memorial Day":["#e5484d",S('<circle cx="50" cy="40" r="7"/><path d="M50 30c-8-12-22-4-14 6M50 30c8-12 22-4 14 6M43 44c-12 4-10 18 2 12M57 44c12 4 10 18-2 12M50 47v33"/>')],
 "Juneteenth":["#e5484d",S('<path d="M50 18l7 20h21l-17 12 7 20-18-12-18 12 7-20-17-12h21z"/><path d="M14 84c24-10 48-10 72 0"/>')],
 "Independence Day":["#5b8def",S('<path d="M50 20v14M50 66v14M20 50h14M66 50h14M29 29l10 10M61 61l10 10M71 29L61 39M39 61L29 71"/><circle cx="50" cy="50" r="5"/>')],
 "Labor Day":["#f08c2e",S('<circle cx="50" cy="50" r="14"/><path d="M50 22v8M50 70v8M22 50h8M70 50h8M30 30l6 6M64 64l6 6M70 30l-6 6M36 64l-6 6"/>')],
 "Columbus Day":["#5bc0be",S('<path d="M50 20v46M50 22l20 30H50M50 30L32 52h18"/><path d="M22 70h56l-8 10H30z"/>')],
 "Veterans Day":["#8fb3ff",S('<path d="M50 18l8 16 18 3-13 12 3 18-16-9-16 9 3-18-13-12 18-3z"/><path d="M38 70l-6 14M62 70l6 14"/>')],
 "Thanksgiving Day":["#f08c2e",S('<path d="M50 80V54"/><path d="M50 54c-20-4-30-22-24-34c10 4 22 16 24 34zM50 54c20-4 30-22 24-34c-10 4-22 16-24 34z"/><path d="M50 54c-4-14 0-26 0-34c0 8 4 20 0 34z"/>')],
 "New Year's Eve":["#e2b714",S('<path d="M36 22h28l-3 22c-1 8-6 12-11 12s-10-4-11-12z"/><path d="M38 34h24"/><path d="M50 56v20M38 80h24"/><path d="M22 20v8M18 24h8M76 14v8M72 18h8M78 40v6M75 43h6"/>')],
 "Christmas Day":["#3ccf7a",S('<path d="M50 16l-20 30h10L26 66h48L60 46h10z"/><path d="M50 66v14"/>')],
}

// { color, svg } for a holiday name (observed or not); null if unknown.
export function holidayArt(name) {
  const entry = name ? HOLIDAY_ART[baseHolidayName(name)] : null
  return entry ? { color: entry[0], svg: entry[1] } : null
}
