import * as cheerio from 'cheerio';
import type {
  AcademicHubData,
  AcademicSubjectHub,
  AssignmentItem,
  CampusEvent,
  ChartDataPayload,
  EContentItem,
  EventCategory,
  ExamDateItem,
  ExamResultGroup,
  ExamSubjectScore,
  FeeItem,
  FinalProvisionalResult,
  FinalResultSubject,
  HolidayItem,
  LabManualItem,
  LectureLogEntry,
  MentorInfo,
  NoticeItem,
  ProfileDetails,
  RoutineSlot,
  SpiCpiEntry,
  SyllabusItem,
  TeachingSchemeItem,
} from '@/types/portal';
import {
  formatFacultyDisplayName,
  isBetterFacultyName,
  isFullFacultyName,
  normalizeSemesterLabel,
  parseFlexibleDateToIso,
  parseTimeRange,
  sanitizeFacultyName,
} from '@/lib/attendance-math';

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function parseNumber(text: string): number {
  const num = Number(text.replace(/[^0-9.]/g, ''));
  return Number.isFinite(num) ? num : 0;
}

function classifyEventCategory(title: string): EventCategory {
  const t = title.toLowerCase();
  if (t.includes('placement')) return 'Placement';
  if (t.includes('workshop')) return 'Workshop';
  if (t.includes('meeting') || t.includes('dcc')) return 'Meeting';
  if (t.includes('sport') || t.includes('kabaddi') || t.includes('cricket') || t.includes('tournament')) return 'Sports';
  return 'Event';
}

export function parseDashboard(html: string) {
  const $ = cheerio.load(html);

  const userName = clean($('#ctl00_lblUserName').text());
  const headerAvatarSrc = $('#ctl00_imgUser').attr('src') || '';
  const profileBase64Img = $('#ctl00_ContentPlaceHolder1_StudentProfilePhoto_imgStudent').attr('src') || '';

  const overallAttendanceText = clean($('#ctl00_ContentPlaceHolder1_divAttendance .atten-percentage').text());
  const overallPortalPct = parseNumber(overallAttendanceText);

  const enrollmentNo = clean($('#ctl00_ContentPlaceHolder1_PopupCTRLMain_lblEnrollmentNoForLabBatch').text());
  const classSection = clean($('#ctl00_ContentPlaceHolder1_PopupCTRLMain_lblClassForLabBatch').text());
  const labBatch = clean($('#ctl00_ContentPlaceHolder1_PopupCTRLMain_lblLabBatchForLabBatch').text());
  const currentCpi = clean($('#ctl00_ContentPlaceHolder1_PopupCTRLMain_lblCurrentCPI').text());
  const instituteEmail = clean($('#ctl00_ContentPlaceHolder1_PopupCTRLMain_lblInstituteEmail').text());

  const mentor: MentorInfo = {
    name: clean($('#ctl00_ContentPlaceHolder1_PopupCTRLMain_lblMentorNameForLabBatch').text()),
    department: clean($('#ctl00_ContentPlaceHolder1_PopupCTRLMain_lblMentorDeptForLabBatch').text()),
    contact: clean($('#ctl00_ContentPlaceHolder1_PopupCTRLMain_lblMentorContactForLabBatch').text()).replace(/^-+/, ''),
    email: clean($('#ctl00_ContentPlaceHolder1_PopupCTRLMain_lblMentorMailForLabBatch').text()),
    location: clean($('#ctl00_ContentPlaceHolder1_PopupCTRLMain_lblMentorLocForLabBatch').text()),
  };

  const events: CampusEvent[] = [];
  $('.student-club-section .club-main-row .club-row').each((idx, row) => {
    const title = clean($(row).find('.club-icon-title h3').text());
    if (!title) return;
    const dtls = $(row).find('.club-dtl').map((_, el) => clean($(el).text())).get();
    const [rawFrom = '', startTime = '', rawTo = '', endTime = ''] = dtls;
    // CGC ERP dashboard Events rows use MM/DD/YYYY (e.g. 01/14/2027 = 14 Jan 2027).
    const fromIso = parseFlexibleDateToIso(rawFrom, 'mdy');
    const toIso = parseFlexibleDateToIso(rawTo, 'mdy');
    const toDmy = (iso: string, fallback: string) => {
      const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      return m ? `${m[3]}/${m[2]}/${m[1]}` : fallback;
    };
    const fromDate = toDmy(fromIso, rawFrom);
    const toDate = toDmy(toIso, rawTo);
    events.push({
      id: `ev-${idx}`,
      title,
      fromDate,
      startTime,
      toDate,
      endTime,
      isoDate: fromIso || fromDate,
      category: classifyEventCategory(title),
    });
  });

  const recentContent: EContentItem[] = [];
  $('#ctl00_ContentPlaceHolder1_dlEContent tr').each((_, tr) => {
    const subject = clean($(tr).find('.cntnt-title').text());
    const title = clean($(tr).find('.cntnt-desc').text());
    const day = clean($(tr).find('.dt-1').text());
    const mnthYr = clean($(tr).find('.mnth-yr').text());
    const link = $(tr).find('a[id$="lnkDownloadDocs"]').attr('href') || '';
    if (!subject && !title) return;
    recentContent.push({
      subject,
      title,
      docType: 'Lecture Note/OHPs/PPTs',
      date: clean(`${day} ${mnthYr}`),
      downloadUrl: safePortalHref(link, 'https://student.cgc.ac.in/') || '#',
    });
  });

  const todayFacultyBySubject: Record<string, string> = {};
  $('table.tble-design.head-red tr').each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 4) return;
    const rawSub = clean(tds.eq(1).text());
    const rawFac = clean(tds.eq(3).attr('title') || tds.eq(3).text());
    const cleanFac = sanitizeFacultyName(rawFac);
    if (!rawSub || !cleanFac) return;
    const subMatch = rawSub.match(/^([A-Za-z0-9]+)\s*(?:\([^)]*\))?/);
    const shortCode = (subMatch ? subMatch[1] : rawSub).toUpperCase();
    const formatted = isFullFacultyName(cleanFac) ? formatFacultyDisplayName(cleanFac) : cleanFac;
    if (shortCode && (!todayFacultyBySubject[shortCode] || formatted.length > todayFacultyBySubject[shortCode].length)) {
      todayFacultyBySubject[shortCode] = formatted;
    }
  });

  return {
    userName,
    headerAvatarSrc,
    profileBase64Img: profileBase64Img.startsWith('data:image/') ? profileBase64Img : null,
    overallPortalPct,
    enrollmentNo,
    classSection,
    labBatch,
    currentCpi,
    instituteEmail,
    mentor,
    events,
    recentContent,
    todayFacultyBySubject,
  };
}

