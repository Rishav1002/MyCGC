export type AttendanceStatus = 'safe' | 'warning' | 'critical';

export interface StudentIdentity {
  name: string;
  studentId: string;
  rollNo: string;
  enrollmentNo: string;
  program: string;
  semester: string;
  session: string;
  classSection: string;
  labBatch: string;
  instituteEmail: string;
  cgpa: string;
  photoDataUrl: string | null;
  verifiedAt: string;
}

export interface MentorInfo {
  name: string;
  department: string;
  contact: string;
  email: string;
  location: string;
}

export interface ProfileDetails {
  academic: Record<string, string>;
  personal: Record<string, string>;
  contact: Record<string, string>;
}

export interface LectureLogEntry {
  dateIso: string;
  dateLabel: string;
  index: number;
  subjectShort: string;
  lectureType: string;
  timeRange: string;
  status: 'Present' | 'Absent';
  facultyInitials: string;
}

export interface ChartDataPayload {
  subjects: string[];
  lab: number[];
  theory: number[];
  workshop: number[];
}

export interface SubjectAttendance {
  shortCode: string;
  courseCode: string;
  fullName: string;
  faculty: string;
  type: 'Theory' | 'Lab' | 'Workshop';
  present: number;
  absent: number;
  total: number;
  portalPct: number;
  syllabusPct?: number;
  weeklyDays?: string;
}

export interface RoutineSlot {
  index: number;
  dayIndex: number; // 0=Sun..6=Sat
  dayName: string;
  dateLabel?: string;
  subjectShort: string;
  subjectName: string;
  timeRange: string;
  startMins: number;
  endMins: number;
  lectureType: string;
  faculty: string;
  room: string;
  topic?: string;
}

export interface ExamDateItem {
  subjectShort: string;
  subjectCode: string;
  subjectName: string;
  dateStr: string;
  isoDate: string;
  fromTime: string;
  toTime: string;
  location: string;
  blockNo: string;
  examType: string;
}

export interface ExamSubjectScore {
  shortCode: string;
  subjectCode: string;
  fullName: string;
  totalMarks: number;
  obtainedMarks: number;
  status: string;
  isAbsent: boolean;
}

export interface ExamResultGroup {
  semester: string;
  examType: string; // MST-1, MST-2, etc.
  seatNo?: string;
  cpi?: string;
  spi?: string;
  subjects: ExamSubjectScore[];
}

export interface FeeItem {
  id: string;
  academicYear: string;
  semester: string;
  feeType: string;
  amount: number;
  receiptDate?: string;
  status: 'pending' | 'paid';
}

export type EventCategory = 'Placement' | 'Workshop' | 'Meeting' | 'Sports' | 'Event';

export interface CampusEvent {
  id: string;
  title: string;
  fromDate: string;
  startTime: string;
  toDate: string;
  endTime: string;
  isoDate: string;
  category: EventCategory;
}

export interface NoticeItem {
  id: string;
  title: string;
  date: string;
  category: string;
  downloadUrl?: string;
}

export interface HolidayItem {
  date: string;
  title: string;
}

export interface EContentItem {
  subject: string;
  title: string;
  docType: string;
  date: string;
  downloadUrl: string;
}

export interface AssignmentItem {
  id: string;
  subjectShort: string;
  title: string;
  description?: string;
  faculty?: string;
  assignedDate: string;
  dueDate: string;
  status: 'Submitted' | 'Pending' | string;
  marks?: string;
  semester?: string;
  downloadUrl?: string;
}

export interface SyllabusItem {
  subjectShort: string;
  unit: string;
  title: string;
  topics: string;
  status: string;
}

export interface AcademicSubjectHub {
  shortCode: string;
  courseCode: string;
  fullName: string;
  weeklyDays: string;
  syllabusPct: number;
  detailUrl: string;
  faculty?: string;
  semester?: string;
}

export interface SpiCpiEntry {
  semester: string;
  spi: number;
  cpi: number;
  status?: string;
}

export interface FinalResultSubject {
  subjectCode: string;
  subjectName: string;
  credits?: number;
  grade: string;
  status?: string;
}

export interface FinalProvisionalResult {
  semester: string;
  examSession?: string;
  sgpa?: string;
  cgpa?: string;
  status?: string;
  subjects: FinalResultSubject[];
  rawSummary?: string;
}

export interface LabManualItem {
  id: string;
  subjectShort: string;
  title: string;
  date?: string;
  docType?: string;
  downloadUrl?: string;
}

export interface TeachingSchemeItem {
  subjectShort: string;
  unitOrTopic: string;
  plannedDate?: string;
  completedDate?: string;
  lectures?: string;
  status: string;
}

export interface AcademicHubData {
  totalAssignments: number;
  submittedAssignments: number;
  subjects: AcademicSubjectHub[];
  recentContent: EContentItem[];
  assignments?: AssignmentItem[];
  syllabi?: SyllabusItem[];
  labManuals?: LabManualItem[];
  teachingSchemes?: TeachingSchemeItem[];
}

export interface SemesterArchiveRecord {
  semester: string;
  session?: string;
  semesterStart?: string;
  archivedAt: string;
  overallPortalPct: number;
  chartData: ChartDataPayload;
  dateLogs: Record<string, LectureLogEntry[]>;
  weeklyRoutine: RoutineSlot[];
  academicSubjects?: AcademicSubjectHub[];
  facultyBySubject?: Record<string, string>;
  exams?: ExamDateItem[];
  results?: ExamResultGroup[];
  finalResults?: FinalProvisionalResult[];
}

export interface PortalSnapshot {
  mode: 'live' | 'demo';
  syncedAt: string;
  identity: StudentIdentity;
  mentor: MentorInfo;
  profile: ProfileDetails;
  overallPortalPct: number;
  chartData: ChartDataPayload;
  todayLectures: LectureLogEntry[];
  yesterdayLectures: LectureLogEntry[];
  dateLogs: Record<string, LectureLogEntry[]>;
  weeklyRoutine: RoutineSlot[];
  dailyRoutine: RoutineSlot[];
  exams: ExamDateItem[];
  results: ExamResultGroup[];
  fees: FeeItem[];
  events: CampusEvent[];
  notices: NoticeItem[];
  holidays: HolidayItem[];
  academic: AcademicHubData;
  facultyBySubject?: Record<string, string>;
  spiCpiHistory?: SpiCpiEntry[];
  finalResults?: FinalProvisionalResult[];
  resultSemesters?: string[];
  semesterArchives?: Record<string, SemesterArchiveRecord>;
}

export type SubjectSortOrder = 'default' | 'low-high' | 'high-low';

export type ThemeMode = 'auto' | 'dark' | 'light';

export type NavPage =
  | 'today'
  | 'attendance'
  | 'routine'
  | 'more'
  | 'marks'
  | 'datesheet'
  | 'fees'
  | 'academic'
  | 'events'
  | 'profile'
  | 'settings';

export interface UserSettings {
  attendanceGoal: number;
  subjectSort: SubjectSortOrder;
  theme: ThemeMode;
  showFeeAlert: boolean;
  autoRefreshOnOpen: boolean;
  semesterStart: string;
}

export interface SyncModuleStatus {
  chartData: boolean;
  weeklyRoutine: boolean;
  dailyRoutine: boolean;
  profile: boolean;
  fees: boolean;
  results: boolean;
  exams: boolean;
  notices: boolean;
  holidays: boolean;
  academic: boolean;
  subjectDetails: boolean;
  finalResults?: boolean;
}
