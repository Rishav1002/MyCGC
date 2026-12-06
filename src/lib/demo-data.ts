import { buildDateRangeIso, getDefaultSemesterStart, toLocalIsoDate } from '@/lib/attendance-math';
import type { LectureLogEntry, PortalSnapshot, RoutineSlot } from '@/types/portal';

/**
 * Crisp inline SVG avatar (zero real photos) for Demo Preview mode.
 */
const DEMO_AVATAR_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" fill="none">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="96" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#F08A38"/>
          <stop offset="100%" stop-color="#2D46C9"/>
        </linearGradient>
      </defs>
      <rect width="96" height="96" rx="48" fill="url(#bg)"/>
      <circle cx="48" cy="36" r="16" fill="#FFFFFF" fill-opacity="0.92"/>
      <path d="M22 80c3-14.5 14-22 26-22s23 7.5 26 22" fill="#FFFFFF" fill-opacity="0.92"/>
    </svg>`,
  );

function addDaysIso(baseIso: string, deltaDays: number): string {
  const d = new Date(`${baseIso}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return toLocalIsoDate(d);
}

function formatDdMmYyyy(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Generates a complete, self-contained fictional student dataset for Demo Preview mode.
 * Zero real student data or network calls are used.
 */
export function createDemoSnapshot(semesterStart = getDefaultSemesterStart()): PortalSnapshot {
  const todayIso = toLocalIsoDate();
  const yestIso = addDaysIso(todayIso, -1);

  const weeklyRoutine: RoutineSlot[] = [
    // Monday
    { index: 1, dayIndex: 1, dayName: 'Monday', subjectShort: 'OS', subjectName: 'Operating Systems', timeRange: '9:30 AM - 10:25 AM', startMins: 570, endMins: 625, lectureType: 'Theory', faculty: 'Dr. Neha Verma', room: 'B3-204' },
    { index: 2, dayIndex: 1, dayName: 'Monday', subjectShort: 'DBMS', subjectName: 'Database Management Systems', timeRange: '10:30 AM - 11:25 AM', startMins: 630, endMins: 685, lectureType: 'Theory', faculty: 'Prof. Rohit Kulkarni', room: 'B3-204' },
    { index: 3, dayIndex: 1, dayName: 'Monday', subjectShort: 'CN', subjectName: 'Computer Networks', timeRange: '11:30 AM - 12:25 PM', startMins: 690, endMins: 745, lectureType: 'Theory', faculty: 'Dr. Ananya Nair', room: 'B3-204' },
    { index: 4, dayIndex: 1, dayName: 'Monday', subjectShort: 'OSL', subjectName: 'Operating Systems Lab', timeRange: '1:30 PM - 3:20 PM', startMins: 810, endMins: 920, lectureType: 'Lab (B2)', faculty: 'Dr. Neha Verma', room: 'CS-Lab 2' },

    // Tuesday
    { index: 5, dayIndex: 2, dayName: 'Tuesday', subjectShort: 'DAA', subjectName: 'Design & Analysis of Algorithms', timeRange: '9:30 AM - 10:25 AM', startMins: 570, endMins: 625, lectureType: 'Theory', faculty: 'Prof. Kabir Malhotra', room: 'B3-206' },
    { index: 6, dayIndex: 2, dayName: 'Tuesday', subjectShort: 'SE', subjectName: 'Software Engineering', timeRange: '10:30 AM - 11:25 AM', startMins: 630, endMins: 685, lectureType: 'Theory', faculty: 'Ms. Priya Menon', room: 'B3-206' },
    { index: 7, dayIndex: 2, dayName: 'Tuesday', subjectShort: 'DBMSL', subjectName: 'Database Management Lab', timeRange: '1:30 PM - 3:20 PM', startMins: 810, endMins: 920, lectureType: 'Lab (B2)', faculty: 'Prof. Rohit Kulkarni', room: 'DB-Lab 1' },

    // Wednesday
    { index: 8, dayIndex: 3, dayName: 'Wednesday', subjectShort: 'CN', subjectName: 'Computer Networks', timeRange: '9:30 AM - 10:25 AM', startMins: 570, endMins: 625, lectureType: 'Theory', faculty: 'Dr. Ananya Nair', room: 'B3-204' },
    { index: 9, dayIndex: 3, dayName: 'Wednesday', subjectShort: 'OS', subjectName: 'Operating Systems', timeRange: '10:30 AM - 11:25 AM', startMins: 630, endMins: 685, lectureType: 'Theory', faculty: 'Dr. Neha Verma', room: 'B3-204' },
    { index: 10, dayIndex: 3, dayName: 'Wednesday', subjectShort: 'DAA', subjectName: 'Design & Analysis of Algorithms', timeRange: '11:30 AM - 12:25 PM', startMins: 690, endMins: 745, lectureType: 'Theory', faculty: 'Prof. Kabir Malhotra', room: 'B3-204' },

    // Thursday
    { index: 11, dayIndex: 4, dayName: 'Thursday', subjectShort: 'DBMS', subjectName: 'Database Management Systems', timeRange: '9:30 AM - 10:25 AM', startMins: 570, endMins: 625, lectureType: 'Theory', faculty: 'Prof. Rohit Kulkarni', room: 'B3-208' },
    { index: 12, dayIndex: 4, dayName: 'Thursday', subjectShort: 'SE', subjectName: 'Software Engineering', timeRange: '10:30 AM - 11:25 AM', startMins: 630, endMins: 685, lectureType: 'Theory', faculty: 'Ms. Priya Menon', room: 'B3-208' },
    { index: 13, dayIndex: 4, dayName: 'Thursday', subjectShort: 'CNL', subjectName: 'Computer Networks Lab', timeRange: '1:30 PM - 3:20 PM', startMins: 810, endMins: 920, lectureType: 'Lab (B2)', faculty: 'Dr. Ananya Nair', room: 'Net-Lab 3' },

    // Friday
    { index: 14, dayIndex: 5, dayName: 'Friday', subjectShort: 'DAA', subjectName: 'Design & Analysis of Algorithms', timeRange: '9:30 AM - 10:25 AM', startMins: 570, endMins: 625, lectureType: 'Theory', faculty: 'Prof. Kabir Malhotra', room: 'B3-204' },
    { index: 15, dayIndex: 5, dayName: 'Friday', subjectShort: 'OS', subjectName: 'Operating Systems', timeRange: '10:30 AM - 11:25 AM', startMins: 630, endMins: 685, lectureType: 'Theory', faculty: 'Dr. Neha Verma', room: 'B3-204' },
    { index: 16, dayIndex: 5, dayName: 'Friday', subjectShort: 'APT', subjectName: 'Quantitative & Coding Lab', timeRange: '11:30 AM - 1:00 PM', startMins: 690, endMins: 780, lectureType: 'Workshop', faculty: 'Mr. Vikram Gill', room: 'Seminar Hall B' },

    // Saturday
    { index: 17, dayIndex: 6, dayName: 'Saturday', subjectShort: 'SE', subjectName: 'Software Engineering', timeRange: '10:00 AM - 11:00 AM', startMins: 600, endMins: 660, lectureType: 'Theory', faculty: 'Ms. Priya Menon', room: 'B3-204' },
  ];

  const todayDayIdx = new Date(`${todayIso}T12:00:00`).getDay();
  const dailyRoutine = weeklyRoutine.filter((s) => s.dayIndex === todayDayIdx);

  // Build realistic deterministic attendance across [semesterStart .. todayIso]
  const allDates = buildDateRangeIso(semesterStart, todayIso);
  const dateLogs: Record<string, LectureLogEntry[]> = {};
  const perSubStats = new Map<string, { present: number; total: number; kind: 'T' | 'L' | 'W' }>();

  let cumPresent = 0;
  let cumTotal = 0;

  allDates.forEach((iso, dayOffset) => {
    const jsDay = new Date(`${iso}T12:00:00`).getDay();
    if (jsDay === 0) {
      dateLogs[iso] = [];
      return;
    }

    const daySlots = weeklyRoutine.filter((s) => s.dayIndex === jsDay);
    const entries: LectureLogEntry[] = daySlots.map((slot, slotIdx) => {
      const code = slot.subjectShort;
      // Vary per-subject attendance realistically (e.g. DAA ~69% edge/risk, others ~82-93%)
      const hash = (dayOffset * 13 + slotIdx * 7 + code.charCodeAt(0)) % 10;
      const isAbsent =
        code === 'DAA' ? hash < 3 : code === 'SE' ? hash < 2 : hash === 0;
      const status: 'Present' | 'Absent' = isAbsent ? 'Absent' : 'Present';

      const kind: 'T' | 'L' | 'W' = slot.lectureType.startsWith('Lab')
        ? 'L'
        : slot.lectureType === 'Workshop'
          ? 'W'
          : 'T';
      const cur = perSubStats.get(code) ?? { present: 0, total: 0, kind };
      cur.total += 1;
      if (status === 'Present') {
        cur.present += 1;
        cumPresent += 1;
      }
      cumTotal += 1;
      perSubStats.set(code, cur);

      const initials = slot.faculty
        .replace(/\b(?:dr|prof|mr|ms)\.?\s+/gi, '')
        .split(/\s+/)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('');

      return {
        dateIso: iso,
        dateLabel: formatDdMmYyyy(iso),
        index: slotIdx + 1,
        subjectShort: code,
        lectureType: kind,
        timeRange: slot.timeRange,
        status,
        facultyInitials: initials,
      };
    });

    dateLogs[iso] = entries;
  });

  const overallPortalPct =
    cumTotal > 0 ? Number(((cumPresent / cumTotal) * 100).toFixed(2)) : 84.5;

  const orderedCodes = ['OS', 'DBMS', 'CN', 'DAA', 'SE', 'OSL', 'DBMSL', 'CNL', 'APT'];
  const chartData = {
    subjects: orderedCodes,
    lab: orderedCodes.map((c) => {
      const st = perSubStats.get(c);
      return st && st.kind === 'L' && st.total > 0
        ? Number(((st.present / st.total) * 100).toFixed(2))
        : 0;
    }),
    theory: orderedCodes.map((c) => {
      const st = perSubStats.get(c);
      return st && st.kind === 'T' && st.total > 0
        ? Number(((st.present / st.total) * 100).toFixed(2))
        : 0;
    }),
    workshop: orderedCodes.map((c) => {
      const st = perSubStats.get(c);
      return st && st.kind === 'W' && st.total > 0
        ? Number(((st.present / st.total) * 100).toFixed(2))
        : 0;
    }),
  };

  const exam1Iso = addDaysIso(todayIso, 11);
  const exam2Iso = addDaysIso(todayIso, 14);
  const exam3Iso = addDaysIso(todayIso, 17);
  const event1Iso = addDaysIso(todayIso, 4);
  const event2Iso = addDaysIso(todayIso, 9);

  return {
    mode: 'demo',
    syncedAt: new Date().toISOString(),
    identity: {
      name: 'Aarav Sharma',
      studentId: '2401089',
      rollNo: '2410942',
      enrollmentNo: 'CGC24CS089',
      program: 'B.Tech Computer Science & Engineering',
      semester: 'SEM 4',
      session: '2026-27',
      classSection: 'CSE-4B',
      labBatch: 'Batch B2',
      instituteEmail: 'aarav.2401089@cgc.ac.in',
      cgpa: '8.64',
      photoDataUrl: DEMO_AVATAR_SVG,
      verifiedAt: new Date().toISOString(),
    },
    mentor: {
      name: 'Dr. Neha Verma',
      department: 'Computer Science & Engineering',
      contact: '+91 98000 11223',
      email: 'neha.verma@cgc.ac.in',
      location: 'Block 3 · Cabin 209',
    },
    profile: {
      academic: {
        'Program / Stream': 'B.Tech Computer Science & Engineering',
        'Student ID': '2401089',
        'Roll Number': '2410942',
        'Enrollment No': 'CGC24CS089',
        'Academic Year': '2026-27',
        Semester: 'SEM 4',
      },
      personal: {
        'Full Name': 'Aarav Sharma',
        Gender: 'Male',
        'Blood Group': 'O+',
      },
      contact: {
        'Student Email': 'aarav.2401089@cgc.ac.in',
        'Present City': 'Mohali, Punjab',
      },
    },
    overallPortalPct,
    chartData,
    todayLectures: dateLogs[todayIso] ?? [],
    yesterdayLectures: dateLogs[yestIso] ?? [],
    dateLogs,
    weeklyRoutine,
    dailyRoutine,
    exams: [
      {
        subjectShort: 'OS',
        subjectCode: 'BTCS401',
        subjectName: 'Operating Systems',
        dateStr: formatDdMmYyyy(exam1Iso),
        isoDate: exam1Iso,
        fromTime: '9:30 AM',
        toTime: '12:30 PM',
        location: 'Block 3 · Hall A',
        blockNo: 'B3',
        examType: 'END SEM',
      },
      {
        subjectShort: 'DBMS',
        subjectCode: 'BTCS402',
        subjectName: 'Database Management Systems',
        dateStr: formatDdMmYyyy(exam2Iso),
        isoDate: exam2Iso,
        fromTime: '9:30 AM',
        toTime: '12:30 PM',
        location: 'Block 3 · Hall B',
        blockNo: 'B3',
        examType: 'END SEM',
      },
      {
        subjectShort: 'DAA',
        subjectCode: 'BTCS404',
        subjectName: 'Design & Analysis of Algorithms',
        dateStr: formatDdMmYyyy(exam3Iso),
        isoDate: exam3Iso,
        fromTime: '9:30 AM',
        toTime: '12:30 PM',
        location: 'Block 2 · Hall C',
        blockNo: 'B2',
        examType: 'END SEM',
      },
    ],
    results: [
      {
        semester: 'SEM 4',
        examType: 'MST-2',
        subjects: [
          { shortCode: 'OS', subjectCode: 'BTCS401', fullName: 'Operating Systems', totalMarks: 24, obtainedMarks: 21, status: 'Pass', isAbsent: false },
          { shortCode: 'DBMS', subjectCode: 'BTCS402', fullName: 'Database Management Systems', totalMarks: 24, obtainedMarks: 22, status: 'Pass', isAbsent: false },
          { shortCode: 'CN', subjectCode: 'BTCS403', fullName: 'Computer Networks', totalMarks: 24, obtainedMarks: 19, status: 'Pass', isAbsent: false },
          { shortCode: 'DAA', subjectCode: 'BTCS404', fullName: 'Design & Analysis of Algorithms', totalMarks: 24, obtainedMarks: 20, status: 'Pass', isAbsent: false },
          { shortCode: 'SE', subjectCode: 'BTCS405', fullName: 'Software Engineering', totalMarks: 24, obtainedMarks: 23, status: 'Pass', isAbsent: false },
        ],
      },
      {
        semester: 'SEM 4',
        examType: 'MST-1',
        subjects: [
          { shortCode: 'OS', subjectCode: 'BTCS401', fullName: 'Operating Systems', totalMarks: 24, obtainedMarks: 20, status: 'Pass', isAbsent: false },
          { shortCode: 'DBMS', subjectCode: 'BTCS402', fullName: 'Database Management Systems', totalMarks: 24, obtainedMarks: 19, status: 'Pass', isAbsent: false },
          { shortCode: 'CN', subjectCode: 'BTCS403', fullName: 'Computer Networks', totalMarks: 24, obtainedMarks: 21, status: 'Pass', isAbsent: false },
          { shortCode: 'DAA', subjectCode: 'BTCS404', fullName: 'Design & Analysis of Algorithms', totalMarks: 24, obtainedMarks: 17, status: 'Pass', isAbsent: false },
        ],
      },
    ],
    fees: [
      { id: 'demo-p1', academicYear: '2026-27', semester: 'Sem 4', feeType: 'Exam Registration Fee', amount: 2500, status: 'pending' },
      { id: 'demo-paid1', academicYear: '2026-27', semester: 'Sem 4', receiptDate: '12/08/2026', feeType: 'Semester Tuition Fee', amount: 54000, status: 'paid' },
      { id: 'demo-paid2', academicYear: '2026-27', semester: 'Sem 4', receiptDate: '14/08/2026', feeType: 'Transport Facility Fee', amount: 14500, status: 'paid' },
    ],
    events: [
      {
        id: 'demo-ev1',
        title: 'Cloud & Kubernetes Hands-on Workshop',
        fromDate: formatDdMmYyyy(event1Iso),
        startTime: '10:30 AM',
        toDate: formatDdMmYyyy(event1Iso),
        endTime: '1:30 PM',
        isoDate: event1Iso,
        category: 'Workshop',
      },
      {
        id: 'demo-ev2',
        title: 'Summer Internship Placement Orientation',
        fromDate: formatDdMmYyyy(event2Iso),
        startTime: '2:00 PM',
        toDate: formatDdMmYyyy(event2Iso),
        endTime: '4:00 PM',
        isoDate: event2Iso,
        category: 'Placement',
      },
    ],
    notices: [
      { id: 'demo-n1', title: 'End-Semester Practical Viva Schedule Released', date: formatDdMmYyyy(addDaysIso(todayIso, -2)), category: 'Portal' },
      { id: 'demo-n2', title: 'Library Extended Hours During Exam Weeks', date: formatDdMmYyyy(addDaysIso(todayIso, -5)), category: 'Portal' },
    ],
    holidays: [
      { date: '25/12/2026', title: 'Christmas Day' },
    ],
    academic: {
      totalAssignments: 6,
      submittedAssignments: 4,
      subjects: [
        { shortCode: 'OS', courseCode: 'BTCS401', fullName: 'Operating Systems', weeklyDays: '3 hrs/wk', syllabusPct: 86, detailUrl: '#' },
        { shortCode: 'DBMS', courseCode: 'BTCS402', fullName: 'Database Management Systems', weeklyDays: '3 hrs/wk', syllabusPct: 90, detailUrl: '#' },
        { shortCode: 'CN', courseCode: 'BTCS403', fullName: 'Computer Networks', weeklyDays: '3 hrs/wk', syllabusPct: 82, detailUrl: '#' },
        { shortCode: 'DAA', courseCode: 'BTCS404', fullName: 'Design & Analysis of Algorithms', weeklyDays: '3 hrs/wk', syllabusPct: 78, detailUrl: '#' },
        { shortCode: 'SE', courseCode: 'BTCS405', fullName: 'Software Engineering', weeklyDays: '3 hrs/wk', syllabusPct: 92, detailUrl: '#' },
      ],
      recentContent: [
        { subject: 'OS', title: 'Unit 4: Deadlocks & Virtual Memory Paging', docType: 'PDF', date: formatDdMmYyyy(addDaysIso(todayIso, -3)), downloadUrl: '#' },
        { subject: 'DBMS', title: 'Normalization (BCNF) & Transaction Concurrency', docType: 'PPTX', date: formatDdMmYyyy(addDaysIso(todayIso, -4)), downloadUrl: '#' },
        { subject: 'DAA', title: 'Dynamic Programming & Greedy Algorithms Sheet', docType: 'PDF', date: formatDdMmYyyy(addDaysIso(todayIso, -6)), downloadUrl: '#' },
      ],
      assignments: [
        { id: 'demo-a1', subjectShort: 'OS', title: 'CPU Scheduling Simulator (SJF & Round Robin)', assignedDate: formatDdMmYyyy(addDaysIso(todayIso, -10)), dueDate: formatDdMmYyyy(addDaysIso(todayIso, 3)), status: 'Pending' },
        { id: 'demo-a2', subjectShort: 'DBMS', title: 'ER Diagram & SQL Joins Case Study', assignedDate: formatDdMmYyyy(addDaysIso(todayIso, -15)), dueDate: formatDdMmYyyy(addDaysIso(todayIso, -2)), status: 'Submitted' },
        { id: 'demo-a3', subjectShort: 'DAA', title: 'Graph Shortest Path Complexity Report', assignedDate: formatDdMmYyyy(addDaysIso(todayIso, -8)), dueDate: formatDdMmYyyy(addDaysIso(todayIso, 5)), status: 'Pending' },
      ],
      syllabi: [
        { subjectShort: 'OS', unit: 'Unit 1', title: 'Process Management & Threads', topics: 'PCB, Scheduling, IPC', status: 'Completed' },
        { subjectShort: 'OS', unit: 'Unit 2', title: 'Synchronization & Deadlocks', topics: 'Semaphores, Banker Algorithm', status: 'Completed' },
        { subjectShort: 'DBMS', unit: 'Unit 1', title: 'Relational Algebra & SQL', topics: 'ER Modeling, Joins, Views', status: 'Completed' },
        { subjectShort: 'DAA', unit: 'Unit 3', title: 'Dynamic Programming', topics: 'LCS, Knapsack, Matrix Chain', status: 'In Progress' },
      ],
      labManuals: [
        { id: 'demo-lm1', subjectShort: 'OSL', title: 'Exp 1–6: POSIX Threads, Semaphores & Page Replacement', date: formatDdMmYyyy(addDaysIso(todayIso, -12)), docType: 'PDF', downloadUrl: '#' },
        { id: 'demo-lm2', subjectShort: 'DBMSL', title: 'SQL Triggers, Stored Procedures & Indexing Lab Manual', date: formatDdMmYyyy(addDaysIso(todayIso, -9)), docType: 'PDF', downloadUrl: '#' },
        { id: 'demo-lm3', subjectShort: 'CNL', title: 'Wireshark Packet Capture & Subnetting Workbook', date: formatDdMmYyyy(addDaysIso(todayIso, -5)), docType: 'DOCX', downloadUrl: '#' },
      ],
      teachingSchemes: [
        { subjectShort: 'OS', unitOrTopic: 'Unit 1: Processes, Threads & CPU Scheduling', plannedDate: '10/08/2026', completedDate: '12/08/2026', lectures: '8', status: 'Completed' },
        { subjectShort: 'OS', unitOrTopic: 'Unit 2: Deadlocks & Memory Management', plannedDate: '04/09/2026', completedDate: '05/09/2026', lectures: '9', status: 'Completed' },
        { subjectShort: 'DBMS', unitOrTopic: 'Unit 3: Normalization (1NF to BCNF) & Indexing', plannedDate: '22/09/2026', completedDate: '24/09/2026', lectures: '7', status: 'Completed' },
        { subjectShort: 'DAA', unitOrTopic: 'Unit 4: Dynamic Programming & Backtracking', plannedDate: '18/10/2026', lectures: '8', status: 'In Progress' },
        { subjectShort: 'CN', unitOrTopic: 'Unit 5: Application Layer & TLS Security', plannedDate: '08/11/2026', lectures: '6', status: 'Planned' },
      ],
    },
    spiCpiHistory: [
      { semester: 'Sem 1', spi: 8.24, cpi: 8.24, status: 'Pass' },
      { semester: 'Sem 2', spi: 8.58, cpi: 8.41, status: 'Pass' },
      { semester: 'Sem 3', spi: 8.85, cpi: 8.56, status: 'Pass' },
      { semester: 'Sem 4', spi: 8.88, cpi: 8.64, status: 'Pass' },
    ],
    finalResults: [
      {
        semester: 'SEM 3',
        examSession: 'Nov–Dec 2025 (Provisional)',
        sgpa: '8.85',
        cgpa: '8.56',
        status: 'PASS',
        subjects: [
          { subjectCode: 'BTCS301', subjectName: 'Data Structures & Algorithms', credits: 4, grade: 'A+', status: 'Pass' },
          { subjectCode: 'BTCS302', subjectName: 'Object Oriented Programming', credits: 4, grade: 'O', status: 'Pass' },
          { subjectCode: 'BTCS303', subjectName: 'Computer Organization & Architecture', credits: 3, grade: 'A', status: 'Pass' },
          { subjectCode: 'BTCS304', subjectName: 'Discrete Mathematics', credits: 4, grade: 'A+', status: 'Pass' },
          { subjectCode: 'BTCS305', subjectName: 'Digital Electronics', credits: 3, grade: 'A', status: 'Pass' },
        ],
      },
    ],
  };
}