function safePortalHref(rawHref: string | undefined, base: string): string | undefined {
  const href = (rawHref || '').trim();
  if (!href || href === '#' || /^javascript:/i.test(href) || /^data:/i.test(href)) return undefined;
  try {
    const parsed = new URL(href, base);
    if (parsed.protocol !== 'https:') return undefined;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'cgc.ac.in' && !host.endsWith('.cgc.ac.in')) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function parseSpiCpiHistory(jsonText: string): SpiCpiEntry[] {
  try {
    const outer = JSON.parse(jsonText) as { d?: string | Array<Record<string, unknown>> };
    const rows =
      typeof outer.d === 'string'
        ? (JSON.parse(outer.d || '[]') as Array<Record<string, unknown>>)
        : Array.isArray(outer.d)
          ? outer.d
          : [];
    if (!Array.isArray(rows) || !rows.length) return [];

    const out: SpiCpiEntry[] = [];
    rows.forEach((row, idx) => {
      const rawSem =
        row.Semester ??
        row.Sem ??
        row.SemesterName ??
        row.SemesterID ??
        row.SemName ??
        row.TERM ??
        `Sem ${idx + 1}`;
      const semNumMatch = String(rawSem).match(/(\d+)/);
      const semester = semNumMatch ? `Sem ${semNumMatch[1]}` : clean(String(rawSem)) || `Sem ${idx + 1}`;

      const spiRaw = row.SPI ?? row.SGPA ?? row.spi ?? row.sgpa;
      const cpiRaw = row.CPI ?? row.CGPA ?? row.cpi ?? row.cgpa;
      const spi = Number(spiRaw);
      const cpi = Number(cpiRaw);
      if (!Number.isFinite(spi) && !Number.isFinite(cpi)) return;
      if ((spi <= 0 || Number.isNaN(spi)) && (cpi <= 0 || Number.isNaN(cpi))) return;

      const statusRaw = row.ResultStatus ?? row.Status ?? row.Result ?? '';
      out.push({
        semester,
        spi: Number.isFinite(spi) && spi > 0 ? Number(spi.toFixed(2)) : Number(cpi.toFixed(2)),
        cpi: Number.isFinite(cpi) && cpi > 0 ? Number(cpi.toFixed(2)) : Number(spi.toFixed(2)),
        ...(statusRaw ? { status: clean(String(statusRaw)) } : {}),
      });
    });

    return out.sort((a, b) => {
      const na = Number(a.semester.match(/\d+/)?.[0] || 0);
      const nb = Number(b.semester.match(/\d+/)?.[0] || 0);
      return na - nb;
    });
  } catch {
    return [];
  }
}

export function parseSpiCpi(jsonText: string): string {
  const history = parseSpiCpiHistory(jsonText);
  if (history.length > 0) {
    const last = history[history.length - 1];
    return String(last.cpi || last.spi);
  }
  try {
    const outer = JSON.parse(jsonText) as { d?: string };
    const rows = JSON.parse(outer.d || '[]') as Array<Record<string, unknown>>;
    if (!Array.isArray(rows) || !rows.length) return 'N/A';
    const last = rows[rows.length - 1];
    const val = last.CPI ?? last.CGPA ?? last.SPI ?? last.SGPA;
    return val !== undefined && val !== null ? String(val) : 'N/A';
  } catch {
    return 'N/A';
  }
}

function parseLectureUl(
  $: cheerio.CheerioAPI,
  ulEl: ReturnType<cheerio.CheerioAPI>,
  dateIso: string,
  dateLabel: string
): LectureLogEntry[] {
  const entries: LectureLogEntry[] = [];
  ulEl.find('li').each((idx, li) => {
    const rawSub = clean($(li).find('.stp-detail h5').text());
    if (!rawSub) return;
    const subMatch = rawSub.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    const subjectShort = subMatch ? subMatch[1].trim() : rawSub;
    const lectureType = subMatch ? subMatch[2].trim() : 'T';
    const timeRange = clean($(li).find('.stp-detail p').text());
    const statusText = clean($(li).find('.fac-status .status').text());
    const facultyText = sanitizeFacultyName(clean($(li).find('.fac-status p').text()));
    const facultyAttr = sanitizeFacultyName(
      clean(
        $(li).find('.fac-status p').attr('title') ||
          $(li).find('.fac-status').attr('title') ||
          '',
      ),
    );
    const facultyInitials =
      facultyAttr && isFullFacultyName(facultyAttr) ? facultyAttr : facultyText;
    const numText = clean($(li).find('.num').text());

    entries.push({
      dateIso,
      dateLabel,
      index: Number(numText) || idx + 1,
      subjectShort,
      lectureType,
      timeRange,
      status: /absent/i.test(statusText) ? 'Absent' : 'Present',
      facultyInitials,
    });
  });
  return entries;
}

export function parseAttendancePage(html: string, fallbackTodayIso: string) {
  const $ = cheerio.load(html);
  const overallPortalPct = parseNumber(clean($('.atten-head .attendance-count').text()));
  const cols = $('.aten-yes-tdy .col-md-4');

  const todayCol = cols.eq(1);
  const todayLabel = clean(todayCol.find('.heading-2 .date-inr').text());
  const todayIso = parseFlexibleDateToIso(todayLabel) || fallbackTodayIso;
  const todayLectures = parseLectureUl($, todayCol.find('.atten-sub.bus-stops ul'), todayIso, todayLabel || todayIso);

  const yestCol = cols.eq(2);
  const yestLabel = clean(yestCol.find('.heading-2 .date-inr').text());
  const yestIso = parseFlexibleDateToIso(yestLabel);
  const yesterdayLectures = yestIso
    ? parseLectureUl($, yestCol.find('.atten-sub.bus-stops ul'), yestIso, yestLabel)
    : [];

  return { overallPortalPct, todayIso, todayLectures, yestIso, yesterdayLectures };
}

export function isValidAttendancePageHtml(html: string): boolean {
  if (!html) return false;
  const $ = cheerio.load(html);
  return $('.aten-yes-tdy .col-md-4').length > 0;
}

export function parseDateWiseAttendanceColVerified(
  html: string,
  dateIso: string,
  dateLabel: string,
): { entries: LectureLogEntry[]; mismatch: boolean } {
  const $ = cheerio.load(html);
  const cols = $('.aten-yes-tdy .col-md-4');
  let matchedEntries: LectureLogEntry[] = [];
  let foundMatchingCol = false;

  // 1. Prefer any column whose explicit date header matches dateIso
  cols.each((_, col) => {
    const headerText = clean($(col).find('.heading-2 .date-inr').text() || $(col).find('.heading-2 h2').text());
    const colIso = parseFlexibleDateToIso(headerText);
    if (colIso === dateIso) {
      foundMatchingCol = true;
      matchedEntries = parseLectureUl($, $(col).find('.atten-sub.bus-stops ul'), dateIso, headerText || dateLabel);
      return false;
    }
  });
  if (foundMatchingCol) return { entries: matchedEntries, mismatch: false };

  // 2. Otherwise inspect primary query column (eq(0)), detecting ASP.NET stale/concurrent date mismatch
  const firstCol = cols.eq(0);
  if (!firstCol.length) return { entries: [], mismatch: true };

  const firstHeaderText = clean(firstCol.find('.heading-2 .date-inr').text() || firstCol.find('.heading-2 h2').text());
  const firstIso = parseFlexibleDateToIso(firstHeaderText);
  if (firstIso && firstIso !== dateIso) return { entries: [], mismatch: true };

  const inputVal = clean($('input[name="ctl00$ContentPlaceHolder1$txtLectureDate"]').attr('value') || '');
  const inputIso = parseFlexibleDateToIso(inputVal);
  if (inputIso && inputIso !== dateIso) return { entries: [], mismatch: true };

  const rows = parseLectureUl($, firstCol.find('.atten-sub.bus-stops ul'), dateIso, firstHeaderText || dateLabel);
  return { entries: rows, mismatch: false };
}

export function parseDateWiseAttendanceCol(html: string, dateIso: string, dateLabel: string): LectureLogEntry[] {
  return parseDateWiseAttendanceColVerified(html, dateIso, dateLabel).entries;
}

export function parseChartData(jsonText: string): ChartDataPayload {
  try {
    const outer = JSON.parse(jsonText) as { d?: string };
    const arr = JSON.parse(outer.d || '[[],[],[],[]]') as [string[], number[], number[], number[]];
    return {
      subjects: Array.isArray(arr[0]) ? arr[0] : [],
      lab: Array.isArray(arr[1]) ? arr[1] : [],
      theory: Array.isArray(arr[2]) ? arr[2] : [],
      workshop: Array.isArray(arr[3]) ? arr[3] : [],
    };
  } catch {
    return { subjects: [], lab: [], theory: [], workshop: [] };
  }
}

export function parseWeeklyTimeTable(html: string): RoutineSlot[] {
  const $ = cheerio.load(html);
  const outerTable = $('#Schedule1 > table');
  if (!outerTable.length) return [];

  const dayMap: Record<string, number> = {
    sunday: 0,
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6,
  };

  const rows = outerTable.find('> tbody > tr, > tr');
  if (!rows.length) return [];

  // Map exact table grid column index -> weekday metadata (never assume fixed header skip!)
  const headerCells = rows.first().children('th, td');
  const colToDay = new Map<number, { dayName: string; dateLabel: string; dayIndex: number }>();
  let totalCols = 0;

  headerCells.each((_, cell) => {
    const colspan = Math.max(1, Number($(cell).attr('colspan') || '1'));
    const raw = clean($(cell).text());
    const [dayPart = '', dateLabel = ''] = raw.split(',').map((x) => x.trim());
    const matchedDay = Object.keys(dayMap).find((d) => dayPart.toLowerCase().startsWith(d));
    if (matchedDay) {
      colToDay.set(totalCols, {
        dayName: matchedDay.charAt(0).toUpperCase() + matchedDay.slice(1),
        dateLabel,
        dayIndex: dayMap[matchedDay],
      });
    }
    totalCols += colspan;
  });

  if (colToDay.size === 0 || totalCols === 0) return [];

  const slots: RoutineSlot[] = [];
  const spanRemaining = new Array(totalCols).fill(0);

  rows.slice(1).each((_, tr) => {
    const cells = $(tr).children('th, td');
    if (!cells.length) return;

    let colIdx = 0;
    cells.each((__, cellEl) => {
      while (colIdx < totalCols && spanRemaining[colIdx] > 0) {
        spanRemaining[colIdx] -= 1;
        colIdx += 1;
      }
      if (colIdx >= totalCols) return false;

      const td = $(cellEl);
      const rSpan = Math.max(1, Number(td.attr('rowspan') || '1'));
      const cSpan = Math.max(1, Number(td.attr('colspan') || '1'));

      for (let c = 0; c < cSpan && colIdx + c < totalCols; c++) {
        if (rSpan > 1) spanRemaining[colIdx + c] = rSpan - 1;
      }

      const dayMeta = colToDay.get(colIdx);
      if (dayMeta) {
        // A cell in Schedule1 can occasionally hold stacked inner lecture anchors; parse each LinkButton3
        const links = td.find('a[id$="_LinkButton3"]');
        const timeTextFallback = clean(td.find('span[id$="_Label7"]').first().text());

        links.each((___, linkEl) => {
          const link3 = $(linkEl);
          const block = link3.closest('table, div, td');
          const timeRange =
            clean(block.find('span[id$="_Label7"]').first().text()) || timeTextFallback;
          const { startMins, endMins } = parseTimeRange(timeRange);
          const rawText = clean(link3.text());
          if (!rawText) return;

          const m = rawText.match(/^([A-Za-z0-9]+)\s*\(([^)]+)\)$/);
          const subjectShort = m ? m[1] : rawText;
          const attrTitles = block
            .find('[title]')
            .map((____, el) => sanitizeFacultyName($(el).attr('title') || ''))
            .get()
            .filter((t) => isFullFacultyName(t));
          const candidateFaculties = [
            link3.attr('title'),
            link3.parent().attr('title'),
            block.attr('title'),
            td.attr('title'),
            ...attrTitles,
            m ? m[2] : '',
          ]
            .map((t) => sanitizeFacultyName(clean(t || '')))
            .filter(Boolean);
          const facultyFull =
            candidateFaculties.find((c) => isFullFacultyName(c)) ||
            candidateFaculties[0] ||
            '';
          const batch = clean(block.find('a[id$="_LinkButton1"]').first().text());
          const topic = clean(block.find('a[id$="_LinkButton4"]').first().attr('title') || '');

          slots.push({
            index: slots.length + 1,
            dayIndex: dayMeta.dayIndex,
            dayName: dayMeta.dayName,
            dateLabel: dayMeta.dateLabel,
            subjectShort,
            subjectName: subjectShort,
            timeRange,
            startMins,
            endMins,
            lectureType: batch ? `Lab (${batch})` : 'Theory',
            faculty: facultyFull,
            room: '',
            topic: topic && topic !== '.' ? topic : undefined,
          });
        });
      }

      colIdx += cSpan;
    });

    while (colIdx < totalCols) {
      if (spanRemaining[colIdx] > 0) spanRemaining[colIdx] -= 1;
      colIdx += 1;
    }
  });

  return slots;
}

export function parseDailyTimeTableVerified(
  html: string,
  dayIndex: number,
  dayName: string,
  expectedIsoDate?: string,
): { slots: RoutineSlot[]; mismatch: boolean } {
  const $ = cheerio.load(html);
  if (expectedIsoDate) {
    const inputVal = clean(
      $('input[name="ctl00$ContentPlaceHolder1$txtTimeTableDate"]').attr('value') || '',
    );
    const inputIso = parseFlexibleDateToIso(inputVal);
    if (inputIso && inputIso !== expectedIsoDate) {
      return { slots: [], mismatch: true };
    }
  }

  const slots: RoutineSlot[] = [];

  $('#ctl00_ContentPlaceHolder1_dlTimeTable tr').each((_, tr) => {
    const one = clean($(tr).find('td.one').text());
    const twoText = clean($(tr).find('td.two').text());
    const two = twoText.split(/\s+/)[0] || '';
    const twoTitle = clean($(tr).find('td.two').attr('title') || $(tr).find('td.two [title]').attr('title') || '');
    const three = clean($(tr).find('td.three').text());
    const four = clean($(tr).find('td.four').text());
    const fourTitle = clean($(tr).find('td.four').attr('title') || $(tr).find('td.four [title]').attr('title') || '');
    const five = clean($(tr).find('td.five').text());
    if (!one || !two) return;

    const typeMatch = three.match(/\(([^)]+(?:\([^)]*\))?)\)\s*$/);
    const lectureType = typeMatch ? typeMatch[1].trim() : 'T';
    const { startMins, endMins } = parseTimeRange(three);
    const facultyFromText = sanitizeFacultyName(clean(four.split('-')[0] || four));
    const cleanFourTitle = sanitizeFacultyName(fourTitle);
    const faculty =
      cleanFourTitle &&
      isFullFacultyName(cleanFourTitle) &&
      (!isFullFacultyName(facultyFromText) || cleanFourTitle.length > facultyFromText.length)
        ? cleanFourTitle
        : facultyFromText;
    const rawRoom = clean(five || (four.includes('-') ? four.split('-').slice(1).join('-') : ''));
    const room = /^(?:-|n\/a|tba|nil|null)$/i.test(rawRoom) ? '' : rawRoom;

    slots.push({
      index: Number(one) || slots.length + 1,
      dayIndex,
      dayName,
      subjectShort: two,
      subjectName: twoTitle.length > two.length ? twoTitle : two,
      timeRange: three.replace(/\s*-\s*\(.*$/, '').trim(),
      startMins,
      endMins,
      lectureType,
      faculty,
      room,
    });
  });

  return { slots, mismatch: false };
}

