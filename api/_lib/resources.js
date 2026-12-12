/**
 * Central Resource Configuration for Google Sheets Backend
 * Maps each API resource name to its Google Sheet tab, columns, required fields,
 * JSON-serialized columns, and role-based access rules.
 */

const RESOURCES = {
  users: {
    name: 'users',
    scope: 'system',
    sheetTab: 'Users',
    columns: [
      'id', 'createdAt', 'updatedAt', 'username', 'passwordHash',
      'displayName', 'role', 'status', 'classId', 'assignedClassId',
      'permissions', 'lastLogin', 'sheetId', 'sessionVersion'
    ],
    required: ['username', 'role'],
    jsonColumns: ['permissions'],
    readRoles: ['ADMIN', 'DIRECTOR'],
    writeRoles: ['ADMIN']
  },
  schools: {
    name: 'schools',
    sheetTab: 'Schools',
    columns: [
      'id', 'createdAt', 'updatedAt', 'name', 'code', 'address', 'phone',
      'directorName', 'level', 'province', 'district', 'commune', 'village',
      'logo', 'userId'
    ],
    required: ['name'],
    jsonColumns: [],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER']
  },
  teachers: {
    name: 'teachers',
    sheetTab: 'Teachers',
    columns: [
      'id', 'createdAt', 'updatedAt', 'teacherId', 'civilServantId', 'nationalId',
      'status', 'lastNameKhmer', 'firstNameKhmer', 'lastNameLatin', 'firstNameLatin',
      'khmerName', 'englishName', 'name', 'gender', 'dob', 'dateOfBirth', 'age',
      'joinedDate', 'retirementDate', 'ethnicity', 'isDisability', 'disabilityType',
      'disabilityDescription', 'isNssf', 'nssfNumber', 'unit', 'houseNumber',
      'group', 'street', 'birthVillage', 'birthCommune', 'birthDistrict',
      'birthProvince', 'currentVillage', 'currentCommune', 'currentDistrict',
      'currentProvince', 'workStatus', 'framework', 'rankAndGrade', 'position',
      'trainingLevel', 'specialization1', 'specialization2', 'taskAssignment',
      'phone', 'email', 'photo', 'idCardDoc', 'userId', 'accountId', 'notes'
    ],
    required: ['name'],
    jsonColumns: [],
    booleanColumns: ['isDisability', 'isNssf'],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER']
  },
  classes: {
    name: 'classes',
    sheetTab: 'Classes',
    columns: [
      'id', 'createdAt', 'updatedAt', 'name', 'grade', 'academicYear',
      'teacherId', 'schoolId', 'school', 'room', 'capacity', 'shift',
      'userId', 'accountId'
    ],
    required: ['name'],
    jsonColumns: [],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER']
  },
  groups: {
    name: 'groups',
    sheetTab: 'Groups',
    columns: ['id', 'createdAt', 'updatedAt', 'classId', 'name', 'leaderId', 'description'],
    required: ['classId', 'name'],
    jsonColumns: [],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER']
  },
  subjects: {
    name: 'subjects',
    sheetTab: 'Subjects',
    columns: [
      'id', 'createdAt', 'updatedAt', 'code', 'name', 'nameEn',
      'maxScore', 'scoreByGrade', 'order', 'isActive'
    ],
    required: ['name'],
    jsonColumns: ['scoreByGrade'],
    booleanColumns: ['isActive'],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER']
  },
  students: {
    name: 'students',
    sheetTab: 'Students',
    columns: [
      'id', 'createdAt', 'updatedAt', 'studentId', 'status', 'photo',
      'lastNameKh', 'firstNameKh', 'lastNameLatin', 'firstNameLatin',
      'khmerName', 'englishName', 'gender', 'dateOfBirth',
      'birthVillage', 'birthCommune', 'birthDistrict', 'birthProvince',
      'currentVillage', 'currentCommune', 'currentDistrict', 'currentProvince',
      'academicYear', 'lastYearSchool', 'school', 'classId', 'studentPhone',
      'fatherName', 'fatherOccupation', 'fatherPhone',
      'motherName', 'motherOccupation', 'motherPhone',
      'guardianName', 'guardianOccupation', 'guardianPhone',
      'notes', 'dropoutDate', 'dropoutSemester', 'dropoutReason', 'dropoutRemarks'
    ],
    required: ['khmerName'],
    jsonColumns: [],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER']
  },
  registration_queue: {
    name: 'registration_queue',
    sheetTab: 'RegistrationQueue',
    columns: [
      'id', 'createdAt', 'updatedAt', 'tempStudentId', 'status', 'photo',
      'lastNameKh', 'firstNameKh', 'lastNameLatin', 'firstNameLatin',
      'khmerName', 'englishName', 'gender', 'dateOfBirth',
      'birthVillage', 'birthCommune', 'birthDistrict', 'birthProvince',
      'currentVillage', 'currentCommune', 'currentDistrict', 'currentProvince',
      'academicYear', 'targetGrade', 'classId', 'school', 'studentPhone',
      'fatherName', 'fatherPhone', 'motherName', 'motherPhone',
      'guardianName', 'guardianPhone', 'documentsChecked', 'notes'
    ],
    required: ['khmerName'],
    jsonColumns: [],
    booleanColumns: ['documentsChecked'],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER']
  },
  attendance: {
    name: 'attendance',
    sheetTab: 'Attendance',
    columns: [
      'id', 'createdAt', 'updatedAt', 'studentId', 'classId', 'academicYear',
      'date', 'month', 'year', 'status', 'mark', 'note'
    ],
    required: ['studentId', 'classId', 'date'],
    jsonColumns: [],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER']
  },
  scores: {
    name: 'scores',
    sheetTab: 'Scores',
    columns: [
      'id', 'createdAt', 'updatedAt', 'studentId', 'classId', 'subjectId',
      'subjectNameKm', 'subjectNameEn', 'academicYear', 'month', 'period',
      'assessmentType', 'assignmentScore', 'examScore', 'totalScore', 'fullScore',
      'percentage', 'grade', 'notes', 'score', 'maxScore', 'note'
    ],
    required: ['studentId', 'classId', 'subjectId'],
    jsonColumns: [],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER']
  },
  academic_years: {
    name: 'academic_years',
    sheetTab: 'AcademicYears',
    columns: ['id', 'createdAt', 'updatedAt', 'name', 'isActive', 'startDate', 'endDate'],
    required: ['name'],
    jsonColumns: [],
    booleanColumns: ['isActive'],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER']
  },
  settings: {
    name: 'settings',
    sheetTab: 'Settings',
    columns: ['id', 'createdAt', 'updatedAt', 'key', 'value'],
    required: ['key'],
    jsonColumns: ['value'],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER']
  },
  card_settings: {
    name: 'card_settings',
    sheetTab: 'CardSettings',
    columns: ['id', 'createdAt', 'updatedAt', 'key', 'value'],
    required: ['key'],
    jsonColumns: ['value'],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER']
  },
  report_settings: {
    name: 'report_settings',
    sheetTab: 'ReportSettings',
    columns: ['id', 'createdAt', 'updatedAt', 'reportKey', 'settings'],
    required: ['reportKey'],
    jsonColumns: ['settings'],
    readRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER']
  },
  activity_logs: {
    name: 'activity_logs',
    scope: 'system',
    sheetTab: 'ActivityLogs',
    columns: ['id', 'createdAt', 'action', 'module', 'details', 'userId', 'username', 'role'],
    required: ['action'],
    jsonColumns: ['details'],
    readRoles: ['ADMIN', 'DIRECTOR'],
    writeRoles: ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER']
  }
};

function getResourceConfig(resourceName) {
  if (!resourceName) return null;
  return RESOURCES[String(resourceName).trim()] || null;
}

function getWorkspaceResources() {
  return Object.values(RESOURCES).filter((r) => r.scope !== 'system');
}

module.exports = { RESOURCES, getResourceConfig, getWorkspaceResources };
