import { describe, expect, it } from 'vitest';
import {
  isValidAttendancePageHtml,
  parseAttendancePage,
  parseChartData,
  parseDailyTimeTableVerified,
  parseDashboard,
  parseDateWiseAttendanceColVerified,
  parseFeesPending,
  parseSpiCpiHistory,
  parseWeeklyTimeTable,
} from '@/lib/erp/parsers';

describe('ERP HTML & JSON parsers (synthetic zero-PII fixtures)', () => {
  it('parseDashboard extracts overall %, mentor, events, today faculty, and safe e-content URLs', () => {
    const html = `
      <html>
        <body>
          <span id="ctl00_lblUserName">Alex Student</span>
          <img id="ctl00_imgUser" src="handler/getImage.ashx?SID=DEMO001" />
          <div id="ctl00_ContentPlaceHolder1_divAttendance">
            <span class="atten-percentage">86.45%</span>
          </div>
          <span id="ctl00_ContentPlaceHolder1_PopupCTRLMain_lblEnrollmentNoForLabBatch">ENR001</span>
          <span id="ctl00_ContentPlaceHolder1_PopupCTRLMain_lblClassForLabBatch">CS-A</span>
          <span id="ctl00_ContentPlaceHolder1_PopupCTRLMain_lblLabBatchForLabBatch">B1</span>
          <span id="ctl00_ContentPlaceHolder1_PopupCTRLMain_lblCurrentCPI">8.50</span>
          <span id="ctl00_ContentPlaceHolder1_PopupCTRLMain_lblInstituteEmail">alex@example.edu</span>
          <span id="ctl00_ContentPlaceHolder1_PopupCTRLMain_lblMentorNameForLabBatch">Dr. Mentor One</span>
          <span id="ctl00_ContentPlaceHolder1_PopupCTRLMain_lblMentorDeptForLabBatch">Computing</span>
          <span id="ctl00_ContentPlaceHolder1_PopupCTRLMain_lblMentorContactForLabBatch">--0000000000</span>
          <span id="ctl00_ContentPlaceHolder1_PopupCTRLMain_lblMentorMailForLabBatch">mentor@example.edu</span>
          <span id="ctl00_ContentPlaceHolder1_PopupCTRLMain_lblMentorLocForLabBatch">Block 1</span>
          <div class="student-club-section">
            <div class="club-main-row">
              <div class="club-row">
                <div class="club-icon-title"><h3>Cloud Workshop</h3></div>
                <div class="club-dtl">12-12-2026</div>
                <div class="club-dtl">10:00 AM</div>
                <div class="club-dtl">12-12-2026</div>
                <div class="club-dtl">01:00 PM</div>
              </div>
            </div>
          </div>
          <table id="ctl00_ContentPlaceHolder1_dlEContent">
            <tr>
              <td><span class="dt-1">05</span><span class="mnth-yr">Dec 2026</span></td>
              <td><span class="cntnt-title">CS101</span><span class="cntnt-desc">Unit 1 Notes</span></td>
              <td><a id="lnkDownloadDocs" href="uploads/unit1.pdf">Download</a></td>
            </tr>
            <tr>
              <td><span class="dt-1">04</span><span class="mnth-yr">Dec 2026</span></td>
              <td><span class="cntnt-title">CS102</span><span class="cntnt-desc">Bad Link</span></td>
              <td><a id="lnkDownloadDocs" href="https://evil.example.com/payload.exe">Download</a></td>
            </tr>
          </table>
          <table class="tble-design head-red">
            <tr>
              <td>1</td>
              <td>CS101 (T)</td>
              <td>09:30 - 10:20</td>
              <td title="Dr. Ada Lovelace">Dr. Ada Lovelace</td>
            </tr>
          </table>
        </body>
      </html>
    `;

    const res = parseDashboard(html);
    expect(res.userName).toBe('Alex Student');
    expect(res.overallPortalPct).toBe(86.45);
    expect(res.mentor.name).toBe('Dr. Mentor One');
    expect(res.mentor.contact).toBe('0000000000');
    expect(res.events).toHaveLength(1);
    expect(res.events[0].category).toBe('Workshop');
    expect(res.events[0].isoDate).toBe('2026-12-12');
    expect(res.recentContent[0].downloadUrl).toBe('https://student.cgc.ac.in/uploads/unit1.pdf');
    expect(res.recentContent[1].downloadUrl).toBe('#');
    expect(res.todayFacultyBySubject.CS101).toBe('Dr. Ada Lovelace');
  });

  it('parseFeesPending extracts pending fee items cleanly', () => {
    const html = `
      <div id="ctl00_ContentPlaceHolder1_divPending">
        <table class="tble-design">
          <tr><th>Year</th><th>Sem</th><th>Type</th><th>Amount</th></tr>
          <tr>
            <td><span id="r_lblAcademicYear">2026-27</span></td>
            <td><span id="r_lblSemesterID">3</span></td>
            <td><span id="r_lblFeeType">EXAM FEE</span></td>
            <td><span id="r_lblAmount">2,500.00</span></td>
          </tr>
        </table>
      </div>
    `;
    const fees = parseFeesPending(html);
    expect(fees).toHaveLength(1);
    expect(fees[0]).toMatchObject({
      academicYear: '2026-27',
      semester: 'Sem 3',
      feeType: 'EXAM FEE',
      amount: 2500,
      status: 'pending',
    });
  });

  it('parseAttendancePage & isValidAttendancePageHtml handle columns and reject login redirects', () => {
    const loginHtml = `<html><body><input id="txtuser" /><input id="txtpass" /></body></html>`;
    expect(isValidAttendancePageHtml(loginHtml)).toBe(false);

    const attHtml = `
      <div class="atten-head"><span class="attendance-count">82.5%</span></div>
      <div class="aten-yes-tdy">
        <div class="col-md-4"><div class="heading-2"><span class="date-inr"></span></div></div>
        <div class="col-md-4">
          <div class="heading-2"><span class="date-inr">06-12-2026</span></div>
          <div class="atten-sub bus-stops">
            <ul>
              <li>
                <span class="num">1</span>
                <div class="stp-detail"><h5>CS101 (T)</h5><p>09:30 AM - 10:20 AM</p></div>
                <div class="fac-status"><span class="status">Present</span><p title="Dr. Ada Lovelace">AL</p></div>
              </li>
              <li>
                <span class="num">2</span>
                <div class="stp-detail"><h5>CS102 (L)</h5><p>10:30 AM - 12:10 PM</p></div>
                <div class="fac-status"><span class="status">Absent</span><p>GT</p></div>
              </li>
            </ul>
          </div>
        </div>
        <div class="col-md-4">
          <div class="heading-2"><span class="date-inr">05-12-2026</span></div>
          <div class="atten-sub bus-stops">
            <ul>
              <li>
                <span class="num">1</span>
                <div class="stp-detail"><h5>CS101 (T)</h5><p>09:30 AM - 10:20 AM</p></div>
                <div class="fac-status"><span class="status">Present</span><p>AL</p></div>
              </li>
            </ul>
          </div>
        </div>
      </div>
    `;

    expect(isValidAttendancePageHtml(attHtml)).toBe(true);
    const parsed = parseAttendancePage(attHtml, '2026-12-06');
    expect(parsed.overallPortalPct).toBe(82.5);
    expect(parsed.todayIso).toBe('2026-12-06');
    expect(parsed.todayLectures).toHaveLength(2);
    expect(parsed.todayLectures[0].status).toBe('Present');
    expect(parsed.todayLectures[0].facultyInitials).toBe('Dr. Ada Lovelace');
    expect(parsed.todayLectures[1].status).toBe('Absent');
    expect(parsed.yestIso).toBe('2026-12-05');
    expect(parsed.yesterdayLectures).toHaveLength(1);
  });

  it('parseDateWiseAttendanceColVerified matches requested dates and flags ViewState mismatches', () => {
    const matchingHtml = `
      <input name="ctl00$ContentPlaceHolder1$txtLectureDate" value="Nov 20, 2026" />
      <div class="aten-yes-tdy">
        <div class="col-md-4">
          <div class="heading-2"><span class="date-inr">20-11-2026</span></div>
          <div class="atten-sub bus-stops">
            <ul>
              <li>
                <span class="num">1</span>
                <div class="stp-detail"><h5>CS101 (T)</h5><p>09:30 - 10:20</p></div>
                <div class="fac-status"><span class="status">Present</span><p>AL</p></div>
              </li>
            </ul>
          </div>
        </div>
      </div>
    `;
    const ok = parseDateWiseAttendanceColVerified(matchingHtml, '2026-11-20', 'Nov 20, 2026');
    expect(ok.mismatch).toBe(false);
    expect(ok.entries).toHaveLength(1);

    const stale = parseDateWiseAttendanceColVerified(matchingHtml, '2026-11-19', 'Nov 19, 2026');
    expect(stale.mismatch).toBe(true);
    expect(stale.entries).toEqual([]);
  });

  it('parseWeeklyTimeTable & parseDailyTimeTableVerified extract slots, rooms, and mismatches', () => {
    const weeklyHtml = `
      <span id="Schedule1">
        <table>
          <tr>
            <th>Time</th>
            <th>Monday,07-12</th>
          </tr>
          <tr>
            <th>09:30-10:20</th>
            <td>
              <span id="c1_Label7">09:30-10:20</span>
              <a id="c1_LinkButton3" title="Dr. Ada Lovelace">CS101 (AL)</a>
            </td>
          </tr>
        </table>
      </span>
    `;
    const weekly = parseWeeklyTimeTable(weeklyHtml);
    expect(weekly).toHaveLength(1);
    expect(weekly[0]).toMatchObject({
      dayIndex: 1,
      dayName: 'Monday',
      subjectShort: 'CS101',
      faculty: 'Dr. Ada Lovelace',
      startMins: 570,
      endMins: 620,
    });

    const dailyHtml = `
      <input name="ctl00$ContentPlaceHolder1$txtTimeTableDate" value="Dec 7, 2026" />
      <table id="ctl00_ContentPlaceHolder1_dlTimeTable">
        <tr>
          <td class="one">1</td>
          <td class="two" title="Algorithms">CS101</td>
          <td class="three">9:30-10:20 - (T)</td>
          <td class="four" title="Dr. Ada Lovelace">Dr. Ada Lovelace - B3R201</td>
          <td class="five">B3R201</td>
        </tr>
      </table>
    `;
    const dailyOk = parseDailyTimeTableVerified(dailyHtml, 1, 'Monday', '2026-12-07');
    expect(dailyOk.mismatch).toBe(false);
    expect(dailyOk.slots).toHaveLength(1);
    expect(dailyOk.slots[0]).toMatchObject({
      subjectShort: 'CS101',
      subjectName: 'Algorithms',
      room: 'B3R201',
      faculty: 'Dr. Ada Lovelace',
    });

    const dailyMismatch = parseDailyTimeTableVerified(dailyHtml, 2, 'Tuesday', '2026-12-08');
    expect(dailyMismatch.mismatch).toBe(true);
  });

  it('parseChartData & parseSpiCpiHistory resist malformed JSON gracefully', () => {
    expect(parseChartData('not-json{')).toEqual({
      subjects: [],
      lab: [],
      theory: [],
      workshop: [],
    });
    expect(parseChartData('{"d":"invalid"}')).toEqual({
      subjects: [],
      lab: [],
      theory: [],
      workshop: [],
    });

    const chartOk = parseChartData(
      JSON.stringify({
        d: JSON.stringify([['CS101', 'CS102L'], [0, 90], [85, 0], [0, 0]]),
      }),
    );
    expect(chartOk.subjects).toEqual(['CS101', 'CS102L']);
    expect(chartOk.lab).toEqual([0, 90]);

    expect(parseSpiCpiHistory('{bad')).toEqual([]);
    const spiOk = parseSpiCpiHistory(
      JSON.stringify({
        d: JSON.stringify([
          { Semester: '2', SPI: 8.6, CPI: 8.4, ResultStatus: 'Pass' },
          { Semester: '1', SPI: 8.2, CPI: 8.2, ResultStatus: 'Pass' },
        ]),
      }),
    );
    expect(spiOk.map((x) => x.semester)).toEqual(['Sem 1', 'Sem 2']);
    expect(spiOk[1].cpi).toBe(8.4);
  });
});