export function parseDailyTimeTable(html: string, dayIndex: number, dayName: string): RoutineSlot[] {
  return parseDailyTimeTableVerified(html, dayIndex, dayName).slots;
}

/**
 * Extracts subject -> full faculty mappings from general ERP summary/legend tables
 * (e.g., StudentMasterTimeTable legend rows or course/faculty tables).
 */
export function extractFacultyMapFromHtml(html: string): Record<string, string> {
  const $ = cheerio.load(html);
  const out: Record<string, string> = {};
  const honorificRe = /^(?:dr|prof|mr|mrs|ms|miss|er)\.?\s+[a-z]/i;

  $('table tr').each((_, tr) => {
    const cells = $(tr).children('td');
    if (cells.length < 2 || cells.length > 8) return;
    const texts = cells.map((__, td) => clean($(td).text())).get().filter(Boolean);
    if (texts.length < 2) return;

    const facText = texts.find((t) => honorificRe.test(t) && isFullFacultyName(t));
    if (!facText) return;

    const formattedFac = formatFacultyDisplayName(facText);
    for (const cellText of texts) {
      if (cellText === facText) continue;
      if (/^\d{1,3}$/.test(cellText)) continue;
      if (cellText.length <= 80) {
        const key = cellText.toUpperCase();
        if (isBetterFacultyName(formattedFac, out[key])) {
          out[key] = formattedFac;
        }
        const m = cellText.match(/^([A-Za-z0-9-]+)\s*\(\s*([^)]+)\s*\)$/);
        if (m) {
          const shortKey = m[1].toUpperCase();
          const courseKey = m[2].toUpperCase();
          if (isBetterFacultyName(formattedFac, out[shortKey])) {
            out[shortKey] = formattedFac;
          }
          if (isBetterFacultyName(formattedFac, out[courseKey])) {
            out[courseKey] = formattedFac;
          }
        }
      }
    }
  });

  return out;
}

/**
 * Extracts full faculty names from the `StudentHome.aspx` sidebar `Faculties` avatars/tooltips,
 * which follow the format: `"DR. SALONI MANHAS - FAI ( MCA110426 ),MMP ( MMP2025 )"`.
 * Returns a map keyed by both `shortCode.toUpperCase()` and `courseCode.toUpperCase()`.
 */
export function extractAcademicSidebarFaculties(html: string): Record<string, string> {
  const $ = cheerio.load(html);
  const out: Record<string, string> = {};
  const entryRe = /^(.+?)\s*[-–—]\s*(.+\([^)]+\).*)$/;
  const subPairRe = /([A-Za-z0-9-]+)\s*\(\s*([^)]+?)\s*\)/g;
  const docHrefRe = /\.(?:pdf|docx?|pptx?|zip)(?:[?#]|$)|download/i;

  const isExcludedNode = (node: ReturnType<typeof $>): boolean => {
    if (
      node.closest(
        '.stdnt-sub-cols, [id*="econtent" i], [class*="econtent" i], [id*="assign" i], [class*="assign" i], [id*="document" i], [class*="document" i]',
      ).length > 0
    ) {
      return true;
    }
    const anchor = node.is('a') ? node : node.closest('a');
    if (anchor.length > 0 && docHrefRe.test(anchor.attr('href') || '')) {
      return true;
    }
    return false;
  };

  const absorbCandidate = (raw: string | undefined) => {
    if (!raw) return;
    const cleaned = clean(raw);
    if (!cleaned || cleaned.length > 320 || !cleaned.includes('(')) return;
    const m = cleaned.match(entryRe);
    if (!m) return;
    const facSanitized = sanitizeFacultyName(m[1]);
    if (!facSanitized || !isFullFacultyName(facSanitized)) return;
    const formattedFac = formatFacultyDisplayName(facSanitized);

    const pairs = Array.from(m[2].matchAll(subPairRe));
    for (const pair of pairs) {
      const shortKey = clean(pair[1]).toUpperCase();
      const courseKey = clean(pair[2]).toUpperCase();
      if (shortKey && isBetterFacultyName(formattedFac, out[shortKey])) {
        out[shortKey] = formattedFac;
      }
      if (courseKey && isBetterFacultyName(formattedFac, out[courseKey])) {
        out[courseKey] = formattedFac;
      }
    }
  };

  const tooltipSelector =
    '[title], [data-original-title], [data-bs-original-title], [aria-label], img[alt]';

  // Pass 1: prioritize tooltips inside explicit faculty sidebar containers
  const facultyContainers = $('[id*="facult" i], [class*="facult" i]');
  facultyContainers.find(tooltipSelector).add(facultyContainers.filter(tooltipSelector)).each((_, el) => {
    const node = $(el);
    if (isExcludedNode(node)) return;
    absorbCandidate(node.attr('title'));
    absorbCandidate(node.attr('data-original-title'));
    absorbCandidate(node.attr('data-bs-original-title'));
    absorbCandidate(node.attr('aria-label'));
    absorbCandidate(node.attr('alt'));
  });

  // Pass 2: fallback to avatar/link/badge tooltips elsewhere (strictly excluding cards/assignments/e-content/downloads)
  $('img[title], img[data-original-title], img[data-bs-original-title], img[alt], a[title], a[data-original-title], a[data-bs-original-title], span[title], span[data-original-title], span[data-bs-original-title]').each(
    (_, el) => {
      const node = $(el);
      if (isExcludedNode(node)) return;
      absorbCandidate(node.attr('title'));
      absorbCandidate(node.attr('data-original-title'));
      absorbCandidate(node.attr('data-bs-original-title'));
      absorbCandidate(node.attr('aria-label'));
      absorbCandidate(node.attr('alt'));
    },
  );

  return out;
}

export function parseProfile(html: string): {
  profile: ProfileDetails;
  studentId: string;
  rollNo: string;
  enrollmentNo: string;
  fullName: string;
  program: string;
  semester: string;
  academicYear: string;
} {
  const $ = cheerio.load(html);
  const g = (id: string) => clean($(`#ctl00_ContentPlaceHolder1_${id}`).text());

  const fullName = g('lblFullName') || clean(`${g('lblFirstName')} ${g('lblLastName')}`);
  const studentId = g('lblStudentid');
  const rollNo = g('lblRollNo');
  const enrollmentNo = g('lblEnrollmentNo');
  const program = g('lblStream');
  const semester = g('lblAdmissionSemester');
  const academicYear = g('lblAcademicYear');

  const academic: Record<string, string> = {};
  const personal: Record<string, string> = {};
  const contact: Record<string, string> = {};

  // Build dynamic Label -> Value map from ASP.NET form/table markup so we never trust misaligned IDs alone
  const domPairs = new Map<string, string>();
  $('label, th, td.lbl, .control-label').each((_, el) => {
    const labelText = clean($(el).text()).replace(/:$/, '').toLowerCase();
    if (!labelText || labelText.length > 48) return;
    const siblingVal =
      clean($(el).next().text()) ||
      clean($(el).parent().find('span, p, .form-control-static').first().text());
    if (siblingVal && siblingVal !== labelText) {
      domPairs.set(labelText, siblingVal);
    }
  });

  const pickValidPct = (raw: string): string => {
    const cleaned = raw.replace(/%/g, '').trim();
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(cleaned)) return '';
    const num = Number(cleaned);
    return num > 0 && num <= 100 ? `${num}%` : '';
  };

  const isBogusBoard = (raw: string): boolean =>
    !raw ||
    /^(offline|online|n\/a|-+|\d+)$/i.test(raw.trim()) ||
    /\d{1,2}:\d{2}\s*(AM|PM)/i.test(raw);

  const addIf = (obj: Record<string, string>, label: string, val: string) => {
    const v = val.trim();
    if (!v || v === '-' || v === 'N/A' || /^offline$/i.test(v)) return;
    if (/\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}:\d{2}/.test(v)) return;
    obj[label] = v;
  };

  addIf(academic, 'Program / Stream', program);
  addIf(academic, 'Student ID', studentId);
  addIf(academic, 'Roll Number', rollNo);
  addIf(academic, 'Enrollment No', enrollmentNo);
  addIf(academic, 'Academic Year', academicYear);
  addIf(academic, 'Semester', semester);
  addIf(academic, 'Base Exam', g('lblBaseExam'));

  const board10Raw = g('lbl10Board') || domPairs.get('10th board') || '';
  const pct10 = pickValidPct(g('lbl10ThPercentage') || g('lbl10ThPer') || g('lbl10Percentage'));
  if (!isBogusBoard(board10Raw) || pct10) {
    addIf(
      academic,
      '10th Board',
      [!isBogusBoard(board10Raw) ? board10Raw : '', pct10 ? `(${pct10})` : ''].filter(Boolean).join(' '),
    );
  }

  const board12Raw = g('lbl12Board') || domPairs.get('12th board') || '';
  const pct12 = pickValidPct(g('lbl12ThPercentage') || g('lbl12ThPer') || g('lbl12Percentage'));
  if (!isBogusBoard(board12Raw) || pct12) {
    addIf(
      academic,
      '12th Board',
      [!isBogusBoard(board12Raw) ? board12Raw : '', pct12 ? `(${pct12})` : ''].filter(Boolean).join(' '),
    );
  }

  addIf(personal, 'Full Name', fullName);
  addIf(personal, "Father's Name", g('lblFatherName'));
  addIf(personal, 'Gender', g('lblGender'));
  addIf(personal, 'Birth Date', g('lblBirthDate'));
  addIf(personal, 'Blood Group', g('lblBloodGroup'));
  addIf(personal, 'Category', g('lblCastCategory'));
  addIf(personal, 'Admission Quota', g('lblAdmissionQuota'));

  addIf(contact, 'Student Mobile', g('lblStudentMobileNo'));
  addIf(contact, 'Student Email', g('lblStudentEmail'));
  addIf(contact, "Father's Mobile", g('lblFatherMobileNo'));
  addIf(contact, "Mother's Mobile", g('lblMotherMobileNo'));
  addIf(contact, 'Parent Email', g('lblParentEmail'));
  addIf(contact, 'Present City', clean(`${g('lblPresentCity')}, ${g('lblPresentState')}`).replace(/^,\s*|,\s*$/g, ''));
  addIf(contact, 'Permanent City', clean(`${g('lblPerCity')}, ${g('lblPerState')}`).replace(/^,\s*|,\s*$/g, ''));

  return {
    profile: { academic, personal, contact },
    studentId,
    rollNo,
    enrollmentNo,
    fullName,
    program,
    semester,
    academicYear,
  };
}

