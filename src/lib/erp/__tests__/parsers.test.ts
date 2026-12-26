import { describe, expect, it } from 'vitest';
import {
  extractAcademicSidebarFaculties,
  isValidAttendancePageHtml,
  parseAcademicHome,
  parseAttendancePage,
  parseChartData,
  parseDailyTimeTableVerified,
  parseDashboard,
  parseDateWiseAttendanceColVerified,
  parseFeesPending,
  parseSpiCpiHistory,
  parseSubjectDetailsPage,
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

  it('extractAcademicSidebarFaculties parses multi-subject sidebar tooltips and ignores assignment/e-content noise', () => {
    const html = `
      <aside class="sidebar">
        <div class="faculty-list">
          <img title="DR. HARMEET KAUR - ADSA ( MCA110926 )" src="/avatar-1.png" />
          <img data-bs-original-title="DR. GRACE HOPPER - FAI ( CS104 ),MMP ( MMP2025 )" src="/avatar-2.png" />
        </div>
        <div class="econtent-widget">
          <div>Submit By 6th Oct - ADSA ( MCA110926 )</div>
        </div>
        <a href="Download.aspx?file=notes.pdf" title="Lab Manual - ADSA ( MCA110926 )">Download</a>
      </aside>
    `;
    const map = extractAcademicSidebarFaculties(html);
    expect(map['ADSA']).toBe('Dr. Harmeet Kaur');
    expect(map['MCA110926']).toBe('Dr. Harmeet Kaur');
    expect(map['FAI']).toBe('Dr. Grace Hopper');
    expect(map['CS104']).toBe('Dr. Grace Hopper');
    expect(map['MMP']).toBe('Dr. Grace Hopper');
    expect(map['MMP2025']).toBe('Dr. Grace Hopper');
  });

  it('parseAcademicHome handles malformed href="#bad#id" collapse targets without throwing', () => {
    const html = `
      <aside class="sidebar">
        <div class="panel">
          <a href="#bad#id">Sem 2</a>
          <ul><li><a href="#">OT ( MCA111126 )</a></li></ul>
        </div>
      </aside>
      <div class="stdnt-sub-cols">
        <div class="well">
          <a id="ctl00_r1_aTagSubjectSyllabus" href="Subject.aspx?id=1">OT ( MCA111126 )<span>Optimization</span></a>
          <h3 class="txt-green">40%</h3>
        </div>
      </div>
    `;
    expect(() => parseAcademicHome(html)).not.toThrow();
    const parsed = parseAcademicHome(html);
    expect(parsed.subjects[0]?.shortCode).toBe('OT');
  });

  it('parseAcademicHome maps sidebar collapsible Sem 1 / Sem 2 groups accurately onto flat center cards', () => {
    const html = `
      <aside class="sidebar">
        <div class="panel">
          <a href="#sem1List">Sem 1</a>
          <ul id="sem1List" class="collapse">
            <li><a href="#">CPS ( MCA110126 )</a></li>
            <li><a href="#">FAI ( MCA110426 )</a></li>
          </ul>
        </div>
        <div class="panel">
          <a href="#sem2List">Sem 2</a>
          <ul id="sem2List" class="collapse">
            <li><a href="#">OT ( MCA111126 )</a></li>
            <li><a href="#">CCP ( MCA210926 )</a></li>
          </ul>
        </div>
        <div class="faculties">
          <img title="DR. GRACE HOPPER - FAI ( MCA110426 ),MMP ( MMP2025 )" src="/fac.png" />
        </div>
      </aside>
      <div class="stdnt-sub-cols">
        <div class="well">
          <a id="ctl00_r1_aTagSubjectSyllabus" href="Subject.aspx?id=1">CPS ( MCA110126 )<span>Core Python</span></a>
          <h3 class="txt-green">80%</h3>
        </div>
        <div class="well">
          <a id="ctl00_r2_aTagSubjectSyllabus" href="Subject.aspx?id=2">FAI ( MCA110426 )<span>Foundations of AI</span></a>
          <h3 class="txt-green">60%</h3>
        </div>
        <div class="well">
          <a id="ctl00_r3_aTagSubjectSyllabus" href="Subject.aspx?id=3">OT ( MCA111126 )<span>Optimization Techniques</span></a>
          <h3 class="txt-orange">10%</h3>
        </div>
        <div class="well">
          <a id="ctl00_r4_aTagSubjectSyllabus" href="Subject.aspx?id=4">CCP ( MCA210926 )<span>Cloud Computing</span></a>
          <h3 class="txt-red">0%</h3>
        </div>
      </div>
    `;
    const parsed = parseAcademicHome(html);
    const byShort = new Map(parsed.subjects.map((s) => [s.shortCode, s]));
    expect(byShort.get('CPS')?.semester).toBe('Sem 1');
    expect(byShort.get('FAI')?.semester).toBe('Sem 1');
    expect(byShort.get('FAI')?.faculty).toBe('Dr. Grace Hopper');
    expect(byShort.get('OT')?.semester).toBe('Sem 2');
    expect(byShort.get('CCP')?.semester).toBe('Sem 2');
  });

  it('parseSubjectDetailsPage handles all 5 #assign cases cleanly (no phantom cards, no faculty bleed, accurate marks)', () => {
    // Case A (CPS/ADSA): Heading + subheading + 0 Days To Go + blank Marks + Total Marks : 20 + Submitted
    // Case B (FAI): Duplicate A-1 subheading + split-tag Faculty Name -> description must be undefined
    // Case C (DS graded): Total Marks : 20 + Obt : 18 -> 18/20
    // Case D (Phantom modal/form inside #assign): Remarks * / Semester / Subject with controls -> ignored
    const htmlCards = `
      <div id="assign">
        <div class="card">
          <div class="card-header">ASSIGNMENT 1</div>
          <p>UNIT 1 AND UNIT 2</p>
          <div>Assign Dt.: 01/10/2026</div>
          <div>Submission Dt.: 06/10/2026</div>
          <div>Faculty Name.: DR. HARMEET KAUR</div>
          <div>Marks :</div>
          <div class="countdown">0</div>
          <div>Days To Go</div>
          <div>Total Marks : 20</div>
          <div>Obt :</div>
          <span class="badge">Submitted</span>
        </div>
        <div class="well">
          <h4>A-1</h4>
          <p>A-1</p>
          <div>Assign Dt.: 05/10/2026</div>
          <div>Submission Dt.: 12/10/2026</div>
          <div><span>Faculty Name.</span><span>DR. SALONI MANHAS</span></div>
          <div>Total Marks : 10</div>
          <div>Obt :</div>
          <span class="badge">Not Submitted</span>
        </div>
        <div class="card">
          <h4>Design a Smart Logistics and Delivery Management System</h4>
          <p>Represent the road network using adjacency list/matrix</p>
          <div>Assign Dt.: 10/10/2026</div>
          <div>Submission Dt.: 20/10/2026</div>
          <div>Faculty Name.: DR. ADA LOVELACE</div>
          <div>Total Marks : 20</div>
          <div>Obt : 18</div>
          <span class="badge">Submitted</span>
        </div>
        <div class="modal">
          <div class="modal-dialog">
            <div class="modal-content">
              <div class="card">
                <h4>Remarks</h4>
                <p>*</p>
                <textarea name="remarks"></textarea>
              </div>
            </div>
          </div>
        </div>
        <div class="well">
          <h4>Semester</h4>
          <p>Subject</p>
          <select name="sem"><option>Sem 2</option></select>
        </div>
      </div>
    `;
    const parsedCards = parseSubjectDetailsPage(htmlCards, 'ADSA');
    expect(parsedCards.assignments).toHaveLength(3);

    expect(parsedCards.assignments[0]).toMatchObject({
      title: 'Assignment 1',
      description: 'Unit 1 and Unit 2',
      faculty: 'Dr. Harmeet Kaur',
      marks: '—/20',
      status: 'Submitted',
    });
    expect(parsedCards.assignments[1]).toMatchObject({
      title: 'A-1',
      faculty: 'Dr. Saloni Manhas',
      marks: '—/10',
      status: 'Pending',
    });
    expect(parsedCards.assignments[1].description).toBeUndefined();
    expect(parsedCards.assignments[2]).toMatchObject({
      title: 'Design a Smart Logistics and Delivery Management System',
      description: 'Represent the road network using adjacency list/matrix',
      faculty: 'Dr. Ada Lovelace',
      marks: '18/20',
      status: 'Submitted',
    });

    // Split-tag / same-node FAI duplicate A-2 + table row fallback test
    const htmlTable = `
      <div id="assign">
        <table>
          <thead><tr><th>Sr.No</th><th>Title</th><th>Details</th><th>Date</th><th>Marks</th><th>Status</th></tr></thead>
          <tbody>
            <tr>
              <td>1</td>
              <td>EXPERIMENT-1</td>
              <td>IOT AND SQL BASICS</td>
              <td>14/10/2026</td>
              <td>0/16</td>
              <td>Pending</td>
            </tr>
            <tr>
              <td>Remarks</td>
              <td>*</td>
              <td><input type="text" /></td>
              <td></td>
              <td></td>
              <td></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
    const parsedTable = parseSubjectDetailsPage(htmlTable, 'IOT');
    expect(parsedTable.assignments).toHaveLength(1);
    expect(parsedTable.assignments[0]).toMatchObject({
      title: 'Experiment 1',
      description: 'IoT and SQL Basics',
      marks: '0/16',
      status: 'Pending',
    });

    // Case E: Empty Sem 2 subject with only filter/upload forms -> 0 assignments
    const htmlEmpty = `
      <div id="assign">
        <div class="panel">
          <h4>Semester</h4>
          <p>Subject</p>
          <select name="ddlSem"><option>Sem 2</option></select>
        </div>
        <table>
          <tr><td>Remarks</td><td>*</td></tr>
          <tr><td>Upload</td><td><input type="file" /></td></tr>
        </table>
      </div>
    `;
    expect(parseSubjectDetailsPage(htmlEmpty, 'OT').assignments).toEqual([]);
  });
});
