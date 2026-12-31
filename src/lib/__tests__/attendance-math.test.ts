import { describe, expect, it } from 'vitest';
import {
  computeAttendanceStats,
  computeElapsedAttendanceDays,
  deriveSubjectsAndTrend,
  getSemesterNumber,
  hasEndSemExamsFinished,
  isBetterFacultyName,
  isSameAsStudentName,
  normalizeSemesterLabel,
  sanitizeFacultyName,
} from '@/lib/attendance-math';
import type { ExamDateItem, PortalSnapshot } from '@/types/portal';

describe('attendance-math calculations and faculty sanitization', () => {
  it('computeAttendanceStats handles 0-class division guard, 75% target, and custom targets', () => {
    const empty = computeAttendanceStats(0, 0, 75);
    expect(empty).toEqual({
      pct: 0,
      missed: 0,
      safeToSkip: 0,
      mustAttend: 0,
      status: 'critical',
    });

    // 15/20 = 75% -> 0 safeToSkip, 0 mustAttend, warning ("Edge")
    const onGoal = computeAttendanceStats(15, 20, 75);
    expect(onGoal.pct).toBe(75);
    expect(onGoal.safeToSkip).toBe(0);
    expect(onGoal.mustAttend).toBe(0);
    expect(onGoal.status).toBe('warning');

    // 18/20 = 90% against 75% -> floor((18 - 0.75*20)/0.75) = 4 safeToSkip
    const safe = computeAttendanceStats(18, 20, 75);
    expect(safe.safeToSkip).toBe(4);
    expect(safe.mustAttend).toBe(0);
    expect(safe.status).toBe('safe');

    // 14/20 = 70% against 80% -> ceil((0.8*20 - 14)/0.2) = 10 classes needed
    const recover = computeAttendanceStats(14, 20, 80);
    expect(recover.safeToSkip).toBe(0);
    expect(recover.mustAttend).toBe(10);
    expect(recover.status).toBe('critical');
  });

  it('sanitizeFacultyName & isSameAsStudentName filter placeholders, dates, documents, digits, and student self-names', () => {
    expect(sanitizeFacultyName('TBA')).toBe('');
    expect(sanitizeFacultyName('Weekly Lec.')).toBe('');
    expect(sanitizeFacultyName('Submit By 6th Oct')).toBe('');
    expect(sanitizeFacultyName('Lab Manual')).toBe('');
    expect(sanitizeFacultyName('Unit 4 Notes')).toBe('');
    expect(sanitizeFacultyName('Faculty 2026')).toBe('');
    expect(sanitizeFacultyName('Faculty: Dr. Grace Hopper')).toBe('Dr. Grace Hopper');
    expect(sanitizeFacultyName('DR. HARMEET KAUR')).toBe('DR. HARMEET KAUR');
    expect(sanitizeFacultyName("Mr. O'Connor")).toBe("Mr. O'Connor");
    expect(sanitizeFacultyName('Prof. A. K. Sharma')).toBe('Prof. A. K. Sharma');
    expect(isSameAsStudentName('Alex Student', '  alex   student ')).toBe(true);
    expect(isSameAsStudentName('Dr. Grace Hopper', 'Alex Student')).toBe(false);
  });

  it('isBetterFacultyName prefers honorific-prefixed full names over longer non-honorific names', () => {
    expect(isBetterFacultyName('Dr. Harmeet Kaur', 'Harmeet Kaur Sand')).toBe(true);
    expect(isBetterFacultyName('Harmeet Kaur Sand', 'Dr. Harmeet Kaur')).toBe(false);
    expect(isBetterFacultyName('Dr. Harmeet Kaur', 'HK')).toBe(true);
    expect(isBetterFacultyName('Submit By 6th Oct', 'Dr. Harmeet Kaur')).toBe(false);
  });

  it('deriveSubjectsAndTrend combines chartData, dateLogs, and weeklyRoutine while filtering student name', () => {
    const snap: PortalSnapshot = {
      mode: 'demo',
      syncedAt: '2026-12-06T00:00:00.000Z',
      identity: {
        name: 'Alex Student',
        studentId: 'DEMO100',
        rollNo: '',
        enrollmentNo: '',
        program: 'B.Tech',
        semester: 'SEM 1',
        session: '2026-27',
        classSection: '',
        labBatch: '',
        instituteEmail: '',
        cgpa: '8.5',
        photoDataUrl: null,
        verifiedAt: '2026-12-06T00:00:00.000Z',
      },
      mentor: { name: '', department: '', contact: '', email: '', location: '' },
      profile: { academic: {}, personal: {}, contact: {} },
      overallPortalPct: 75,
      chartData: {
        subjects: ['CS101', 'CS101L'],
        lab: [0, 100],
        theory: [50, 0],
        workshop: [0, 0],
      },
      todayLectures: [],
      yesterdayLectures: [],
      dateLogs: {
        '2026-12-04': [
          {
            dateIso: '2026-12-04',
            dateLabel: '04/12/2026',
            index: 1,
            subjectShort: 'CS101',
            lectureType: 'T',
            timeRange: '09:30-10:20',
            status: 'Present',
            facultyInitials: 'AL',
          },
          {
            dateIso: '2026-12-04',
            dateLabel: '04/12/2026',
            index: 2,
            subjectShort: 'CS101L',
            lectureType: 'L',
            timeRange: '10:30-12:10',
            status: 'Present',
            facultyInitials: 'AL',
          },
        ],
        '2026-12-05': [
          {
            dateIso: '2026-12-05',
            dateLabel: '05/12/2026',
            index: 1,
            subjectShort: 'CS101',
            lectureType: 'T',
            timeRange: '09:30-10:20',
            status: 'Absent',
            facultyInitials: 'AL',
          },
        ],
      },
      weeklyRoutine: [
        {
          index: 1,
          dayIndex: 5,
          dayName: 'Friday',
          subjectShort: 'CS101',
          subjectName: 'Algorithms',
          timeRange: '09:30-10:20',
          startMins: 570,
          endMins: 620,
          lectureType: 'Theory',
          faculty: 'Dr. Ada Lovelace',
          room: 'B3-201',
        },
        {
          index: 2,
          dayIndex: 5,
          dayName: 'Friday',
          subjectShort: 'CS101L',
          subjectName: 'Algorithms Lab',
          timeRange: '10:30-12:10',
          startMins: 630,
          endMins: 730,
          lectureType: 'Lab',
          faculty: 'Alex Student',
          room: 'Lab-1',
        },
      ],
      dailyRoutine: [],
      exams: [],
      results: [],
      fees: [],
      events: [],
      notices: [],
      holidays: [],
      academic: {
        totalAssignments: 0,
        submittedAssignments: 0,
        subjects: [
          {
            shortCode: 'CS101',
            courseCode: 'BT101',
            fullName: 'Algorithms',
            weeklyDays: '3/wk',
            syllabusPct: 80,
            detailUrl: '#',
          },
        ],
        recentContent: [],
      },
    };

    const derived = deriveSubjectsAndTrend(snap);
    expect(derived.overallPresent).toBe(2);
    expect(derived.overallTotal).toBe(3);
    expect(derived.trend).toHaveLength(2);
    expect(derived.trend[0].pct).toBe(100);
    expect(derived.trend[1].pct).toBe(66.67);

    const cs101 = derived.subjects.find((s) => s.shortCode === 'CS101');
    const cs101l = derived.subjects.find((s) => s.shortCode === 'CS101L');
    expect(cs101?.faculty).toBe('Dr. Ada Lovelace');
    expect(cs101l?.faculty).not.toBe('Alex Student');
    expect(cs101l?.faculty).toBe('Dr. Ada Lovelace');
  });

  it('deriveSubjectsAndTrend filters out previous-semester dateLogs before semesterStart', () => {
    const snap: PortalSnapshot = {
      mode: 'demo',
      syncedAt: '2027-01-12T00:00:00.000Z',
      identity: {
        name: 'Alex Student',
        studentId: 'DEMO001',
        rollNo: '',
        enrollmentNo: '',
        program: 'MCA',
        semester: 'SEM 2',
        session: '2026-27',
        classSection: '',
        labBatch: '',
        instituteEmail: '',
        cgpa: '8.5',
        photoDataUrl: null,
        verifiedAt: '2027-01-12T00:00:00.000Z',
      },
      mentor: { name: '', department: '', contact: '', email: '', location: '' },
      profile: { academic: {}, personal: {}, contact: {} },
      overallPortalPct: 100,
      chartData: {
        subjects: ['IML'],
        lab: [0],
        theory: [100],
        workshop: [0],
      },
      todayLectures: [],
      yesterdayLectures: [],
      dateLogs: {
        '2026-11-15': [
          {
            dateIso: '2026-11-15',
            dateLabel: '15/11/2026',
            index: 1,
            subjectShort: 'ADSA',
            lectureType: 'T',
            timeRange: '09:30-10:20',
            status: 'Absent',
            facultyInitials: 'HK',
          },
        ],
        '2027-01-10': [
          {
            dateIso: '2027-01-10',
            dateLabel: '10/01/2027',
            index: 1,
            subjectShort: 'IML',
            lectureType: 'T',
            timeRange: '10:20-11:10',
            status: 'Present',
            facultyInitials: 'SM',
          },
        ],
        '2027-01-11': [
          {
            dateIso: '2027-01-11',
            dateLabel: '11/01/2027',
            index: 1,
            subjectShort: 'IML',
            lectureType: 'T',
            timeRange: '10:20-11:10',
            status: 'Present',
            facultyInitials: 'SM',
          },
        ],
      },
      weeklyRoutine: [],
      dailyRoutine: [],
      exams: [],
      results: [],
      fees: [],
      events: [],
      notices: [],
      holidays: [],
      academic: {
        totalAssignments: 0,
        submittedAssignments: 0,
        subjects: [],
        recentContent: [],
      },
    };

    const filtered = deriveSubjectsAndTrend(snap, '2027-01-10');
    expect(filtered.overallPresent).toBe(2);
    expect(filtered.overallTotal).toBe(2);
    expect(filtered.trend.map((t) => t.dateIso)).toEqual(['2027-01-10', '2027-01-11']);
    expect(filtered.subjects.map((s) => s.shortCode)).toEqual(['IML']);
  });

  it('hasEndSemExamsFinished ignores MST exams and previous semesters before semesterStart', () => {
    const baseExam: Omit<ExamDateItem, 'examType' | 'isoDate' | 'dateStr'> = {
      subjectShort: 'CS101',
      subjectCode: 'CS101',
      subjectName: 'Algorithms',
      fromTime: '09:30 AM',
      toTime: '12:30 PM',
      location: 'Block 3',
      blockNo: '3',
    };

    const now = new Date('2027-02-01T10:00:00');

    // MST-only completed exams must never trigger the save banner
    expect(
      hasEndSemExamsFinished(
        [{ ...baseExam, examType: 'MST-1', isoDate: '2027-01-15', dateStr: '15/01/2027' }],
        '2027-01-10',
        now,
      ),
    ).toBe(false);

    // Previous semester's completed end-sem exams before semesterStart must not trigger
    expect(
      hasEndSemExamsFinished(
        [{ ...baseExam, examType: 'End Sem', isoDate: '2026-12-10', dateStr: '10/12/2026' }],
        '2027-01-10',
        now,
      ),
    ).toBe(false);

    // Mix of completed and upcoming current-semester end-sem exams -> false
    expect(
      hasEndSemExamsFinished(
        [
          { ...baseExam, examType: 'End Sem', isoDate: '2027-01-25', dateStr: '25/01/2027' },
          { ...baseExam, examType: 'End Sem', isoDate: '2027-02-05', dateStr: '05/02/2027' },
        ],
        '2027-01-10',
        now,
      ),
    ).toBe(false);

    // All current-semester end-sem exams completed -> true
    expect(
      hasEndSemExamsFinished(
        [
          { ...baseExam, examType: 'End Sem', isoDate: '2026-12-10', dateStr: '10/12/2026' },
          { ...baseExam, examType: 'End Sem', isoDate: '2027-01-25', dateStr: '25/01/2027' },
        ],
        '2027-01-10',
        now,
      ),
    ).toBe(true);
  });

  it('supports numeric, ordinal, and Roman numeral semester labels from Sem 1 through Sem 10', () => {
    const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
    const ordinals = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

    for (let n = 1; n <= 8; n++) {
      expect(getSemesterNumber(`Sem ${n}`)).toBe(n);
      expect(normalizeSemesterLabel(`Sem ${n}`)).toBe(`Sem ${n}`);
      expect(normalizeSemesterLabel(`${ordinals[n - 1]} Semester`)).toBe(`Sem ${n}`);
      expect(getSemesterNumber(`${ordinals[n - 1]} Semester`)).toBe(n);
    }

    romans.forEach((rom, idx) => {
      const expected = idx + 1;
      expect(getSemesterNumber(`SEM ${rom}`)).toBe(expected);
      expect(normalizeSemesterLabel(`SEM ${rom}`)).toBe(`Sem ${expected}`);
    });
  });

  it('computeElapsedAttendanceDays counts inclusively from the first recorded lecture day', () => {
    expect(computeElapsedAttendanceDays([], '2026-12-31')).toBe(0);
    expect(computeElapsedAttendanceDays(['2026-12-31'], '2026-12-31')).toBe(1);
    // First lecture Aug 18 to Dec 31 = 136 days inclusive (not inflated by Jul 15 semesterStart)
    expect(computeElapsedAttendanceDays(['2026-08-18', '2026-12-30'], '2026-12-31')).toBe(136);
    // Out-of-order dates + duplicate date entries
    expect(
      computeElapsedAttendanceDays(['2026-12-20', '2026-12-10', '2026-12-10'], '2026-12-20'),
    ).toBe(11);
    // Future-dated log guard falls back to unique lecture-day count
    expect(computeElapsedAttendanceDays(['2027-01-10', '2027-01-11'], '2027-01-01')).toBe(2);
  });
});