export function parseFeesPending(html: string): FeeItem[] {
  const $ = cheerio.load(html);
  const items: FeeItem[] = [];
  $('#ctl00_ContentPlaceHolder1_divPending table.tble-design tr').slice(1).each((idx, tr) => {
    const academicYear = clean($(tr).find('span[id$="_lblAcademicYear"]').text());
    const semester = clean($(tr).find('span[id$="_lblSemesterID"]').text());
    const feeType = clean($(tr).find('span[id$="_lblFeeType"]').text());
    const amount = parseNumber(clean($(tr).find('span[id$="_lblAmount"]').text()));
    if (!feeType && !amount) return;
    items.push({
      id: `pending-${idx}`,
      academicYear,
      semester: semester ? `Sem ${semester}` : '',
      feeType,
      amount,
      status: 'pending',
    });
  });
  return items;
}

export function parseFeesPaid(html: string): FeeItem[] {
  const $ = cheerio.load(html);
  const items: FeeItem[] = [];
  $('#ctl00_ContentPlaceHolder1_divPaid table.tble-design tr').slice(1).each((idx, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 5) return;
    const academicYear = clean(tds.eq(0).text());
    const receiptDate = clean(tds.eq(1).text());
    const semester = clean(tds.eq(2).text());
    const feeType = clean(tds.eq(3).text());
    const amount = parseNumber(clean(tds.eq(4).text()));
    if (!feeType && !amount) return;
    items.push({
      id: `paid-${idx}`,
      academicYear,
      semester,
      receiptDate,
      feeType,
      amount,
      status: 'paid',
    });
  });
  return items;
}

export interface ResultSemesterTab {
  semester: string;
  eventTarget: string;
  eventArg: string;
  isActive: boolean;
}

/**
 * Extracts semester tab postback targets from `StudentResult.aspx`
 * (e.g. `__doPostBack('ctl00$ContentPlaceHolder1$rpSem$ctl00$btnSem', '')`).
 */
export function extractResultSemesterTabs(html: string): ResultSemesterTab[] {
  const $ = cheerio.load(html);
  const tabs: ResultSemesterTab[] = [];
  const seen = new Set<string>();

  $(
    '#ctl00_ContentPlaceHolder1_UpdatePanel2 ul.nav-tabs li a, ul.nav-tabs li a[id*="btnSem" i], a[id*="rpSem"][id*="btnSem" i]',
  ).each((_, el) => {
    const a = $(el);
    const label = clean(a.text());
    const href = a.attr('href') || '';
    const postback = href.match(/__doPostBack\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]*)['"]\s*\)/);
    if (!postback) return;
    const eventTarget = postback[1];
    const eventArg = postback[2] || '';
    if (seen.has(eventTarget)) return;
    seen.add(eventTarget);
    const li = a.closest('li');
    const isActive = li.hasClass('active') || a.hasClass('active');
    tabs.push({
      semester: normalizeSemesterLabel(label) || label || `Sem ${tabs.length + 1}`,
      eventTarget,
      eventArg,
      isActive,
    });
  });

  return tabs;
}

export interface FinalResultTarget {
  semester: string;
  kind: 'postback' | 'select';
  target: string;
  value: string;
  isActive: boolean;
}

/**
 * Extracts semester tabs/dropdown postback targets from `FinalResult.aspx`
 * so previous semesters' provisional results are also retrieved on sync.
 */
export function extractFinalResultPostbackTargets(html: string): FinalResultTarget[] {
  const $ = cheerio.load(html);
  const targets: FinalResultTarget[] = [];
  const seen = new Set<string>();

  $('ul.nav-tabs li a[href*="__doPostBack"], a[id*="btnSem" i][href*="__doPostBack"]').each(
    (_, el) => {
      const a = $(el);
      const label = clean(a.text());
      const href = a.attr('href') || '';
      const pb = href.match(/__doPostBack\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]*)['"]\s*\)/);
      if (!pb) return;
      const key = `pb:${pb[1]}:${pb[2]}`;
      if (seen.has(key)) return;
      seen.add(key);
      targets.push({
        semester: normalizeSemesterLabel(label) || label || `Sem ${targets.length + 1}`,
        kind: 'postback',
        target: pb[1],
        value: pb[2] || '',
        isActive: a.closest('li').hasClass('active') || a.hasClass('active'),
      });
    },
  );

  $('select[id*="ddlSem" i], select[id*="Semester" i]').each((_, sel) => {
    const selectEl = $(sel);
    const name = selectEl.attr('name') || '';
    if (!name) return;
    selectEl.find('option').each((__, opt) => {
      const val = $(opt).attr('value') ?? '';
      const text = clean($(opt).text());
      if (!val || val === '0' || /^select/i.test(text)) return;
      const key = `sel:${name}:${val}`;
      if (seen.has(key)) return;
      seen.add(key);
      targets.push({
        semester: normalizeSemesterLabel(text || val) || text || val,
        kind: 'select',
        target: name,
        value: val,
        isActive: $(opt).attr('selected') !== undefined,
      });
    });
  });

  return targets;
}

export function parseResults(html: string): ExamResultGroup[] {
  const $ = cheerio.load(html);
  const rawSem = clean($('#ctl00_ContentPlaceHolder1_UpdatePanel2 ul.nav-tabs li.active a').text());
  const activeSem = normalizeSemesterLabel(rawSem) || rawSem || 'Sem 1';
  const groups: ExamResultGroup[] = [];

  $('#ctl00_ContentPlaceHolder1_divExamTypes .accordion').each((_, acc) => {
    const examType = clean($(acc).find('span[id$="_lblExamType"]').text());
    if (!examType) return;

    const subjects: ExamSubjectScore[] = [];
    $(acc).find('table.tble-design tr').slice(1).each((__, tr) => {
      const subjEl = $(tr).find('span[id$="_lblSubject"]');
      const shortCode = clean(subjEl.text());
      if (!shortCode) return;
      const fullName = clean(subjEl.attr('title') || shortCode);
      const subjectCode = clean($(tr).find('span[id$="_lblGTUSubjectCode"]').text());
      const totalMarks = parseNumber(clean($(tr).find('span[id$="_lblTotalMarks"]').text()));
      const obtainedMarks = parseNumber(clean($(tr).find('span[id$="_lblMarks"]').text()));
      const status = clean($(tr).find('span[id$="_lblStatus"]').text());
      const isAbsent = $(tr).find('input[id$="_hdlfldIsAbsent"]').val() === 'Y';

      subjects.push({
        shortCode,
        subjectCode,
        fullName,
        totalMarks,
        obtainedMarks,
        status: status === '-' ? '' : status,
        isAbsent,
      });
    });

    if (subjects.length) {
      groups.push({
        semester: activeSem,
        examType,
        subjects,
      });
    }
  });

  return groups;
}

/**
 * Parses `FinalResult.aspx` (Provisional Final Result / ReportViewer tables).
 * Gracefully returns an empty array if the university has not published provisional grades yet.
 */
export function parseFinalResultPage(html: string): FinalProvisionalResult[] {
  if (!html) return [];
  const $ = cheerio.load(html);
  const results: FinalProvisionalResult[] = [];

  const rawSemHeading = clean(
    $(
      '#ctl00_ContentPlaceHolder1_lblSemester, #ctl00_ContentPlaceHolder1_ddlSemester option:selected, .nav-tabs li.active a',
    )
      .first()
      .text(),
  );
  const semHeading = normalizeSemesterLabel(rawSemHeading) || rawSemHeading || 'Latest Semester';
  const examSession = clean(
    $(
      '#ctl00_ContentPlaceHolder1_lblExamName, #ctl00_ContentPlaceHolder1_lblSession, #ctl00_ContentPlaceHolder1_lblAcademicYear',
    )
      .first()
      .text(),
  );
  const sgpa = clean(
    $('#ctl00_ContentPlaceHolder1_lblSGPA, #ctl00_ContentPlaceHolder1_lblSPI').first().text(),
  );
  const cgpa = clean(
    $('#ctl00_ContentPlaceHolder1_lblCGPA, #ctl00_ContentPlaceHolder1_lblCPI').first().text(),
  );
  const overallStatus = clean(
    $('#ctl00_ContentPlaceHolder1_lblResultStatus, #ctl00_ContentPlaceHolder1_lblStatus')
      .first()
      .text(),
  );

  const subjects: FinalResultSubject[] = [];
  const seen = new Set<string>();

  $('table.tble-design tr, table[id*="grd" i] tr, table[id*="gv" i] tr, #ReportViewer1 table tr').each(
    (_, tr) => {
      const tds = $(tr).children('td');
      if (tds.length < 3 || $(tr).find('th').length > 0) return;
      const texts = tds.map((__, td) => clean($(td).text())).get();
      const joined = texts.join(' ');
      if (/subject\s*code|sr\.?\s*no|total\s*credits|copyright/i.test(joined)) return;

      const gradeCandidate = texts.find((t) =>
        /^(?:O|A\+|A|B\+|B|C\+|C|D|E|F|P|AB|PASS|FAIL|S|U)$/i.test(t),
      );
      const codeCandidate = texts.find((t) => /^[A-Z]{2,6}[- ]?\d{2,4}[A-Z]?$/i.test(t));
      if (!gradeCandidate && !codeCandidate) return;

      const subjectCode = codeCandidate || texts[0] || '';
      const subjectName =
        texts.find(
          (t) =>
            t.length >= 4 &&
            t !== subjectCode &&
            t !== gradeCandidate &&
            !/^\d+(\.\d+)?$/.test(t) &&
            !/^(pass|fail|clear|reappear)$/i.test(t),
        ) || subjectCode;
      if (!subjectName) return;

      const creditStr = texts.find(
        (t) => /^\d(\.\d)?$/.test(t) && Number(t) >= 0.5 && Number(t) <= 8,
      );
      const statusCell = texts.find((t) => /^(pass|fail|clear|reappear|absent|ab)$/i.test(t));
      const dedupeKey = `${subjectCode}|${subjectName}`.toLowerCase();
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);

      subjects.push({
        subjectCode: subjectCode || 'SUB',
        subjectName,
        ...(creditStr ? { credits: Number(creditStr) } : {}),
        grade: (gradeCandidate || statusCell || '—').toUpperCase(),
        ...(statusCell ? { status: statusCell } : {}),
      });
    },
  );

  if (subjects.length > 0 || sgpa || cgpa) {
    results.push({
      semester: semHeading,
      ...(examSession ? { examSession } : {}),
      ...(sgpa ? { sgpa } : {}),
      ...(cgpa ? { cgpa } : {}),
      ...(overallStatus ? { status: overallStatus } : {}),
      subjects,
    });
  }

  return results;
}

