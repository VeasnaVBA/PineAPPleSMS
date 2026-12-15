import { db } from '../database/db.js';
import { ClassService } from './classService.js';
import { SubjectService } from './subjectService.js';
import { authService } from './authService.js';
import { syncStateManager } from './syncStateManager.js';
import { SettingsService } from './settingsService.js';
import { normalizeStudentRecord } from './studentService.js';
import { clearResourceMemoryCache } from './resourceService.js';

export const EVALUATION_PERIODS = [
  // Months Jan to Dec
  { id: 'January', nameKm: 'មករា', nameEn: 'January', group: 'month' },
  { id: 'February', nameKm: 'កុម្ភៈ', nameEn: 'February', group: 'month' },
  { id: 'March', nameKm: 'មីនា', nameEn: 'March', group: 'month' },
  { id: 'April', nameKm: 'មេសា', nameEn: 'April', group: 'month' },
  { id: 'May', nameKm: 'ឧសភា', nameEn: 'May', group: 'month' },
  { id: 'June', nameKm: 'មិថុនា', nameEn: 'June', group: 'month' },
  { id: 'July', nameKm: 'កក្កដា', nameEn: 'July', group: 'month' },
  { id: 'August', nameKm: 'សីហា', nameEn: 'August', group: 'month' },
  { id: 'September', nameKm: 'កញ្ញា', nameEn: 'September', group: 'month' },
  { id: 'October', nameKm: 'តុលា', nameEn: 'October', group: 'month' },
  { id: 'November', nameKm: 'វិច្ឆិកា', nameEn: 'November', group: 'month' },
  { id: 'December', nameKm: 'ធ្នូ', nameEn: 'December', group: 'month' },
  // Assessments requested by user
  { id: 'First Test', nameKm: 'តេស្តដើមឆ្នាំ', nameEn: 'First Test', group: 'exam' },
  { id: 'Semester 1', nameKm: 'ឆមាសទី១', nameEn: 'Semester 1', group: 'exam' },
  { id: 'Semester 1 Exam', nameKm: 'ប្រឡងឆមាសទី១', nameEn: 'Semester 1 Exam', group: 'exam' },
  { id: 'Semester 2', nameKm: 'ឆមាសទី២', nameEn: 'Semester 2', group: 'exam' },
  { id: 'Semester 2 Exam', nameKm: 'ប្រឡងឆមាសទី២', nameEn: 'Semester 2 Exam', group: 'exam' },
  { id: 'Annual', nameKm: 'ប្រចាំឆ្នាំ', nameEn: 'Annual', group: 'exam' }
];

export const DEFAULT_MONTHLY_COEFFICIENTS = {
  'January': 10,
  'February': 10,
  'March': 10,
  'April': 10,
  'May': 10,
  'June': 10,
  'July': 10,
  'August': 10,
  'September': 10,
  'October': 10,
  'November': 10,
  'December': 10,
  'First Test': 10,
  'Semester 1': 20,
  'Semester 1 Exam': 20,
  'Semester 2': 20,
  'Semester 2 Exam': 20,
  'Annual': 2
};

/**
 * Helper to determine if a student is active (excludes Inactive, Dropout, Transferred, Graduated, etc.)
 */
export function isStudentActive(s) {
  if (!s) return false;
  const statusStr = String(s.status || '').trim().toLowerCase();
  const rawStatus = String(s.status || '').trim();
  const isInactive = statusStr === 'inactive' || 
    statusStr === 'dropout' || 
    statusStr === 'dropped' || 
    statusStr === 'left' || 
    statusStr === 'graduated' || 
    statusStr === 'transferred' ||
    rawStatus.includes('អសកម្ម') || 
    rawStatus.includes('បោះបង់') || 
    rawStatus.includes('ឈប់រៀន') || 
    rawStatus.includes('ផ្អាក') ||
    Boolean(s.dropoutDate || s.dropoutReason);

  if (isInactive) return false;

  // If status is explicitly specified, verify it's Active / សកម្ម
  if (s.status && statusStr !== 'active' && !rawStatus.includes('សកម្ម')) {
    return false;
  }
  return true;
}

