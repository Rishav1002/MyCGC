import { describe, expect, it } from 'vitest';
import {
  getExamTimingInfo,
  getSemesterNumber,
  normalizeSemesterLabel,
} from '@/lib/attendance-math';
import {
  detectSemesterRollover,
  mergeExamDatesheets,
  mergeExamResultGroups,
  mergeFinalResults,
  mergeSpiCpiHistory,
} from '@/lib/semester-archive';
import type { ExamDateItem, PortalSnapshot } from '@/types/portal';

function makeBaseSnapshot(overrides: Partial<PortalSnapshot> = {}): PortalSnapshot {
  return {
    mode: 'demo',
    syncedAt: '2026-12-26T00:00:00.000Z',
    identity: {
      name: 'Alex Student',
      studentId: 'DEMO001',
      rollNo: '',
      enrollmentNo: '',
      program: 'MCA',
      semester: 'SEM 1',
      session: '2026-27',
      classSection: '',
      labBatch: '',
      instituteEmail: '',
      cgpa: '8.40',
      photoDataUrl: null,
      verifiedAt: '2026-12-26T00:00:00.000Z',
    },
    mentor: { name: '', department: '', contact: '', email: '', location: '' },
    profile: { academic: {}, personal: {}, contact: {} },
    overallPortalPct: 84.5,
    chartData: {
      subjects: ['CS101'],
      lab: [0],
      theory: [84.5],
      workshop: [0],
    },
    todayLectures: [],
    yesterdayLectures: [],
    dateLogs: {
      '2026-10-01': [
        {
          dateIso: '2026-10-01',
          dateLabel: '01/10/2026',
          index: 1,
          subjectShort: 'CS101',
          lectureType: 'T',
          timeRange: '09:30-10:20',
          status: 'Present',
          facultyInitials: 'AB',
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
    ...overrides,
  };
}

describe('semester labels, rollover detection, and exam timing', () => {
  it('normalizes and orders semester labels consistently', () => {
    expect(normalizeSemesterLabel('SEMESTER - 1')).toBe('Sem 1');
    expect(normalizeSemesterLabel('sem 02')).toBe('Sem 2');
    expect(normalizeSemesterLabel('3')).toBe('Sem 3');
    expect(getSemesterNumber('Sem 10')).toBe(10);
    expect(getSemesterNumber('Sem 2')).toBe(2);
  });

  it('computes upcoming, live, and completed states for exams across time', () => {
    const exam: ExamDateItem = {
      examType: 'End Sem',
      subjectCode: 'CS101',
      subjectName: 'Algorithms',
      subjectShort: 'CS101',
      dateStr: '26/12/2026',
      isoDate: '2026-12-26',
      fromTime: '09:30 AM',
      toTime: '12:30 PM',
      location: 'Block 3',
      blockNo: '3',
    };

    const dayBefore = getExamTimingInfo(exam, new Date('2026-12-25T15:00:00'));
    expect(dayBefore.state).toBe('upcoming');
    expect(dayBefore.daysAway).toBe(1);

    const earlierToday = getExamTimingInfo(exam, new Date('2026-12-26T08:00:00'));
    expect(earlierToday.state).toBe('upcoming');
    expect(earlierToday.daysAway).toBe(0);

    const duringExam = getExamTimingInfo(exam, new Date('2026-12-26T11:00:00'));
    expect(duringExam.state).toBe('live');
    expect(duringExam.minsRemaining).toBe(90);
    expect(duringExam.progressPct).toBeCloseTo(50, 1);

    const afterExam = getExamTimingInfo(exam, new Date('2026-12-26T12:30:00'));
    expect(afterExam.state).toBe('completed');
    expect(afterExam.progressPct).toBe(100);

    const nextDay = getExamTimingInfo(exam, new Date('2026-12-27T09:00:00'));
    expect(nextDay.state).toBe('completed');
  });

  it('detects Sem 1 -> Sem 2 rollover and merges historical results/exams without losing old semesters', () => {
    const sem1Snap = makeBaseSnapshot({
      results: [
        {
          semester: 'SEMESTER - 1',
          examType: 'MST-1',
          spi: '8.40',
          subjects: [
            {
              shortCode: 'CS101',
              subjectCode: 'CS101',
              fullName: 'Algorithms',
              obtainedMarks: 18,
              totalMarks: 20,
              status: 'Pass',
              isAbsent: false,
            },
          ],
        },
      ],
      finalResults: [
        {
          semester: 'SEM 1',
          sgpa: '8.40',
          cgpa: '8.40',
          subjects: [
            {
              subjectCode: 'CS101',
              subjectName: 'Algorithms',
              grade: 'A+',
            },
          ],
        },
      ],
      exams: [
        {
          examType: 'End Sem',
          subjectCode: 'CS101',
          subjectName: 'Algorithms',
          subjectShort: 'CS101',
          dateStr: '10/12/2026',
          isoDate: '2026-12-10',
          fromTime: '09:30 AM',
          toTime: '12:30 PM',
          location: 'Block 3',
          blockNo: '3',
        },
      ],
    });

    const sem2Fresh = makeBaseSnapshot({
      identity: { ...sem1Snap.identity, semester: 'SEM 2' },
      overallPortalPct: 0,
      chartData: { subjects: [], lab: [], theory: [], workshop: [] },
      dateLogs: {},
      results: [],
      finalResults: [],
      exams: [
        {
          examType: 'MST-1',
          subjectCode: 'CS201',
          subjectName: 'Operating Systems',
          subjectShort: 'CS201',
          dateStr: '15/03/2027',
          isoDate: '2027-03-15',
          fromTime: '10:00 AM',
          toTime: '11:30 AM',
          location: 'Block 2',
          blockNo: '2',
        },
      ],
    });

    const rollover = detectSemesterRollover(sem1Snap, sem2Fresh);
    expect(rollover).toEqual({
      semChanged: true,
      subjectsChanged: false,
      freshResetToZero: true,
    });

    const sameSem = detectSemesterRollover(sem1Snap, sem1Snap);
    expect(sameSem).toEqual({
      semChanged: false,
      subjectsChanged: false,
      freshResetToZero: false,
    });

    // Disjoint subject rollover even when identity.semester already flipped to Sem 2 weeks earlier
    const sem2WithSem1Subjects = makeBaseSnapshot({
      identity: { ...sem1Snap.identity, semester: 'SEM 2' },
      chartData: {
        subjects: ['CPS', 'ADSA', 'FAI'],
        lab: [0, 0, 0],
        theory: [88, 82, 91],
        workshop: [0, 0, 0],
      },
    });
    const sem2WithSem2Subjects = makeBaseSnapshot({
      identity: { ...sem1Snap.identity, semester: 'SEM 2' },
      chartData: {
        subjects: ['OT', 'IML', 'BDT'],
        lab: [0, 0, 0],
        theory: [100, 100, 0],
        workshop: [0, 0, 0],
      },
    });
    const disjointRollover = detectSemesterRollover(
      sem2WithSem1Subjects,
      sem2WithSem2Subjects,
    );
    expect(disjointRollover).toEqual({
      semChanged: false,
      subjectsChanged: true,
      freshResetToZero: false,
    });

    const mergedResults = mergeExamResultGroups(sem1Snap.results, sem2Fresh.results);
    expect(mergedResults).toHaveLength(1);
    expect(mergedResults[0].semester).toBe('Sem 1');

    const mergedFinal = mergeFinalResults(sem1Snap.finalResults, sem2Fresh.finalResults);
    expect(mergedFinal).toHaveLength(1);
    expect(mergedFinal[0].semester).toBe('Sem 1');

    const mergedSpi = mergeSpiCpiHistory(
      [{ semester: 'SEM 2', spi: 8.8, cpi: 8.6 }],
      [{ semester: 'SEM 1', spi: 8.4, cpi: 8.4 }],
    );
    expect(mergedSpi.map((s) => s.semester)).toEqual(['Sem 1', 'Sem 2']);

    const mergedExams = mergeExamDatesheets(sem1Snap.exams, sem2Fresh.exams);
    expect(mergedExams.map((e) => e.subjectCode)).toEqual(['CS101', 'CS201']);
  });

  it('replaces rescheduled future exams while preserving past exams on Full Sync', () => {
    const prevExams: ExamDateItem[] = [
      {
        examType: 'End Sem',
        subjectCode: 'CS101',
        subjectName: 'Algorithms',
        subjectShort: 'CS101',
        dateStr: '10/12/2026',
        isoDate: '2026-12-10',
        fromTime: '09:30 AM',
        toTime: '12:30 PM',
        location: 'Block 3',
        blockNo: '3',
      },
      {
        examType: 'MST-1',
        subjectCode: 'CS201',
        subjectName: 'Operating Systems',
        subjectShort: 'CS201',
        dateStr: '15/03/2027',
        isoDate: '2027-03-15',
        fromTime: '10:00 AM',
        toTime: '11:30 AM',
        location: 'Block 2',
        blockNo: '2',
      },
      {
        examType: 'MST-1',
        subjectCode: 'CS202',
        subjectName: 'DBMS',
        subjectShort: 'CS202',
        dateStr: '16/03/2027',
        isoDate: '2027-03-16',
        fromTime: '10:00 AM',
        toTime: '11:30 AM',
        location: 'Block 2',
        blockNo: '2',
      },
    ];

    const rescheduledFresh: ExamDateItem[] = [
      {
        ...prevExams[1],
        dateStr: '20/03/2027',
        isoDate: '2027-03-20',
      },
      prevExams[2],
    ];

    const merged = mergeExamDatesheets(prevExams, rescheduledFresh, {
      replaceUpcoming: true,
      todayIso: '2027-01-01',
    });

    expect(merged.map((e) => `${e.subjectCode}@${e.isoDate}`)).toEqual([
      'CS101@2026-12-10',
      'CS202@2027-03-16',
      'CS201@2027-03-20',
    ]);

    // When fresh is empty, existing upcoming exams must remain preserved
    const mergedWithEmptyFresh = mergeExamDatesheets(prevExams, [], {
      replaceUpcoming: true,
      todayIso: '2027-01-01',
    });
    expect(mergedWithEmptyFresh).toHaveLength(3);
  });

  it('overwrites existing (semester, examType) groups cleanly with updated or newly added subjects', () => {
    const prevResults = [
      {
        semester: 'SEM 1',
        examType: 'End-Sem',
        spi: '8.10',
        subjects: [
          {
            shortCode: 'CS101',
            subjectCode: 'CS101',
            fullName: 'Algorithms',
            obtainedMarks: 40,
            totalMarks: 60,
            status: 'Pass',
            isAbsent: false,
          },
        ],
      },
    ];

    const freshResults = [
      {
        semester: 'SEMESTER - 1',
        examType: 'End-Sem',
        spi: '8.75',
        subjects: [
          {
            shortCode: 'CS101',
            subjectCode: 'CS101',
            fullName: 'Algorithms',
            obtainedMarks: 52,
            totalMarks: 60,
            status: 'Pass',
            isAbsent: false,
          },
          {
            shortCode: 'CS102',
            subjectCode: 'CS102',
            fullName: 'Discrete Math',
            obtainedMarks: 49,
            totalMarks: 60,
            status: 'Pass',
            isAbsent: false,
          },
        ],
      },
    ];

    const merged = mergeExamResultGroups(prevResults, freshResults);
    expect(merged).toHaveLength(1);
    expect(merged[0].semester).toBe('Sem 1');
    expect(merged[0].spi).toBe('8.75');
    expect(merged[0].subjects).toHaveLength(2);
    expect(merged[0].subjects[0].obtainedMarks).toBe(52);
    expect(merged[0].subjects[1].subjectCode).toBe('CS102');
  });
});