export function parseExamDatesheet(html: string): ExamDateItem[] {
  const $ = cheerio.load(html);
  const items: ExamDateItem[] = [];

  $('#ctl00_ContentPlaceHolder1_divExamResultSubject table tr').slice(1).each((_, tr) => {
    const subjectShort = clean($(tr).find('span[id$="_lblSubject"]').text());
    const subjectCode = clean($(tr).find('span[id$="_lblSubjectCode"]').text());
    const dateStr = clean($(tr).find('span[id$="_lblDateOfExam"]').text());
    const fromTime = clean($(tr).find('span[id$="_lblFromTime"]').text());
    const toTime = clean($(tr).find('span[id$="_lblToTime"]').text()).replace(/^:\s*/, '');
    const location = clean($(tr).find('span[id$="_lblLocation"]').text()) || 'TBA';
    const blockNo = clean($(tr).find('span[id$="_lblBlockNo"]').text());
    const examType = clean($(tr).find('span[id$="_Label1"]').text()) || 'FINAL EXAM';
    if (!subjectShort) return;

    items.push({
      subjectShort,
      subjectCode,
      subjectName: subjectShort,
      dateStr,
      isoDate: parseFlexibleDateToIso(dateStr),
      fromTime,
      toTime,
      location,
      blockNo,
      examType,
    });
  });

  return items;
}

export function parseAcademicHome(
  html: string,
): AcademicHubData & { sidebarFaculties: Record<string, string> } {
  const $ = cheerio.load(html);
  const totalAssignments = parseNumber(clean($('#ctl00_ContentPlaceHolder1_TootalAssign').text()));
  const submittedAssignments = parseNumber(clean($('#ctl00_ContentPlaceHolder1_TootalAssignDon').text()));

  const semHeaderRe = /\bsem(?:ester)?\.?\s*[-:]?\s*(\d{1,2}|viii|vii|vi|iv|iii|ii|ix|x|v|i)\b/i;
  const subPairRe = /([A-Za-z0-9-]+)\s*\(\s*([^)]+?)\s*\)/g;
  const extractSemFromText = (raw: string): string | undefined => {
    const match = clean(raw).match(semHeaderRe);
    if (!match) return undefined;
    const norm = normalizeSemesterLabel(`Sem ${match[1]}`);
    return norm || undefined;
  };

  // Build exact subject -> semester map from the left sidebar collapsible semester groups
  const sidebarSemByCode = new Map<string, string>();
  const registerPairsFromContainer = (container: ReturnType<typeof $>, sem: string) => {
    if (!container.length || container.find('.stdnt-sub-cols').length > 0) return;
    container.find('a, li, span, div').each((_, itemEl) => {
      const node = $(itemEl);
      if (node.children('ul, ol, table, section, div').length > 0) return;
      const text = clean(node.text());
      if (!text || text.length > 120 || !text.includes('(')) return;
      for (const pair of text.matchAll(subPairRe)) {
        const shortKey = clean(pair[1]).toUpperCase();
        const courseKey = clean(pair[2]).toUpperCase();
        if (courseKey && !sidebarSemByCode.has(courseKey)) {
          sidebarSemByCode.set(courseKey, sem);
        }
        if (shortKey && !sidebarSemByCode.has(shortKey)) {
          sidebarSemByCode.set(shortKey, sem);
        }
      }
    });
  };

  $('a, button, summary, h1, h2, h3, h4, h5, h6, .panel-title, .panel-heading, .accordion-header, li > span, li > div').each(
    (_, triggerEl) => {
      const trigger = $(triggerEl);
      if (trigger.find('.stdnt-sub-cols, a[id$="_aTagSubjectSyllabus"]').length > 0) return;
      if (trigger.children('ul, ol, section, table').length > 0) return;
      const triggerText = clean(trigger.text());
      if (!triggerText || triggerText.length > 60) return;
      const sem = extractSemFromText(triggerText);
      if (!sem) return;

      // 1. Explicit collapse/tab target via href="#..." / data-target="#..." / data-bs-target="#..."
      const rawTarget =
        trigger.attr('href') ||
        trigger.attr('data-bs-target') ||
        trigger.attr('data-target') ||
        '';
      if (rawTarget.startsWith('#') && rawTarget.length > 1) {
        const targetId = rawTarget.slice(1);
        const targetEl = $('[id]')
          .filter((_, el) => $(el).attr('id') === targetId)
          .first();
        if (targetEl.length && targetEl.find('.stdnt-sub-cols').length === 0) {
          registerPairsFromContainer(targetEl, sem);
          return;
        }
      }

      // 2. Direct sibling list / collapse container
      const nextSibling = trigger.next('ul, ol, .collapse, .panel-collapse, .panel-body, .accordion-collapse, div');
      if (nextSibling.length && nextSibling.find('.stdnt-sub-cols').length === 0 && nextSibling.text().includes('(')) {
        registerPairsFromContainer(nextSibling, sem);
        return;
      }

      // 3. Enclosing li / panel / accordion-item / details wrapper
      const wrapper = trigger.closest('li, .panel, .accordion-item, .card, details');
      if (wrapper.length && wrapper.find('.stdnt-sub-cols').length === 0) {
        const nested = wrapper.find('> ul, > ol, > .collapse, > .panel-collapse, > .panel-body, > .accordion-collapse, > .accordion-body');
        registerPairsFromContainer(nested.length ? nested : wrapper, sem);
      }
    },
  );

  // Extract authoritative full faculty names from sidebar Faculties avatars/tooltips
  const sidebarFaculties = extractAcademicSidebarFaculties(html);

  const subjects: AcademicSubjectHub[] = [];
  $('.stdnt-sub-cols > .well').each((_, node) => {
    const el = $(node);
    const anchor = el.find('a[id$="_aTagSubjectSyllabus"]');
    if (!anchor.length) return;
    const fullName = clean(anchor.find('span').text());
    const headerClone = anchor.clone();
    headerClone.find('span, i').remove();
    const codePart = clean(headerClone.text());
    const m = codePart.match(/^([A-Za-z0-9-]+)\s*\(\s*([^)]+)\s*\)$/);
    const shortCode = m ? m[1] : codePart;
    const courseCode = m ? m[2] : codePart;

    const weeklyDays = clean(el.find('h3.txt-blue').text());

    let syllabusPct = 0;
    const pctCandidates = el
      .find('h3.txt-green, h3.txt-orange, h3.txt-red, h3.txt-yellow, h3[class*="txt-"]')
      .not('.txt-blue');
    pctCandidates.each((__, pEl) => {
      const mPct = clean($(pEl).text()).match(/(\d+(?:\.\d+)?)\s*%/);
      if (mPct) {
        syllabusPct = Math.min(100, Math.max(0, Number(mPct[1])));
        return false;
      }
    });

    if (syllabusPct === 0) {
      el.find('h1, h2, h3, h4, h5, h6, p, td, li, span, small, strong, b, div')
        .not('.txt-blue')
        .each((__, pEl) => {
          const txt = clean($(pEl).text());
          if (!txt || txt.length > 80) return;
          const mPct = txt.match(/(\d+(?:\.\d+)?)\s*%/);
          if (mPct) {
            syllabusPct = Math.min(100, Math.max(0, Number(mPct[1])));
            return false;
          }
        });
    }

    if (syllabusPct === 0) {
      const cardClone = el.clone();
      cardClone.find('a[id$="_aTagSubjectSyllabus"], h3.txt-blue').remove();
      const cardTextMatch = clean(cardClone.text()).match(/(\d+(?:\.\d+)?)\s*%/);
      if (cardTextMatch) {
        syllabusPct = Math.min(100, Math.max(0, Number(cardTextMatch[1])));
      }
    }

    if (syllabusPct === 0) {
      el.find('[aria-valuenow], [data-percent], [data-progress], [data-value], [style*="width"], .progress-bar').each(
        (__, pEl) => {
          const attrVal =
            $(pEl).attr('aria-valuenow') ??
            $(pEl).attr('data-percent') ??
            $(pEl).attr('data-progress') ??
            $(pEl).attr('data-value');
          if (attrVal && /^\d+(?:\.\d+)?$/.test(attrVal.trim())) {
            syllabusPct = Math.min(100, Math.max(0, Number(attrVal.trim())));
            return false;
          }
          const styleAttr = $(pEl).attr('style') || '';
          const widthMatch = styleAttr.match(/width\s*:\s*(\d+(?:\.\d+)?)\s*%/i);
          if (widthMatch) {
            syllabusPct = Math.min(100, Math.max(0, Number(widthMatch[1])));
            return false;
          }
        },
      );
    }

    const href = anchor.attr('href') || '#';

    const honorificOrLabelRe = /^(?:dr|prof|mr|mrs|ms|miss|er)\.?\s+[a-z]{2,}/i;
    let faculty = '';
    el.find('[id*="faculty" i], [id*="teacher" i], [class*="faculty" i], [class*="teacher" i], p, span, small').each(
      (__, fEl) => {
        const raw = clean($(fEl).text());
        if (!raw || raw === fullName || raw === shortCode || raw === courseCode || raw === weeklyDays) return;
        const explicitLabel = raw.match(/^(?:faculty|teacher|instructor)\s*[:\-]\s*(.+)$/i);
        const cand = sanitizeFacultyName(explicitLabel ? explicitLabel[1] : raw);
        if (!cand || !isFullFacultyName(cand)) return;
        const hasFacAttr = /faculty|teacher/i.test(`${$(fEl).attr('id') || ''} ${$(fEl).attr('class') || ''}`);
        if (explicitLabel || hasFacAttr || honorificOrLabelRe.test(cand)) {
          faculty = formatFacultyDisplayName(cand);
          return false;
        }
      },
    );

    const shortKey = shortCode.trim().toUpperCase();
    const courseKey = courseCode.trim().toUpperCase();
    const sidebarFac = sidebarFaculties[courseKey] || sidebarFaculties[shortKey] || '';
    if (sidebarFac && isBetterFacultyName(sidebarFac, faculty)) {
      faculty = sidebarFac;
    }

    const cardSemester = sidebarSemByCode.get(courseKey) ?? sidebarSemByCode.get(shortKey);
    subjects.push({
      shortCode,
      courseCode,
      fullName: fullName || shortCode,
      weeklyDays,
      syllabusPct,
      detailUrl: safePortalHref(href, 'https://student.cgc.ac.in/AcademicDash/StudentUI/') || '#',
      ...(faculty ? { faculty } : {}),
      ...(cardSemester ? { semester: cardSemester } : {}),
    });
  });

  return {
    totalAssignments,
    submittedAssignments,
    subjects,
    recentContent: [],
    assignments: [],
    syllabi: [],
    labManuals: [],
    teachingSchemes: [],
    sidebarFaculties,
  };
}

