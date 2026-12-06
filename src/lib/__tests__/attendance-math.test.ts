import { describe, expect, it } from 'vitest';
import {
  computeAttendanceStats,
  deriveSubjectsAndTrend,
  isSameAsStudentName,
  sanitizeFacultyName,
} from '@/lib/attendance-math';
import type { PortalSnapshot } from '@/types/portal';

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

  it('sanitizeFacultyName & isSameAsStudentName filter placeholders and student self-names', () => {
    expect(sanitizeFacultyName('TBA')).toBe('');
    expect(sanitizeFacultyName('Weekly Lec.')).toBe('');
    expect(sanitizeFacultyName('Faculty: Dr. Grace Hopper')).toBe('Dr. Grace Hopper');
    expect(isSameAsStudentName('Alex Student', '  alex   student ')).toBe(true);
    expect(isSameAsStudentName('Dr. Grace Hopper', 'Alex Student')).toBe(false);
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
});