export const ScoreService = {
  isStudentActive(student) {
    return isStudentActive(student);
  },

  getEvaluationPeriods() {
    return EVALUATION_PERIODS;
  },

  isSemesterPeriod(period) {
    return period === 'Semester 1' || period === 'Semester 2';
  },

  isAnnualPeriod(period) {
    return period === 'Annual';
  },

  isSemesterExamPeriod(period) {
    return period === 'Semester 1 Exam' || period === 'Semester 2 Exam' ||
           period === 'ប្រឡងឆមាសទី១' || period === 'ប្រឡងឆមាសទី២';
  },

  getCorrespondingExamPeriod(period) {
    if (period === 'Semester 1' || period === 'ឆមាសទី១' || period === 'ឆមាស១') return 'Semester 1 Exam';
    if (period === 'Semester 2' || period === 'ឆមាសទី២' || period === 'ឆមាស២') return 'Semester 2 Exam';
    return null;
  },

  /**
   * Fetch active students' semester exam average for Semester 1 Exam or Semester 2 Exam.
   * Returns a Map of studentId -> average.
   */
  async getStudentAveragesForExam(classId, academicYear, examPeriod) {
    if (!examPeriod) return new Map();
    try {
      let periodId = examPeriod;
      if (examPeriod === 'Semester 1') periodId = 'Semester 1 Exam';
      if (examPeriod === 'Semester 2') periodId = 'Semester 2 Exam';

      const sheet = await this.getMasterScoreSheet({ classId, academicYear, period: periodId });
      const map = new Map();
      (sheet.rows || []).forEach(r => {
        const hasScores = Object.values(r.subjectScores || {}).some(v => v !== null && v !== undefined && v !== '');
        if (hasScores && r.average !== null && r.average !== undefined && r.average !== '' && !isNaN(Number(r.average))) {
          const val = Number(r.average);
          map.set(r.studentId, val);
          if (r.studentNumber) map.set(r.studentNumber, val);
        } else {
          map.set(r.studentId, null);
          if (r.studentNumber) map.set(r.studentNumber, null);
        }
      });

      // If no scores found under English ID, fallback to Khmer assessment names
      const hasAnyScore = Array.from(map.values()).some(v => v !== null && v !== undefined);
      if (!hasAnyScore) {
        const altPeriod = (periodId === 'Semester 1 Exam') ? 'ប្រឡងឆមាសទី១' : ((periodId === 'Semester 2 Exam') ? 'ប្រឡងឆមាសទី២' : null);
        if (altPeriod) {
          const altSheet = await this.getMasterScoreSheet({ classId, academicYear, period: altPeriod });
          (altSheet.rows || []).forEach(r => {
            const hasScores = Object.values(r.subjectScores || {}).some(v => v !== null && v !== undefined && v !== '');
            if (hasScores && r.average !== null && r.average !== undefined && r.average !== '' && !isNaN(Number(r.average))) {
              const val = Number(r.average);
              map.set(r.studentId, val);
              if (r.studentNumber) map.set(r.studentNumber, val);
            }
          });
        }
      }
      return map;
    } catch (e) {
      console.warn(`Failed to fetch student averages for exam ${examPeriod}:`, e);
      return new Map();
    }
  },

  /**
   * Fetch active students' semester average for Semester 1 or Semester 2.
   * Returns a Map of studentId -> average.
   */
  async getStudentAveragesForSemester(classId, academicYear, semester) {
    if (!semester) return new Map();
    try {
      const sheet = await this.getMasterScoreSheet({ classId, academicYear, period: semester });
      const map = new Map();
      (sheet.rows || []).forEach(r => {
        const hasScores = (Number(r.total) > 0) || (r.monthScores && Object.values(r.monthScores).some(v => v !== null && v !== undefined && v !== ''));
        if (hasScores && r.average !== null && r.average !== undefined && r.average !== '' && !isNaN(Number(r.average))) {
          map.set(r.studentId, Number(r.average));
        } else {
          map.set(r.studentId, null);
        }
      });
      return map;
    } catch (e) {
      console.warn(`Failed to fetch student averages for ${semester}:`, e);
      return new Map();
    }
  },

  /**
   * Fetch active students' monthly average for a specific month in a class.
   * Returns a Map of studentId -> average.
   */
  async getStudentAveragesForMonth(classId, academicYear, monthId) {
    if (!monthId) return new Map();
    try {
      const sheet = await this.getMasterScoreSheet({ classId, academicYear, period: monthId });
      const map = new Map();
      (sheet.rows || []).forEach(r => {
        const hasScores = Object.values(r.subjectScores || {}).some(v => v !== null && v !== undefined && v !== '');
        if (hasScores && r.average !== null && r.average !== undefined) {
          map.set(r.studentId, Number(r.average));
        } else {
          map.set(r.studentId, null);
        }
      });
      return map;
    } catch (e) {
      console.warn(`Failed to fetch student averages for month ${monthId}:`, e);
      return new Map();
    }
  },

  async getMonthlyCoefficients() {
    try {
      const fromDb = await SettingsService.get('monthly_coefficients');
      if (fromDb && typeof fromDb === 'object') {
        const res = { ...DEFAULT_MONTHLY_COEFFICIENTS, ...fromDb };
        if (Number(res.Annual) === 20) res.Annual = 2;
        return res;
      }
    } catch (_) {}
    return { ...DEFAULT_MONTHLY_COEFFICIENTS };
  },

  getCachedMonthlyCoefficients() {
    return { ...DEFAULT_MONTHLY_COEFFICIENTS };
  },

  async saveMonthlyCoefficients(coefficients) {
    try {
      const merged = { ...DEFAULT_MONTHLY_COEFFICIENTS, ...coefficients };
      await SettingsService.set('monthly_coefficients', merged);
      return merged;
    } catch (e) {
      console.warn('Failed to save monthly coefficients:', e);
      return coefficients;
    }
  },

  async getCoefficientForPeriod(period) {
    if (period === 'Annual') return 2;
    const map = await this.getMonthlyCoefficients();
    const val = Number(map[period]);
    return (val && val > 0) ? val : (period && period.includes('Semester') ? 20 : 10);
  },

  getCachedCoefficientForPeriod(period) {
    if (period === 'Annual') return 2;
    const map = this.getCachedMonthlyCoefficients();
    const val = Number(map[period]);
    return (val && val > 0) ? val : (period && period.includes('Semester') ? 20 : 10);
  },

  async getSubjects() {
    try {
      const list = await SubjectService.getAll();
      if (Array.isArray(list) && list.length > 0) {
        return list.map(s => ({
          id: s.id,
          code: s.code,
          nameEn: s.nameEn || s.name,
          nameKm: s.name,
          maxScore: s.maxScore || 100,
          scoreByGrade: s.scoreByGrade || {}
        }));
      }
    } catch (_) {}

    return [
      { id: 'sub-khmer', nameEn: 'Khmer Literature', nameKm: 'ភាសាខ្មែរ', maxScore: 100 },
      { id: 'sub-math', nameEn: 'Mathematics', nameKm: 'គណិតវិទ្យា', maxScore: 100 },
      { id: 'sub-science', nameEn: 'Science & Physics', nameKm: 'រូបវិទ្យា និងវិទ្យាសាស្ត្រ', maxScore: 50 },
      { id: 'sub-social', nameEn: 'Social Studies & History', nameKm: 'ប្រវត្តិវិទ្យា និងសង្គម', maxScore: 50 },
      { id: 'sub-english', nameEn: 'English Language', nameKm: 'ភាសាអង់គ្លេស', maxScore: 50 },
      { id: 'sub-pe', nameEn: 'Physical Education & Arts', nameKm: 'អប់រំកាយ និងសិល្បៈ', maxScore: 50 }
    ];
  },

  getMonths() {
    return [
      'October', 'November', 'December', 'January', 
      'February', 'March', 'April', 'May', 'June', 'July'
    ];
  },

  /**
   * Determine letter grade based on calculated percentage / full score
   * Default full score is 50.00 for average (< 25 is F)
   */
  calculateGrade(scoreOrPercentage, fullScore = 50) {
    return SubjectService.calculateGrade(scoreOrPercentage, fullScore);
  },

  /**
   * Calculate rank for students based on total marks or average
   */
  rankStudents(studentRows) {
    const sorted = [...studentRows].sort((a, b) => {
      const valA = (a.average !== undefined && a.average !== null && !isNaN(Number(a.average)))
        ? Number(a.average)
        : (Number(a.total) || 0);
      const valB = (b.average !== undefined && b.average !== null && !isNaN(Number(b.average)))
        ? Number(b.average)
        : (Number(b.total) || 0);
      return valB - valA;
    });
    let currentRank = 1;
    for (let i = 0; i < sorted.length; i++) {
      const scoreI = (sorted[i].average !== undefined && sorted[i].average !== null && !isNaN(Number(sorted[i].average)))
        ? Number(sorted[i].average)
        : (Number(sorted[i].total) || 0);
      const scorePrev = i > 0
        ? ((sorted[i - 1].average !== undefined && sorted[i - 1].average !== null && !isNaN(Number(sorted[i - 1].average)))
          ? Number(sorted[i - 1].average)
          : (Number(sorted[i - 1].total) || 0))
        : null;
      if (i > 0 && scoreI < scorePrev) {
        currentRank = i + 1;
      }
      sorted[i].rank = currentRank;
    }
    return studentRows;
  },

  /**
   * Calculate rank for students in each individual subject based on subject scores
   */
  rankSubjectStudents(studentRows, subjects) {
    if (!studentRows || !subjects) return studentRows;
    subjects.forEach(sub => {
      const valid = [];
      studentRows.forEach(r => {
        const val = r.subjectScores ? r.subjectScores[sub.id] : null;
        if (val !== null && val !== undefined && val !== '') {
          valid.push({ row: r, score: Number(val) });
        } else {
          if (!r.subjectRanks) r.subjectRanks = {};
          r.subjectRanks[sub.id] = null;
        }
      });

      valid.sort((a, b) => b.score - a.score);
      let currentRank = 1;
      for (let i = 0; i < valid.length; i++) {
        if (i > 0 && valid[i].score < valid[i - 1].score) {
          currentRank = i + 1;
        }
        if (!valid[i].row.subjectRanks) valid[i].row.subjectRanks = {};
        valid[i].row.subjectRanks[sub.id] = currentRank;
      }
    });
    return studentRows;
  },

  /**
   * Calculate grade (A to F) for students in each individual subject
   */
  calculateSubjectGrades(studentRows, subjects) {
    if (!studentRows || !subjects) return studentRows;
    studentRows.forEach(r => {
      if (!r.subjectGrades) r.subjectGrades = {};
      subjects.forEach(sub => {
        const val = r.subjectScores ? r.subjectScores[sub.id] : null;
        if (val !== null && val !== undefined && val !== '') {
          const max = Number(sub.fullScore) > 0 
            ? Number(sub.fullScore) 
            : (Number(sub.maxScore) > 0 ? Number(sub.maxScore) : 100);
          const gInfo = SubjectService.calculateGrade(Number(val), max);
          r.subjectGrades[sub.id] = gInfo.grade;
        } else {
          r.subjectGrades[sub.id] = null;
        }
      });
    });
    return studentRows;
  },

  /**
   * Master Score Sheet across all subjects for a class and evaluation period
   */
  async getMasterScoreSheet({ classId, academicYear, period = 'October' }) {
    if (authService.isTeacher()) {
      const teacherClassId = authService.getAssignedClassId();
      if (teacherClassId) {
        classId = teacherClassId;
      }
    }

    const [students, classRecord, subjects, allScores, periodCoeff] = await Promise.all([
      ClassService.getEnrolledStudents(classId),
      db.get('classes', classId).catch(() => null),
      SubjectService.getAll(),
      db.getAll('scores'),
      this.getCoefficientForPeriod(period)
    ]);
    const activeStudents = (students || [])
      .map(normalizeStudentRecord)
      .filter(isStudentActive);

    // Always sort students ascending (A-Z) by Khmer surname (lastNameKh), then given name (firstNameKh)
    activeStudents.sort((a, b) => {
      const lastA = String(a.lastNameKh || '').trim();
      const lastB = String(b.lastNameKh || '').trim();
      const lastComp = lastA.localeCompare(lastB, ['km', 'en'], { numeric: true, sensitivity: 'base' });
      if (lastComp !== 0) return lastComp;

      const firstA = String(a.firstNameKh || '').trim();
      const firstB = String(b.firstNameKh || '').trim();
      const firstComp = firstA.localeCompare(firstB, ['km', 'en'], { numeric: true, sensitivity: 'base' });
      if (firstComp !== 0) return firstComp;

      const nameA = String(a.khmerName || a.fullName || a.name || '').trim();
      const nameB = String(b.khmerName || b.fullName || b.name || '').trim();
      return nameA.localeCompare(nameB, ['km', 'en'], { numeric: true, sensitivity: 'base' });
    });

    let className = '7A';
    try {
      const cls = classRecord || (await ClassService.getById(classId));
      if (cls && (cls.name || cls.grade)) className = cls.name || cls.grade;
    } catch (_) {}

    const subjectsWithMeta = subjects.map(sub => {
      const fullScore = SubjectService.getSubjectFullScore(sub, className);
      return {
        ...sub,
        fullScore
      };
    });

    const normYear = (y) => String(y || '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015-]/g, '-').trim();
    const targetYear = normYear(academicYear);
    const matchesPeriod = (m, at, p) => {
      if (m === p || at === p) return true;
      if (p === 'Semester 1' || p === 'ឆមាសទី១' || p === 'ឆមាស១') {
        return m === 'Semester 1' || at === 'Semester 1' || m === 'ឆមាសទី១' || at === 'ឆមាសទី១' || m === 'ឆមាស១' || at === 'ឆមាស១';
      }
      if (p === 'Semester 2' || p === 'ឆមាសទី២' || p === 'ឆមាស២') {
        return m === 'Semester 2' || at === 'Semester 2' || m === 'ឆមាសទី២' || at === 'ឆមាសទី២' || m === 'ឆមាស២' || at === 'ឆមាស២';
      }
      if (p === 'Semester 1 Exam' || p === 'ប្រឡងឆមាសទី១' || p === 'ប្រឡងឆមាស១') {
        return m === 'Semester 1 Exam' || at === 'Semester 1 Exam' || m === 'ប្រឡងឆមាសទី១' || at === 'ប្រឡងឆមាសទី១' || m === 'ប្រឡងឆមាស១' || at === 'ប្រឡងឆមាស១';
      }
      if (p === 'Semester 2 Exam' || p === 'ប្រឡងឆមាសទី២' || p === 'ប្រឡងឆមាស២') {
        return m === 'Semester 2 Exam' || at === 'Semester 2 Exam' || m === 'ប្រឡងឆមាសទី២' || at === 'ប្រឡងឆមាសទី២' || m === 'ប្រឡងឆមាស២' || at === 'ប្រឡងឆមាស២';
      }
      return false;
    };

    const existingScores = allScores.filter(s => 
      s.classId === classId && 
      (!targetYear || !s.academicYear || normYear(s.academicYear) === targetYear) && 
      matchesPeriod(s.month, s.assessmentType, period)
    );

    const scoreMap = new Map();
    existingScores.forEach(s => {
      scoreMap.set(`${s.studentId}_${s.subjectId}`, s);
    });

    // If Semester 1 or Semester 2, pre-fetch live monthly averages for the chosen months and semester exam average
    const semesterMonthMaps = [];
    let chosenMonths = null;
    let examAvgMap = null;
    if (this.isSemesterPeriod(period)) {
      const semMonthsKey = `semester_months_${classId || 'default'}_${period}_${academicYear || 'default'}`;
      try {
        const fromDb = await SettingsService.get(semMonthsKey);
        if (Array.isArray(fromDb)) chosenMonths = fromDb;
      } catch (_) {}
      if (!Array.isArray(chosenMonths)) {
        if (period === 'Semester 1') {
          chosenMonths = ['October', 'November', 'December', 'January', 'February', null];
        } else if (period === 'Semester 2') {
          chosenMonths = ['March', 'April', 'May', 'June', 'July', null];
        } else {
          chosenMonths = [null, null, null, null, null, null];
        }
      }

      const examPeriod = this.getCorrespondingExamPeriod(period);
      const selectedMonths = chosenMonths.map((monthId) => monthId
        ? this.getStudentAveragesForMonth(classId, academicYear, monthId)
        : Promise.resolve(null));
      const [monthMaps, loadedExamAverage] = await Promise.all([
        Promise.all(selectedMonths),
        examPeriod ? this.getStudentAveragesForExam(classId, academicYear, examPeriod) : Promise.resolve(null)
      ]);
      semesterMonthMaps.push(...monthMaps);
      examAvgMap = loadedExamAverage;
    }

    // If Annual, pre-fetch live averages for Semester 1 and Semester 2
    let sem1Map = null;
    let sem2Map = null;
    if (this.isAnnualPeriod(period)) {
      [sem1Map, sem2Map] = await Promise.all([
        this.getStudentAveragesForSemester(classId, academicYear, 'Semester 1'),
        this.getStudentAveragesForSemester(classId, academicYear, 'Semester 2')
      ]);
    }

    const rows = activeStudents.map(stu => {
      // Standard Khmer naming: Surname (lastNameKh) + Given Name (firstNameKh)
      let fullNameKh = '';
      if (stu.lastNameKh || stu.firstNameKh) {
        fullNameKh = `${stu.lastNameKh || ''} ${stu.firstNameKh || ''}`.trim();
      } else {
        fullNameKh = stu.khmerName || stu.fullName || stu.name || '—';
      }

      const subjectScores = {};
      let total = 0;
      let totalMax = 0;

      // 1. First pass: load existing raw scores
      subjectsWithMeta.forEach(sub => {
        const scRecord = scoreMap.get(`${stu.id}_${sub.id}`);
        const rawScore = scRecord !== undefined && scRecord !== null
          ? [scRecord.totalScore, scRecord.examScore, scRecord.score].find(
              v => v !== undefined && v !== null && String(v).trim() !== ''
            )
          : undefined;
        const val = rawScore !== undefined ? (Number(rawScore) || 0) : null;
        subjectScores[sub.id] = val;
      });

      // 2. Second pass: compute composite / sum subjects live
      subjectsWithMeta.forEach(sub => {
        if (SubjectService.isCalculatedSubject(sub)) {
          const compVal = SubjectService.calculateCompositeScore(sub, subjectsWithMeta, subjectScores);
          subjectScores[sub.id] = compVal;
        }
      });

      // 3. Identify sub-components to prevent double-counting in grand total
      const subComponentIds = new Set();
      subjectsWithMeta.forEach(sub => {
        if (SubjectService.isCalculatedSubject(sub)) {
          const subCodes = SubjectService.getSumSubCourseCodes(sub);
          subjectsWithMeta.forEach(other => {
            if (other.id !== sub.id && (
              subCodes.includes(String(other.code || '').toUpperCase()) ||
              subCodes.includes(String(other.id || '').toUpperCase())
            )) {
              subComponentIds.add(other.id);
            }
          });
        }
      });

      // 4. Calculate total & totalMax
      const monthScores = {};
      const annualScores = {};
      let monthlySum = 0;
      let semesterMonthAvg = null;
      let semesterExamAvg = null;
      let semesterOverallAvg = null;

      if (this.isSemesterPeriod(period)) {
        let countWithScore = 0;
        for (let mIdx = 0; mIdx < 6; mIdx++) {
          const avgMap = semesterMonthMaps[mIdx];
          let val = null;
          if (avgMap) {
            const mVal = avgMap.get(stu.id) ?? (stu.studentId ? avgMap.get(stu.studentId) : null);
            val = (mVal !== undefined && mVal !== null) ? Number(mVal) : null;
          }
          if (val === null) {
            const sc = scoreMap.get(`${stu.id}_sem_month_${mIdx}`) || (stu.studentId ? scoreMap.get(`${stu.studentId}_sem_month_${mIdx}`) : null);
            const rawVal = sc !== undefined && sc !== null
              ? [sc.totalScore, sc.examScore, sc.score].find(
                  v => v !== undefined && v !== null && String(v).trim() !== ''
                )
              : undefined;
            val = rawVal !== undefined ? (Number(rawVal) || null) : null;
          }
          monthScores[mIdx] = val;
          if (val !== null && val !== undefined && val !== '') {
            monthlySum += Number(val);
            countWithScore++;
          }
        }
        
        // Divide by number of months chosen by user in this table (or fallback to months with score)
        const numChosen = (Array.isArray(chosenMonths) ? chosenMonths.filter(Boolean).length : 0) || (countWithScore > 0 ? countWithScore : 1);
        semesterMonthAvg = Math.round((monthlySum / numChosen) * 100) / 100;

        // Auto-fetch semester exam average
        const examVal = examAvgMap ? (examAvgMap.get(stu.id) ?? (stu.studentId ? examAvgMap.get(stu.studentId) : null)) : null;
        semesterExamAvg = (examVal !== undefined && examVal !== null && !isNaN(Number(examVal))) ? Number(examVal) : null;

        // Overall Semester Average = (Monthly Avg + Exam Avg) / 2
        if (semesterExamAvg !== null) {
          semesterOverallAvg = Math.round(((semesterMonthAvg + semesterExamAvg) / 2) * 100) / 100;
        } else {
          semesterOverallAvg = semesterMonthAvg;
        }

        total = semesterOverallAvg;
        totalMax = 50;
      } else if (this.isAnnualPeriod(period)) {
        const s1 = sem1Map ? sem1Map.get(stu.id) : null;
        const s2 = sem2Map ? sem2Map.get(stu.id) : null;
        annualScores.sem1 = (s1 !== undefined && s1 !== null) ? Number(s1) : null;
        annualScores.sem2 = (s2 !== undefined && s2 !== null) ? Number(s2) : null;

        let annSum = 0;
        if (annualScores.sem1 !== null) annSum += annualScores.sem1;
        if (annualScores.sem2 !== null) annSum += annualScores.sem2;
        total = Math.round(annSum * 100) / 100;
      } else {
        subjectsWithMeta.forEach(sub => {
          if (subComponentIds.has(sub.id)) return; // Exclude sub-components from grand total

          const val = subjectScores[sub.id];
          if (val !== null && val !== undefined) {
            total += Number(val);
          }
          totalMax += sub.fullScore;
        });
        total = Math.round(total * 10) / 10;
      }

      let averageVal = 0;
      if (this.isSemesterPeriod(period)) {
        averageVal = semesterOverallAvg || 0;
      } else if (this.isAnnualPeriod(period)) {
        const s1 = annualScores.sem1;
        const s2 = annualScores.sem2;
        const count = (s1 !== null ? 1 : 0) + (s2 !== null ? 1 : 0);
        if (count === 2) {
          const coeff = periodCoeff > 0 ? periodCoeff : 2;
          averageVal = total / coeff;
        } else if (count === 1) {
          averageVal = (s1 !== null ? s1 : s2);
        } else {
          averageVal = 0;
        }
      } else {
        averageVal = periodCoeff > 0 ? (total / periodCoeff) : total;
      }
      const roundedAvg = Math.round(averageVal * 100) / 100;
      // Grade is calculated from average with full average = 50.00 (< 25 is F)
      const gradeInfo = SubjectService.calculateGrade(roundedAvg, 50);

      return {
        studentId: stu.id,
        studentNumber: stu.studentId,
        firstNameKh: stu.firstNameKh || '',
        lastNameKh: stu.lastNameKh || '',
        khmerFullName: fullNameKh,
        englishName: stu.englishName || '',
        gender: stu.gender || 'Male',
        photo: stu.photo || '',
        classId,
        className,
        academicYear,
        period,
        monthScores,
        annualScores,
        subjectScores,
        total,
        totalMax,
        semesterMonthAvg,
        semesterExamAvg,
        semesterOverallAvg,
        average: roundedAvg,
        grade: gradeInfo.grade,
        gradeColor: gradeInfo.color,
        rank: 1
      };
    });

    this.rankStudents(rows);
    this.rankSubjectStudents(rows, subjectsWithMeta);
    this.calculateSubjectGrades(rows, subjectsWithMeta);

    // Ensure rows are consistently sorted ascending (A-Z) by surname (lastNameKh), then given name (firstNameKh)
    rows.sort((a, b) => {
      const lastA = String(a.lastNameKh || '').trim();
      const lastB = String(b.lastNameKh || '').trim();
      const lastComp = lastA.localeCompare(lastB, ['km', 'en'], { numeric: true, sensitivity: 'base' });
      if (lastComp !== 0) return lastComp;

      const firstA = String(a.firstNameKh || '').trim();
      const firstB = String(b.firstNameKh || '').trim();
      const firstComp = firstA.localeCompare(firstB, ['km', 'en'], { numeric: true, sensitivity: 'base' });
      if (firstComp !== 0) return firstComp;

      const nameA = String(a.khmerFullName || '').trim();
      const nameB = String(b.khmerFullName || '').trim();
      return nameA.localeCompare(nameB, ['km', 'en'], { numeric: true, sensitivity: 'base' });
    });

    return {
      rows,
      subjects: subjectsWithMeta,
      className
    };
  },

  /**
   * Save Master Score Sheet across all subjects
   */
  async saveMasterScoreSheet({ classId, academicYear, period, rows, subjects }) {
    const isTeacher = authService.isTeacher();
    const teacherClassId = authService.getAssignedClassId();
    if (isTeacher && teacherClassId && classId !== teacherClassId) {
      throw new Error('Access denied: Cannot record scores for another classroom.');
    }

    let className = '7A';
    try {
      const cls = await ClassService.getById(classId);
      if (cls && cls.name) className = cls.name;
    } catch (_) {}

    // 1. Map existing score records for this class & period to properly delete cleared cells
    clearResourceMemoryCache('/api/scores');
    const allScores = await db.getAll('scores');
    const existingScoresMap = new Map();
    allScores.forEach(s => {
      if (
        s.classId === classId &&
        s.academicYear === academicYear &&
        (s.month === period || s.assessmentType === period)
      ) {
        existingScoresMap.set(`${s.studentId}_${s.subjectId}`, s);
      }
    });

    const isSemester = this.isSemesterPeriod(period);
    const isAnnual = this.isAnnualPeriod(period);

    const toPut = [];
    const toDelete = new Set();

    for (const row of rows) {
      if (!isSemester && !isAnnual) {
        for (const sub of subjects) {
          const val = row.subjectScores[sub.id];
          const existingRecord = existingScoresMap.get(`${row.studentId}_${sub.id}`);
          const defaultId = `sc-${academicYear}-${classId}-${sub.id}-${period}-${row.studentId}`;
          const recordId = existingRecord?.id || defaultId;

          if (val !== null && val !== undefined && val !== '') {
            const numVal = Math.max(0, Number(val) || 0);
            const fullScore = SubjectService.getSubjectFullScore(sub, className);
            const gradeInfo = SubjectService.calculateGrade(numVal, fullScore);
            toPut.push({
              id: recordId,
              studentId: row.studentId,
              classId: isTeacher && teacherClassId ? teacherClassId : classId,
              academicYear,
              subjectId: sub.id,
              subjectNameKm: sub.name,
              subjectNameEn: sub.nameEn || sub.name,
              month: period,
              period,
              assessmentType: period,
              assignmentScore: 0,
              examScore: numVal,
              totalScore: numVal,
              fullScore,
              score: numVal,
              maxScore: fullScore,
              percentage: fullScore > 0 ? Math.min(100, Math.round((numVal / fullScore) * 100)) : 0,
              grade: gradeInfo.grade,
              notes: '',
              note: '',
              updatedAt: new Date().toISOString()
            });
          } else {
            // Cell was cleared/deleted: remove existing record from database so it never comes back
            if (existingRecord?.id) {
              toDelete.add(existingRecord.id);
            }
          }
        }
      }

      // If Semester 1 or Semester 2, save 6 monthly scores
      if (this.isSemesterPeriod(period) && row.monthScores) {
        for (let mIdx = 0; mIdx < 6; mIdx++) {
          const val = row.monthScores[mIdx];
          const subId = `sem_month_${mIdx}`;
          const existingRecord = existingScoresMap.get(`${row.studentId}_${subId}`);
          const defaultId = `sc-${academicYear}-${classId}-${subId}-${period}-${row.studentId}`;
          const recordId = existingRecord?.id || defaultId;

          if (val !== null && val !== undefined && val !== '') {
            const numVal = Math.max(0, Number(val) || 0);
            toPut.push({
              id: recordId,
              studentId: row.studentId,
              classId: isTeacher && teacherClassId ? teacherClassId : classId,
              academicYear,
              subjectId: subId,
              subjectNameKm: `ពិន្ទុខែទី${mIdx + 1}`,
              subjectNameEn: `Month ${mIdx + 1}`,
              month: period,
              period,
              assessmentType: period,
              assignmentScore: 0,
              examScore: numVal,
              totalScore: numVal,
              fullScore: 50,
              score: numVal,
              maxScore: 50,
              percentage: Math.min(100, Math.round((numVal / 50) * 100)),
              grade: SubjectService.calculateGrade(numVal, 50).grade,
              notes: '',
              note: '',
              updatedAt: new Date().toISOString()
            });
          } else {
            if (existingRecord?.id) {
              toDelete.add(existingRecord.id);
            }
          }
        }
      }

      // If Annual, save semester 1 and semester 2 average scores
      if (this.isAnnualPeriod(period) && row.annualScores) {
        const semKeys = [
          { key: 'sem1', subId: 'annual_sem1', nameKm: 'មធ្យមភាគប្រចាំឆមាសទី១', nameEn: 'Semester 1 Average' },
          { key: 'sem2', subId: 'annual_sem2', nameKm: 'មធ្យមភាគប្រចាំឆមាសទី២', nameEn: 'Semester 2 Average' }
        ];
        for (const item of semKeys) {
          const val = row.annualScores[item.key];
          const subId = item.subId;
          const existingRecord = existingScoresMap.get(`${row.studentId}_${subId}`);
          const defaultId = `sc-${academicYear}-${classId}-${subId}-${period}-${row.studentId}`;
          const recordId = existingRecord?.id || defaultId;

          if (val !== null && val !== undefined && val !== '') {
            const numVal = Math.max(0, Number(val) || 0);
            toPut.push({
              id: recordId,
              studentId: row.studentId,
              classId: isTeacher && teacherClassId ? teacherClassId : classId,
              academicYear,
              subjectId: subId,
              subjectNameKm: item.nameKm,
              subjectNameEn: item.nameEn,
              month: period,
              period,
              assessmentType: period,
              assignmentScore: 0,
              examScore: numVal,
              totalScore: numVal,
              fullScore: 50,
              score: numVal,
              maxScore: 50,
              percentage: Math.min(100, Math.round((numVal / 50) * 100)),
              grade: SubjectService.calculateGrade(numVal, 50).grade,
              notes: '',
              note: '',
              updatedAt: new Date().toISOString()
            });
          } else {
            if (existingRecord?.id) {
              toDelete.add(existingRecord.id);
            }
          }
        }
      }
    }

    // Atomic single transaction save for high performance
    await db.batchSave('scores', { toPut, toDelete: Array.from(toDelete) });
    syncStateManager.markDirty('scores.saveMasterScoreSheet');
    return true;
  },

  /**
   * Get score sheet for a class, subject, month, and assessment type.
   * Merges enrolled students with existing score entries.
   */
  async getScoreSheet({ classId, subjectId, academicYear, month, assessmentType = 'Monthly Exam' }) {
    if (authService.isTeacher()) {
      const teacherClassId = authService.getAssignedClassId();
      if (teacherClassId) {
        classId = teacherClassId;
      }
    }

    const students = await ClassService.getEnrolledStudents(classId);
    const activeStudents = (students || [])
      .map(normalizeStudentRecord)
      .filter(isStudentActive);

    // Always sort students ascending (A-Z) by Khmer surname, then given name
    activeStudents.sort((a, b) => {
      const lastA = String(a.lastNameKh || '').trim();
      const lastB = String(b.lastNameKh || '').trim();
      const lastComp = lastA.localeCompare(lastB, ['km', 'en'], { numeric: true, sensitivity: 'base' });
      if (lastComp !== 0) return lastComp;

      const firstA = String(a.firstNameKh || '').trim();
      const firstB = String(b.firstNameKh || '').trim();
      const firstComp = firstA.localeCompare(firstB, ['km', 'en'], { numeric: true, sensitivity: 'base' });
      if (firstComp !== 0) return firstComp;

      const nameA = String(a.khmerName || a.fullName || a.name || '').trim();
      const nameB = String(b.khmerName || b.fullName || b.name || '').trim();
      return nameA.localeCompare(nameB, ['km', 'en'], { numeric: true, sensitivity: 'base' });
    });

    // Fetch class info to detect grade level (e.g. '7A' -> 'G7')
    let className = '7A';
    try {
      const cls = await ClassService.getById(classId);
      if (cls && cls.name) className = cls.name;
    } catch (_) {}

    // Fetch subject info to determine full score for this grade level
    let fullScore = 100;
    try {
      const subject = await SubjectService.getById(subjectId);
      if (subject) {
        fullScore = SubjectService.getSubjectFullScore(subject, className);
      }
    } catch (_) {}

    const allScores = await db.getAll('scores');
    const existingScores = allScores.filter(s => 
      s.classId === classId && 
      s.subjectId === subjectId && 
      s.academicYear === academicYear && 
      s.month === month && 
      s.assessmentType === assessmentType
    );

    const scoreMap = new Map(existingScores.map(s => [s.studentId, s]));

    const rows = activeStudents.map(stu => {
      const existing = scoreMap.get(stu.id);
      const assignmentScore = existing ? Number(existing.assignmentScore) || 0 : 0;
      const examScore = existing ? Number(existing.examScore) || 0 : 0;
      const total = assignmentScore + examScore;
      const percentage = fullScore > 0 ? Math.min(100, Math.round((total / fullScore) * 100)) : 0;
      const gradeInfo = SubjectService.calculateGrade(total, fullScore);

      return {
        studentId: stu.id,
        studentNumber: stu.studentId,
        khmerName: stu.khmerName,
        englishName: stu.englishName,
        gender: stu.gender,
        classId,
        className,
        subjectId,
        fullScore,
        academicYear,
        month,
        assessmentType,
        assignmentScore,
        examScore,
        total,
        percentage,
        grade: gradeInfo.grade,
        gradeLabelKm: gradeInfo.labelKm,
        gradeLabelEn: gradeInfo.labelEn,
        gradeColor: gradeInfo.color,
        rank: 1,
        notes: existing ? existing.notes || '' : ''
      };
    });

    return this.rankStudents(rows);
  },

  /**
   * Save a score sheet for a class
   */
  async saveScoreSheet(scores) {
    const isTeacher = authService.isTeacher();
    const teacherClassId = authService.getAssignedClassId();

    const toPut = [];
    for (const sc of scores) {
      if (isTeacher && teacherClassId && sc.classId !== teacherClassId) {
        throw new Error('Access denied: Cannot record scores for another classroom.');
      }
      const id = `sc-${sc.academicYear}-${sc.classId}-${sc.subjectId}-${sc.month}-${sc.studentId}`;
      toPut.push({
        id,
        studentId: sc.studentId,
        classId: isTeacher && teacherClassId ? teacherClassId : sc.classId,
        academicYear: sc.academicYear,
        subjectId: sc.subjectId,
        month: sc.month,
        period: sc.month,
        assessmentType: sc.assessmentType,
        assignmentScore: Number(sc.assignmentScore) || 0,
        examScore: Number(sc.examScore) || 0,
        totalScore: Number(sc.total) || 0,
        fullScore: Number(sc.fullScore) || 100,
        score: Number(sc.total) || 0,
        maxScore: Number(sc.fullScore) || 100,
        percentage: Number(sc.percentage) || 0,
        grade: sc.grade || 'F',
        notes: sc.notes || '',
        note: sc.notes || '',
        updatedAt: new Date().toISOString()
      });
    }
    await db.batchSave('scores', { toPut });
    syncStateManager.markDirty('scores.saveScoreSheet');
    return true;
  },

  /**
   * Fetch a student's full academic transcript across all subjects
   */
  async getStudentTranscript(studentId, academicYear) {
    const all = await db.getAll('scores');
    return all.filter(s => s.studentId === studentId && s.academicYear === academicYear);
  }
};