/**
 * Parses `Econtent.aspx` document archive rows (`grdDocumentGroup`).
 */
export function parseEcontentPage(html: string): EContentItem[] {
  const $ = cheerio.load(html);
  const items: EContentItem[] = [];

  $('#ctl00_ContentPlaceHolder1_grdDocumentGroup tr, table.tble-design tr')
    .slice(1)
    .each((_, tr) => {
      const tds = $(tr).find('td');
      if (tds.length < 3) return;
      const texts = tds.map((__, td) => clean($(td).text())).get();
      const link = $(tr).find('a[href]').attr('href') || '';
      const subject = texts[0] || '';
      const title = texts[1] || texts[2] || '';
      const docType = texts.find((t) => /ppt|pdf|doc|note|manual|syllabus/i.test(t)) || 'Material';
      const date = texts.find((t) => /\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+[A-Za-z]{3}/i.test(t)) || '';
      if (!title) return;
      items.push({
        subject,
        title,
        docType,
        date,
        downloadUrl: safePortalHref(link, 'https://student.cgc.ac.in/') || '#',
      });
    });

  return items;
}

/**
 * Parses per-subject `StudentSubjectDetails.aspx?MyPara=...` tabs:
 * `#econtent` (PPT/PDF/DOC notes), `#assign` (assignments with dates), and `#syllabus` (units).
 */
export function parseSubjectDetailsPage(
  html: string,
  subjectShort: string,
): {
  notes: EContentItem[];
  assignments: AssignmentItem[];
  syllabi: SyllabusItem[];
  labManuals: LabManualItem[];
  teachingSchemes: TeachingSchemeItem[];
} {
  const $ = cheerio.load(html);
  const notes: EContentItem[] = [];
  const assignments: AssignmentItem[] = [];
  const syllabi: SyllabusItem[] = [];
  const labManuals: LabManualItem[] = [];
  const teachingSchemes: TeachingSchemeItem[] = [];

  // 1. E-Content / Notes tab (#econtent)
  $('#econtent tr, #econtent .well, #econtent .card').each((_, el) => {
    const isRow = el.tagName?.toLowerCase() === 'tr';
    if (isRow && $(el).find('th').length) return;
    const tds = isRow ? $(el).find('td') : null;
    const title = isRow
      ? clean(tds!.eq(1).text() || tds!.eq(0).text())
      : clean($(el).find('h4, h5, strong, .title').first().text());
    if (!title || /^sr\.?\s*no$/i.test(title)) return;

    const rawText = clean($(el).text());
    const dateMatch = rawText.match(/\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\b/);
    const extMatch = rawText.match(/\b(PDF|PPTX?|DOCX?|XLSX?|TXT)\b/i);
    const link = $(el).find('a[href]').attr('href') || '';

    notes.push({
      subject: subjectShort,
      title,
      docType: extMatch ? extMatch[1].toUpperCase() : 'Notes',
      date: dateMatch ? dateMatch[1] : '',
      downloadUrl: safePortalHref(link, 'https://student.cgc.ac.in/AcademicDash/StudentUI/') || '#',
    });
  });

  // 2. Assignments tab (#assign)
  const assignMetaLineRe =
    /^(?:assign(?:ed)?\s*(?:dt|date)|sub(?:mission)?\s*(?:dt|date)|due\s*(?:dt|date)|faculty\s*name|marks?|obt(?:ained)?|total|max(?:imum)?|days?\s*to\s*go|status|download|view|sr\.?\s*no|upload)\b/i;

  const assignChromeTitleRe =
    /^(?:sr\.?\s*no|remarks?|semester|subject|upload|select\s+file|choose\s+file|action|status)$/i;

  const honorificPersonRe =
    /^(?:dr|mr|ms|mrs|prof|er)\.?\s+[a-z]+(?:\s+[a-z]+){0,3}$/i;

  const normalizeCompare = (raw: string): string =>
    clean(raw)
      .toLowerCase()
      .replace(/\b(?:dr|mr|ms|mrs|prof|er)\.?\s+/g, '')
      .replace(/[-_–—]+/g, ' ')
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const isMetaBoundaryLine = (rawLine: string): boolean => {
    const line = clean(rawLine);
    if (!line) return false;
    if (assignMetaLineRe.test(line)) return true;
    if (/^\d*\s*days?\s*(?:to\s*go|left|remaining)$/i.test(line)) return true;
    if (/^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(line)) return true;
    if (/^\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}$/.test(line)) return true;
    if (
      /^(?:submitted|not\s*submitted|pending|done|completed|evaluated|checked|overdue|late|missing)$/i.test(
        line,
      )
    ) {
      return true;
    }
    return false;
  };

  const isNoiseAssignmentLine = (rawLine: string): boolean => {
    const line = clean(rawLine);
    if (!line) return true;
    if (isMetaBoundaryLine(line)) return true;
    if (/^\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?$/.test(line)) return true;
    if (
      /^(?:marks?|obt(?:ained)?|total\s*marks?|faculty\s*name\.?|assign\s*dt\.?|submission\s*dt\.?)\s*[:\-]?$/i.test(
        line,
      )
    ) {
      return true;
    }
    return false;
  };

  const smartTitleCase = (raw: string, normalizeCommas = false): string => {
    const t = clean(raw);
    if (!t) return '';
    const hasLetters = /[a-z]/i.test(t);
    if (!hasLetters || t !== t.toUpperCase()) return t;
    const spaced = normalizeCommas
      ? t.replace(/(\d),(\d)/g, '$1, $2').replace(/,([^\s])/g, ', $1')
      : t;
    const minor = new Set([
      'a',
      'an',
      'and',
      'as',
      'at',
      'by',
      'for',
      'from',
      'in',
      'of',
      'on',
      'or',
      'the',
      'to',
      'with',
    ]);
    const keepAcronyms: Record<string, string> = {
      AI: 'AI',
      ML: 'ML',
      DL: 'DL',
      DS: 'DS',
      DBMS: 'DBMS',
      SQL: 'SQL',
      OOP: 'OOP',
      OOPS: 'OOPS',
      OS: 'OS',
      CN: 'CN',
      DSA: 'DSA',
      DAA: 'DAA',
      HTML: 'HTML',
      CSS: 'CSS',
      JS: 'JS',
      API: 'API',
      UI: 'UI',
      UX: 'UX',
      IOT: 'IoT',
      ER: 'ER',
      UML: 'UML',
      PDF: 'PDF',
      PPT: 'PPT',
      II: 'II',
      III: 'III',
      IV: 'IV',
      VI: 'VI',
      VII: 'VII',
      VIII: 'VIII',
      IX: 'IX',
      X: 'X',
    };
    return spaced
      .split(/\s+/)
      .map((token, i) => {
        const bare = token.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
        if (!bare || /^\d+$/.test(bare)) return token;
        const upper = bare.toUpperCase();
        if (upper in keepAcronyms) return token.replace(bare, keepAcronyms[upper]);
        const lower = bare.toLowerCase();
        if (i > 0 && minor.has(lower)) return token.replace(bare, lower);
        return token.replace(bare, lower.charAt(0).toUpperCase() + lower.slice(1));
      })
      .join(' ');
  };

  const normalizeAssignmentTitle = (rawTitle: string): string => {
    const t = clean(rawTitle);
    const numMatch = t.match(/^(assignment|experiment|lab)\s*[-#:]?\s*(\d+)$/i);
    if (numMatch) {
      const prefix = numMatch[1].charAt(0).toUpperCase() + numMatch[1].slice(1).toLowerCase();
      return `${prefix} ${numMatch[2]}`;
    }
    return smartTitleCase(t, false);
  };

  const formatAssignmentDescription = (rawDesc: string): string =>
    smartTitleCase(rawDesc, true);

  const extractLines = (node: ReturnType<typeof $>): string[] => {
    const htmlFrag = node.html() || '';
    const withBreaks = htmlFrag
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|h[1-6]|tr)>/gi, '\n');
    const stripped = cheerio.load(withBreaks).text();
    return stripped
      .split(/\r?\n/)
      .map((l) => clean(l))
      .filter(Boolean);
  };

  const cloneWithoutNoiseContainers = (node: ReturnType<typeof $>): ReturnType<typeof $> => {
    const clone = node.clone();
    clone
      .find(
        'button, a, .badge, .label, .status, .modal, [role="dialog"], [class*="status" i], [class*="countdown" i], [class*="days" i]',
      )
      .remove();
    clone.find('div, span, p, small').each((_, child) => {
      const childEl = $(child);
      if (childEl.children('div, p, h1, h2, h3, h4, h5, h6, table').length > 0) return;
      const txt = clean(childEl.text());
      if (/days?\s*(?:to\s*go|left|remaining)/i.test(txt)) {
        childEl.remove();
      }
    });
    return clone;
  };

  const stripDatesAndCountdowns = (s: string) =>
    s
      .replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, ' ')
      .replace(/\b\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}\b/g, ' ')
      .replace(/\b\d+\s*days?\s*(?:to\s*go|left|remaining)\b/gi, ' ');

  const isExcludedAssignNode = (node: ReturnType<typeof $>): boolean => {
    if (
      node.closest(
        '.modal, .modal-dialog, .modal-content, .modal-body, [role="dialog"], thead, tfoot',
      ).length > 0
    ) {
      return true;
    }
    if (node.find('input:not([type="hidden"]), textarea, select').length > 0) {
      return true;
    }
    return false;
  };

  const assignHeaders: string[] = [];
  const headerRow = $('#assign thead tr').first().length
    ? $('#assign thead tr').first()
    : $('#assign tr')
        .filter((_, r) => {
          const rEl = $(r);
          return !isExcludedAssignNode(rEl) && rEl.find('th').length > 0;
        })
        .first();
  if (headerRow.length) {
    headerRow.find('th').each((_, th) => {
      assignHeaders.push(clean($(th).text()).toLowerCase());
    });
  }
  const totalMarksColIdx = assignHeaders.findIndex((h) =>
    /\b(?:max(?:imum)?|total|out\s*of)\b.*\b(?:marks?|score|points?)?\b|\bmm\b/i.test(h),
  );
  const obtainedMarksColIdx = assignHeaders.findIndex(
    (h, i) =>
      i !== totalMarksColIdx &&
      /\b(?:obt(?:ained)?|scored?|marks?|awarded)\b/i.test(h),
  );

  const hasAssignmentFingerprint = (
    node: ReturnType<typeof $>,
    rawText: string,
    dates: string[],
    hasActionLink: boolean,
  ): boolean => {
    if (dates.length > 0) return true;
    if (
      /\b(?:assign(?:ed)?\s*(?:dt|date)|sub(?:mission)?\s*(?:dt|date)|due\s*(?:dt|date)|total\s*marks?|days?\s*to\s*go|obt(?:ained)?\s*[:\-])\b/i.test(
        rawText,
      )
    ) {
      return true;
    }
    if (
      /\b(?:submitted|not\s*submitted|evaluated|overdue)\b/i.test(rawText) &&
      (hasActionLink || node.find('a[href], button').length > 0)
    ) {
      return true;
    }
    return false;
  };

  const extractFacultyFromNode = (
    node: ReturnType<typeof $>,
    nodeLines: string[],
    rawText: string,
  ): string | undefined => {
    // 1. Same-line match on individual lines, then collapsed rawText
    for (const src of [...nodeLines, rawText]) {
      const fm = src.match(
        /\bfaculty\s*(?:name)?\.?\s*[:\-]\s*(.+?)(?=\s*(?:\b(?:marks?|obt(?:ained)?|total|max(?:imum)?|assign(?:ed)?\s*(?:dt|date)|sub(?:mission)?\s*(?:dt|date)|due\s*(?:dt|date)|days?\s*to\s*go|status|download|view)\b|$))/i,
      );
      if (!fm) continue;
      const cleanedFac = sanitizeFacultyName(fm[1]);
      if (cleanedFac) {
        return formatFacultyDisplayName(cleanedFac);
      }
    }

    // 2. Label on line i, value on line i + 1
    for (let i = 0; i < nodeLines.length - 1; i++) {
      if (/^faculty\s*(?:name)?\.?\s*[:\-]?$/i.test(nodeLines[i])) {
        const cleanedFac = sanitizeFacultyName(nodeLines[i + 1]);
        if (cleanedFac) {
          return formatFacultyDisplayName(cleanedFac);
        }
      }
    }

    // 3. Split-tag DOM sibling right after a "Faculty Name" label element
    let siblingFaculty: string | undefined;
    node.find('span, label, strong, b, td, th, dt, div, p').each((_, tagEl) => {
      const tag = $(tagEl);
      if (tag.children('span, div, p, strong, b, table').length > 0) return;
      const lbl = clean(tag.text());
      if (!/^faculty\s*(?:name)?\.?\s*[:\-]?$/i.test(lbl)) return;

      const nextTexts: string[] = [];
      const nextSib = tag.next();
      if (nextSib.length) nextTexts.push(clean(nextSib.text()));
      const parentNext = tag.parent().next();
      if (parentNext.length) nextTexts.push(clean(parentNext.text()));

      for (const candidate of nextTexts) {
        if (!candidate || isMetaBoundaryLine(candidate)) continue;
        const cleanedFac = sanitizeFacultyName(candidate);
        if (cleanedFac) {
          siblingFaculty = formatFacultyDisplayName(cleanedFac);
          return false;
        }
      }
    });

    return siblingFaculty;
  };

  const seenAssignmentKeys = new Set<string>();

  const parseAssignCandidate = (el: (typeof $) extends never ? never : Parameters<typeof $>[0], idx: number, isRow: boolean) => {
    const node = $(el);
    if (isExcludedAssignNode(node)) return;
    if (isRow && node.find('th').length > 0) return;

    const rawText = clean(node.text());
    const nodeLines = extractLines(node);
    const dates =
      rawText.match(
        /\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\b/g,
      ) || [];
    const link = node.find('a[href]').attr('href') || '';
    const hasActionLink = Boolean(link && link !== '#') || node.find('button').length > 0;

    // Mandatory positive assignment fingerprint gate (kills phantom modal/filter cards)
    if (!hasAssignmentFingerprint(node, rawText, dates, hasActionLink)) {
      return;
    }

    // Extract faculty FIRST so description can never match or leak the faculty name
    const faculty = extractFacultyFromNode(node, nodeLines, rawText);
    const facultyNormKey = faculty ? normalizeCompare(faculty) : '';

    const isBadDescription = (
      cand: string,
      normTitle: string,
      normRawTitle: string,
    ): boolean => {
      const trimmed = clean(cand);
      if (!trimmed || !/[A-Za-z]/.test(trimmed)) return true;
      if (isNoiseAssignmentLine(trimmed)) return true;
      if (honorificPersonRe.test(trimmed)) return true;
      const normCand = normalizeCompare(trimmed);
      if (!normCand) return true;
      if (normCand === normTitle || normCand === normRawTitle) return true;
      if (facultyNormKey) {
        if (normCand === facultyNormKey) return true;
        if (
          normCand.length >= 5 &&
          facultyNormKey.length >= 5 &&
          (normCand.includes(facultyNormKey) || facultyNormKey.includes(normCand))
        ) {
          return true;
        }
      }
      return false;
    };

    const tds = isRow ? node.find('td') : null;
    const cleanedNode = isRow ? node : cloneWithoutNoiseContainers(node);

    let rawTitle = '';
    let rawDescription = '';

    if (isRow && tds) {
      const firstCellText = clean(tds.eq(0).text());
      const startsWithSerial = /^\d+\.?$/.test(firstCellText) && tds.length > 1;
      const titleColIdx = startsWithSerial ? 1 : 0;
      const titleCell = tds.eq(titleColIdx);
      const cellLines = extractLines(titleCell);
      for (const line of cellLines) {
        if (isMetaBoundaryLine(line)) break;
        if (!isNoiseAssignmentLine(line)) {
          rawTitle = line;
          break;
        }
      }
      if (!rawTitle) {
        const fallback = clean(titleCell.text());
        if (!isNoiseAssignmentLine(fallback)) rawTitle = fallback;
      }

      if (rawTitle) {
        const normRaw = normalizeCompare(rawTitle);
        const normNorm = normalizeCompare(normalizeAssignmentTitle(rawTitle));
        const tIdx = cellLines.findIndex(
          (l) => l.toLowerCase() === rawTitle.toLowerCase(),
        );
        for (let i = Math.max(0, tIdx + 1); i < cellLines.length; i++) {
          const line = cellLines[i];
          if (isMetaBoundaryLine(line)) break;
          if (!isBadDescription(line, normNorm, normRaw)) {
            rawDescription = line;
            break;
          }
        }
        if (!rawDescription && tds.length > titleColIdx + 1) {
          const maybeDesc = clean(tds.eq(titleColIdx + 1).text());
          if (
            maybeDesc &&
            maybeDesc.length <= 220 &&
            !isBadDescription(maybeDesc, normNorm, normRaw)
          ) {
            rawDescription = maybeDesc;
          }
        }
      }
    } else {
      const orderedLines = extractLines(cleanedNode);
      const firstMetaIdx = orderedLines.findIndex((l) => isMetaBoundaryLine(l));
      const aboveMetaLines =
        firstMetaIdx >= 0 ? orderedLines.slice(0, firstMetaIdx) : orderedLines;

      const headingCandidates = cleanedNode
        .find(
          'h1, h2, h3, h4, h5, .card-header, .card-title, .panel-heading, .box-title, .title, strong, b',
        )
        .toArray();
      for (const hEl of headingCandidates) {
        const hLines = extractLines($(hEl));
        const firstValid = hLines.find(
          (l) => !isNoiseAssignmentLine(l) && /[A-Za-z0-9]/.test(l),
        );
        if (!firstValid) continue;
        // Ensure heading appears before the metadata boundary block
        const posInAll = orderedLines.findIndex(
          (l) => l.toLowerCase() === firstValid.toLowerCase(),
        );
        if (firstMetaIdx >= 0 && posInAll > firstMetaIdx) continue;
        rawTitle = firstValid;
        break;
      }

      if (!rawTitle) {
        rawTitle = aboveMetaLines.find((l) => !isNoiseAssignmentLine(l)) || '';
      }

      if (rawTitle) {
        const normRaw = normalizeCompare(rawTitle);
        const normNorm = normalizeCompare(normalizeAssignmentTitle(rawTitle));
        const titleIdx = orderedLines.findIndex(
          (l) => l.toLowerCase() === rawTitle.toLowerCase(),
        );
        const startIdx = titleIdx >= 0 ? titleIdx + 1 : 0;
        // Hard metadata stop-boundary: never scan past Assign Dt / Faculty Name / Marks / Days To Go
        for (let i = startIdx; i < orderedLines.length; i++) {
          const line = orderedLines[i];
          if (isMetaBoundaryLine(line)) break;
          if (!isBadDescription(line, normNorm, normRaw)) {
            rawDescription = line;
            break;
          }
        }
      }
    }

    const title = normalizeAssignmentTitle(rawTitle);
    if (!title || assignChromeTitleRe.test(title)) return;

    const normTitleKey = normalizeCompare(title);
    const normRawTitleKey = normalizeCompare(rawTitle);
    const formattedDesc = rawDescription ? formatAssignmentDescription(rawDescription) : '';
    const description =
      formattedDesc && !isBadDescription(formattedDesc, normTitleKey, normRawTitleKey)
        ? formattedDesc
        : undefined;

    const assignedDate = dates[0] || '';
    const dueDate = dates[1] || dates[0] || '';
    const dedupKey = `${subjectShort.trim().toLowerCase()}|${normTitleKey}|${assignedDate.toLowerCase()}|${dueDate.toLowerCase()}`;
    if (seenAssignmentKeys.has(dedupKey)) return;
    seenAssignmentKeys.add(dedupKey);

    const submitted =
      /\bsubmitted\b/i.test(rawText) && !/\bnot\s*submitted\b/i.test(rawText)
        ? true
        : /\b(evaluated|checked)\b/i.test(rawText) ||
          (/\b(done|completed)\b/i.test(rawText) && !/\bnot\s*(?:done|completed)\b/i.test(rawText));

    // Strip date substrings and countdown phrases so DD/MM/YYYY and "0 Days To Go" never leak into marks
    const textWithoutDates = stripDatesAndCountdowns(rawText);

    let marks: string | undefined;
    let obtFromLines: string | undefined;
    let totFromLines: string | undefined;

    // 2a. Dedicated table columns for Obtained & Total/Max marks
    if (isRow && tds && (obtainedMarksColIdx >= 0 || totalMarksColIdx >= 0)) {
      const obtCell =
        obtainedMarksColIdx >= 0 ? clean(stripDatesAndCountdowns(tds.eq(obtainedMarksColIdx).text())) : '';
      const totCell =
        totalMarksColIdx >= 0 ? clean(stripDatesAndCountdowns(tds.eq(totalMarksColIdx).text())) : '';

      const combinedFrac = obtCell.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
      if (combinedFrac) {
        marks = `${combinedFrac[1]}/${combinedFrac[2]}`;
      } else {
        const obtNum = obtCell.match(/\b(\d+(?:\.\d+)?)\b/)?.[1];
        const totNum = totCell.match(/\b(\d+(?:\.\d+)?)\b/)?.[1];
        if (obtNum && totNum) {
          marks = `${obtNum}/${totNum}`;
        } else if (obtNum) {
          marks = obtNum;
        } else if (totNum) {
          marks = `—/${totNum}`;
        }
      }
    }

    // 2b. Line-by-line labeled marks extraction (prevents empty "Marks :" bleeding into next line's "0 Days To Go")
    if (!marks) {
      for (const line of nodeLines) {
        const safeLine = clean(stripDatesAndCountdowns(line));
        if (!safeLine) continue;

        const sameLineFrac = safeLine.match(
          /\b(?:marks?|score|obt(?:ained)?|scored?)?\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:out\s*of|\/)\s*(\d+(?:\.\d+)?)\b/i,
        );
        if (sameLineFrac) {
          marks = `${sameLineFrac[1]}/${sameLineFrac[2]}`;
          break;
        }

        const obtStrict = safeLine.match(
          /\b(?:obt(?:ained)?|scored?)\s*[:\-]\s*(\d+(?:\.\d+)?)\b/i,
        );
        if (obtStrict && !obtFromLines) {
          obtFromLines = obtStrict[1];
        }

        const totStrict = safeLine.match(
          /\b(?:total(?:\s*marks?)?|max(?:imum)?(?:\s*marks?)?|out\s*of)\s*[:\-]\s*(\d+(?:\.\d+)?)\b/i,
        );
        if (totStrict && !totFromLines) {
          totFromLines = totStrict[1];
        }

        const marksStrict = safeLine.match(
          /^marks?\s*[:\-]\s*(\d+(?:\.\d+)?)(?:\s*(?:\/|out\s*of)\s*(\d+(?:\.\d+)?))?\s*$/i,
        );
        if (marksStrict) {
          if (marksStrict[2]) {
            marks = `${marksStrict[1]}/${marksStrict[2]}`;
            break;
          }
          if (!obtFromLines) obtFromLines = marksStrict[1];
        }
      }

      if (!marks) {
        if (obtFromLines && totFromLines) {
          marks = `${obtFromLines}/${totFromLines}`;
        } else if (obtFromLines) {
          marks = obtFromLines;
        } else if (totFromLines) {
          marks = `—/${totFromLines}`;
        }
      }
    }

    // 2c. Explicitly labeled fraction / "Out of X" anywhere in cleaned text
    if (!marks) {
      const outOfPattern = textWithoutDates.match(
        /\b(?:marks?|score|obt(?:ained)?|scored?)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:out\s*of|\/)\s*(\d+(?:\.\d+)?)\b|\b(\d+(?:\.\d+)?)\s+out\s+of\s+(\d+(?:\.\d+)?)\b/i,
      );
      if (outOfPattern) {
        const a = outOfPattern[1] ?? outOfPattern[3];
        const b = outOfPattern[2] ?? outOfPattern[4];
        if (a && b) marks = `${a}/${b}`;
      }
    }

    // 2d. Standalone cell / badge fraction (e.g. "18/20")
    if (!marks) {
      const badgeOrCellTexts = isRow
        ? tds!.map((__, td) => clean($(td).text())).get()
        : node
            .find('.badge, .label, span, small')
            .map((__, n) => clean($(n).text()))
            .get();

      for (const cellText of badgeOrCellTexts) {
        const cleanedCell = clean(stripDatesAndCountdowns(cellText));
        const frac = cleanedCell.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
        if (frac) {
          marks = `${frac[1]}/${frac[2]}`;
          break;
        }
      }
    }

    assignments.push({
      id: `${subjectShort}-asg-${idx}`,
      subjectShort,
      title,
      ...(description ? { description } : {}),
      ...(faculty ? { faculty } : {}),
      assignedDate,
      dueDate,
      status: submitted ? 'Submitted' : 'Pending',
      ...(marks ? { marks } : {}),
      downloadUrl: safePortalHref(link, 'https://student.cgc.ac.in/AcademicDash/StudentUI/'),
    });
  };

  // Phase 1: Card-style assignment containers (skip nested wrapper containers containing child cards)
  const cardSelector = '#assign .card, #assign .well, #assign .panel, #assign .box';
  const rawCards = $(cardSelector)
    .toArray()
    .filter((el) => {
      const elNode = $(el);
      if (isExcludedAssignNode(elNode)) return false;
      const hasNestedCard = elNode.find('.card, .well, .panel, .box').length > 0;
      return !hasNestedCard;
    });
  rawCards.forEach((el, idx) => parseAssignCandidate(el, idx, false));

  // Phase 2: Only fall back to table rows if no card-style assignments passed the fingerprint gate
  if (assignments.length === 0) {
    const rowNodes = ($('#assign tbody tr').length ? $('#assign tbody tr') : $('#assign tr'))
      .toArray()
      .filter((el) => {
        const elNode = $(el);
        if (isExcludedAssignNode(elNode)) return false;
        if (elNode.find('th').length > 0) return false;
        if (elNode.closest('.card, .well, .panel, .box').length > 0) return false;
        return true;
      });
    rowNodes.forEach((el, idx) => parseAssignCandidate(el, idx, true));
  }

  // 3. Syllabus tab (#syllabus)
  $('#syllabus tr, #syllabus .well, #syllabus li').each((idx, el) => {
    const isRow = el.tagName?.toLowerCase() === 'tr';
    if (isRow && $(el).find('th').length) return;
    const tds = isRow ? $(el).find('td') : null;
    const unit = isRow ? clean(tds!.eq(0).text()) : `Unit ${idx + 1}`;
    const title = isRow
      ? clean(tds!.eq(1).text() || tds!.eq(0).text())
      : clean($(el).find('h4, h5, strong').first().text() || $(el).text());
    if (!title || /^sr\.?\s*no$/i.test(title)) return;
    const topics = isRow ? clean(tds!.eq(2).text()) : '';
    const status = isRow ? clean(tds!.last().text()) : '';

    syllabi.push({
      subjectShort,
      unit: unit || `Unit ${idx + 1}`,
      title,
      topics,
      status: /complete|done/i.test(status) ? 'Completed' : status || 'In Progress',
    });
  });

  // 4. Lab Manuals tab (#lab-manual)
  $('#lab-manual tr, #lab-manual .well, #lab-manual .card, #lab-manual li').each((idx, el) => {
    const isRow = el.tagName?.toLowerCase() === 'tr';
    if (isRow && $(el).find('th').length) return;
    const tds = isRow ? $(el).find('td') : null;
    const title = isRow
      ? clean(tds!.eq(1).text() || tds!.eq(0).text())
      : clean($(el).find('h4, h5, strong, .title, a').first().text());
    if (!title || /^(?:sr\.?\s*no|no\s+record|no\s+data)/i.test(title)) return;

    const rawText = clean($(el).text());
    const dateMatch = rawText.match(/\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\b/);
    const extMatch = rawText.match(/\b(PDF|PPTX?|DOCX?|XLSX?|ZIP)\b/i);
    const link = $(el).find('a[href]').attr('href') || '';
    const safeUrl = safePortalHref(link, 'https://student.cgc.ac.in/AcademicDash/StudentUI/');

    labManuals.push({
      id: `${subjectShort}-lab-${idx}`,
      subjectShort,
      title,
      date: dateMatch ? dateMatch[1] : undefined,
      docType: extMatch ? extMatch[1].toUpperCase() : 'Lab Manual',
      downloadUrl: safeUrl,
    });
  });

  // 5. Teaching Scheme tab (#teaching-scheme)
  $('#teaching-scheme tr, #teaching-scheme .well, #teaching-scheme li').each((_, el) => {
    const isRow = el.tagName?.toLowerCase() === 'tr';
    if (isRow && $(el).find('th').length) return;
    const tds = isRow ? $(el).find('td') : null;
    const unitOrTopic = isRow
      ? clean(tds!.eq(1).text() || tds!.eq(0).text())
      : clean($(el).find('h4, h5, strong').first().text() || $(el).text());
    if (!unitOrTopic || /^(?:sr\.?\s*no|no\s+record|no\s+data)/i.test(unitOrTopic)) return;

    const rawText = clean($(el).text());
    const dates =
      rawText.match(/\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\b/g) ||
      [];
    const lecturesCell = isRow
      ? clean(tds!.eq(2).text()).match(/^\d{1,2}(?:\s*hrs?|\s*lec)?$/i)?.[0]
      : undefined;
    const statusText = isRow ? clean(tds!.last().text()) : rawText;
    const status = /complete|done|covered|taught/i.test(statusText)
      ? 'Completed'
      : /progress|ongoing/i.test(statusText)
        ? 'In Progress'
        : 'Planned';

    teachingSchemes.push({
      subjectShort,
      unitOrTopic,
      plannedDate: dates[0],
      completedDate: dates[1],
      lectures: lecturesCell,
      status,
    });
  });

  return { notes, assignments, syllabi, labManuals, teachingSchemes };
}

export function parseNotices(html: string): NoticeItem[] {
  const $ = cheerio.load(html);
  const items: NoticeItem[] = [];
  $('table.tble-design tr').slice(1).each((idx, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 2) return;
    const title = clean(tds.eq(1).text() || tds.eq(0).text());
    if (!title) return;
    const rawDate = clean(tds.eq(0).text());
    const isoNoticeDate = parseFlexibleDateToIso(rawDate, 'dmy');
    const date = isoNoticeDate
      ? isoNoticeDate.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1')
      : rawDate;
    const link = $(tr).find('a').attr('href');
    items.push({
      id: `notice-${idx}`,
      title,
      date,
      category: 'Portal',
      downloadUrl: safePortalHref(link, 'https://student.cgc.ac.in/'),
    });
  });
  return items;
}

export function parseHolidays(html: string): HolidayItem[] {
  const $ = cheerio.load(html);
  const items: HolidayItem[] = [];
  $('#ctl00_ContentPlaceHolder1_UpdatePanel1 table tr').slice(1).each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 2) return;
    const date = clean(tds.eq(0).text());
    const title = clean(tds.eq(1).text());
    if (title) items.push({ date, title });
  });
  return items;
}
