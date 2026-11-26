import { useEffect, useMemo, useState } from 'react';
import { Award, Download, FileSpreadsheet, Info, Printer, Trophy } from 'lucide-react';
import { fetchExamBundle, fetchConditionalPasses, type ConditionalPass } from '@/lib/examExtras';
import { buildClassResults, resultStatusLabel, type ExamType } from '@/lib/exams';
import { SchoolLogo } from '@/components/SchoolLogo';
import { SCHOOL_NAME } from '@/lib/noticeText';
import { usePrintSheet } from '@/lib/usePrintSheet';
import { supabase } from '@/lib/supabase';
import type { Student } from '@/lib/schoolTypes';

type ReportKind = 'broadsheet' | 'award' | 'merit' | 'summary';

const REPORT_CARDS: { id: ReportKind; title: string; hint: string; icon: typeof Trophy }[] = [
  { id: 'broadsheet', title: 'Class Master Broadsheet / Gazette', hint: 'Every student × every subject with totals, percentage and positions', icon: FileSpreadsheet },
  { id: 'award', title: 'Subject-Wise Award List', hint: 'Filled and blank mark sheets for each subject, one page per subject', icon: FileSpreadsheet },
  { id: 'merit', title: 'Top 3 Position Holders & Merit List', hint: 'The top three of each class plus the full merit order', icon: Trophy },
  { id: 'summary', title: 'Pass / Fail & Conditional Pass Summary', hint: 'Pass, fail and conditional counts with every named student', icon: Award },
];

const csvCell = (value: string | number) => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const downloadCsv = (filename: string, rows: (string | number)[][]) => {
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};

export function ExamReportsTab({ students, onToast }: { students: Student[]; onToast: (message: string) => void }) {
  const [exams, setExams] = useState<ExamType[]>([]);
  const [examId, setExamId] = useState('');
  const [className, setClassName] = useState('');
  const [bundle, setBundle] = useState<{ subjects: Awaited<ReturnType<typeof fetchExamBundle>>['subjects']; marks: Awaited<ReturnType<typeof fetchExamBundle>>['marks'] }>({ subjects: [], marks: [] });
  const [decisions, setDecisions] = useState<ConditionalPass[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [printing, setPrinting] = useState<ReportKind | null>(null);

  const selectedExam = exams.find((exam) => exam.id === examId) ?? null;

  useEffect(() => {
    void (async () => {
      const { data, error: loadError } = await supabase
        .from('school_exam_types')
        .select('id, name, period_start, period_end, sort_order, is_active')
        .order('sort_order')
        .order('name');
      if (loadError) { setError('The exam list could not be loaded.'); return; }
      const rows = (data ?? []).map((row) => ({
        id: String(row.id),
        name: String(row.name),
        period_start: row.period_start ?? null,
        period_end: row.period_end ?? null,
        sort_order: Number(row.sort_order) || 0,
        is_active: row.is_active !== false,
      }));
      setExams(rows);
      setExamId((current) => current || rows[0]?.id || '');
    })();
  }, []);

  const classes = useMemo(
    () => Array.from(new Set(students.filter((student) => student.status === 'active').map((student) => student.class_name))).sort(),
    [students],
  );

  useEffect(() => {
    setClassName((current) => (current && classes.includes(current) ? current : classes[0] ?? ''));
  }, [classes]);

  useEffect(() => {
    if (!examId) { setBundle({ subjects: [], marks: [] }); setDecisions([]); return; }
    void (async () => {
      setLoading(true);
      const [bundleResult, decisionResult] = await Promise.all([fetchExamBundle(examId), fetchConditionalPasses(examId)]);
      setBundle({ subjects: bundleResult.subjects, marks: bundleResult.marks });
      setDecisions(decisionResult.decisions);
      setError(bundleResult.error ?? decisionResult.error);
      setLoading(false);
    })();
  }, [examId]);

  const roster = useMemo(
    () => students
      .filter((student) => student.status === 'active' && student.class_name === className)
      .sort((a, b) => (a.roll_number || a.full_name).localeCompare(b.roll_number || b.full_name, undefined, { numeric: true })),
    [students, className],
  );

  const classSubjects = useMemo(() => bundle.subjects.filter((subject) => subject.class_name === className), [bundle.subjects, className]);
  const results = useMemo(() => buildClassResults(roster, classSubjects, bundle.marks), [roster, classSubjects, bundle.marks]);
  const decisionByStudent = useMemo(() => new Map(decisions.map((decision) => [decision.student_id, decision])), [decisions]);
  const meritList = useMemo(() => results.filter((row) => row.complete).sort((a, b) => b.percentage - a.percentage), [results]);

  const broadsheetCsv = () => {
    const header = ['Roll No.', 'Student', ...classSubjects.map((subject) => subject.subject_name), 'Total', 'Percentage', 'Position', 'Result'];
    const rows = results.map((row) => [
      row.student.roll_number || '',
      row.student.full_name,
      ...classSubjects.map((subject) => {
        const entry = row.subjects.find((item) => item.subject.id === subject.id);
        if (!entry || !entry.entered) return '';
        return entry.isAbsent ? 'Abs' : String(entry.obtained ?? '');
      }),
      `${row.totalObtained}/${row.totalMax}`,
      `${row.percentage}%`,
      row.position ? String(row.position) : '',
      resultStatusLabel(row.status),
    ]);
    downloadCsv(`${examNameSafe()}-${className}-broadsheet.csv`, [header, ...rows]);
    onToast('Broadsheet exported as CSV.');
  };

  const awardCsv = () => {
    const header = ['Roll No.', 'Student', 'Subject', 'Total Marks', 'Marks Awarded', 'Absent'];
    const rows: (string | number)[][] = [];
    for (const subject of classSubjects) {
      for (const student of roster) {
        const mark = bundle.marks.find((item) => item.student_id === student.id && item.subject_id === subject.id);
        rows.push([
          student.roll_number || '',
          student.full_name,
          subject.subject_name,
          subject.max_marks,
          mark && !mark.is_absent && mark.obtained_marks !== null ? String(mark.obtained_marks) : '',
          mark?.is_absent ? 'Yes' : '',
        ]);
      }
    }
    downloadCsv(`${examNameSafe()}-${className}-award-list.csv`, [header, ...rows]);
    onToast('Award list exported as CSV.');
  };

  const meritCsv = () => {
    const header = ['Position', 'Roll No.', 'Student', 'Total', 'Percentage', 'Grade'];
    const rows = meritList.map((row, index) => [index + 1, row.student.roll_number || '', row.student.full_name, `${row.totalObtained}/${row.totalMax}`, `${row.percentage}%`, row.grade]);
    downloadCsv(`${examNameSafe()}-${className}-merit-list.csv`, [header, ...rows]);
    onToast('Merit list exported as CSV.');
  };

  const summaryCsv = () => {
    const header = ['Roll No.', 'Student', 'Status', 'Failed Subjects', 'Percentage'];
    const rows = results.map((row) => {
      const decision = decisionByStudent.get(row.student.id);
      const failed = row.subjects.filter((subject) => subject.failed).map((subject) => subject.subject.subject_name).join('; ');
      return [
        row.student.roll_number || '',
        row.student.full_name,
        decision ? 'Conditionally Passed' : resultStatusLabel(row.status),
        decision ? decision.failed_subjects : failed,
        `${row.percentage}%`,
      ];
    });
    downloadCsv(`${examNameSafe()}-${className}-summary.csv`, [header, ...rows]);
    onToast('Summary exported as CSV.');
  };

  const examNameSafe = () => (selectedExam?.name || 'exam').replace(/[^\w-]+/g, '_');

  const printSheet = usePrintSheet(printing !== null, printing ? buildPrintContent(printing) : null);

  function buildPrintContent(kind: ReportKind) {
    if (!selectedExam) return null;
    const head = (
      <div className="print-header">
        <SchoolLogo alt={`${SCHOOL_NAME} logo`} />
        <div className="print-header-copy">
          <h1>{SCHOOL_NAME}</h1>
          <p>{selectedExam.name} — {className}</p>
        </div>
        <div className="print-header-admitted">
          <span>Issued</span>
          <strong>{new Date().toLocaleDateString()}</strong>
        </div>
      </div>
    );

    if (kind === 'broadsheet') {
      return (
        <section className="print-only print-dmc-sheet print-exam-report" aria-hidden="true">
          {head}
          <div className="print-fee-section print-dmc-marks">
            <h2>Class Master Broadsheet / Gazette</h2>
            <table className="print-dmc-table">
              <thead>
                <tr><th>Roll No.</th><th>Student</th>{classSubjects.map((subject) => <th key={subject.id}>{subject.subject_name}<small>/{subject.max_marks}</small></th>)}<th>Total</th><th>%</th><th>Pos.</th><th>Result</th></tr>
              </thead>
              <tbody>
                {results.map((row) => (
                  <tr key={row.student.id}>
                    <td>{row.student.roll_number || '—'}</td>
                    <td>{row.student.full_name}</td>
                    {classSubjects.map((subject) => {
                      const entry = row.subjects.find((item) => item.subject.id === subject.id);
                      return <td key={subject.id}>{!entry || !entry.entered ? '—' : entry.isAbsent ? 'Abs' : entry.obtained}</td>;
                    })}
                    <td>{row.totalObtained}/{row.totalMax}</td>
                    <td>{row.percentage}%</td>
                    <td>{row.position ?? '—'}</td>
                    <td>{resultStatusLabel(row.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="print-signatures">
            <div className="print-signature"><span>Class Teacher</span></div>
            <div className="print-signature"><span>Incharge Examination</span></div>
          </div>
        </section>
      );
    }

    if (kind === 'award') {
      return (
        <section className="print-only print-dmc-sheet print-exam-report" aria-hidden="true">
          {head}
          {classSubjects.map((subject) => (
            <div key={subject.id} className="print-award-block">
              <h2>{subject.subject_name} — Award List (total {subject.max_marks}, pass {subject.pass_marks})</h2>
              <table className="print-dmc-table">
                <thead>
                  <tr><th>Roll No.</th><th>Student</th><th>Marks Awarded</th></tr>
                </thead>
                <tbody>
                  {roster.map((student) => {
                    const mark = bundle.marks.find((item) => item.student_id === student.id && item.subject_id === subject.id);
                    return (
                      <tr key={student.id}>
                        <td>{student.roll_number || '—'}</td>
                        <td>{student.full_name}</td>
                        <td className="print-award-blank">{mark && !mark.is_absent && mark.obtained_marks !== null ? mark.obtained_marks : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </section>
      );
    }

    if (kind === 'merit') {
      return (
        <section className="print-only print-dmc-sheet print-exam-report" aria-hidden="true">
          {head}
          <div className="print-fee-section print-dmc-marks">
            <h2>Top 3 Position Holders</h2>
            <table className="print-dmc-table">
              <thead><tr><th>Position</th><th>Student</th><th>Roll No.</th><th>Total</th><th>Percentage</th><th>Grade</th></tr></thead>
              <tbody>
                {meritList.slice(0, 3).map((row, index) => (
                  <tr key={row.student.id}>
                    <td><strong>{index + 1}</strong></td>
                    <td>{row.student.full_name}</td>
                    <td>{row.student.roll_number || '—'}</td>
                    <td>{row.totalObtained}/{row.totalMax}</td>
                    <td>{row.percentage}%</td>
                    <td>{row.grade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h2>Merit List (complete results only)</h2>
            <table className="print-dmc-table">
              <thead><tr><th>#</th><th>Student</th><th>Roll No.</th><th>Total</th><th>Percentage</th><th>Grade</th></tr></thead>
              <tbody>
                {meritList.map((row, index) => (
                  <tr key={row.student.id}>
                    <td>{index + 1}</td>
                    <td>{row.student.full_name}</td>
                    <td>{row.student.roll_number || '—'}</td>
                    <td>{row.totalObtained}/{row.totalMax}</td>
                    <td>{row.percentage}%</td>
                    <td>{row.grade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      );
    }

    const passed = results.filter((row) => row.status === 'pass').length;
    const conditionally = results.filter((row) => decisionByStudent.has(row.student.id));
    const failed = results.filter((row) => row.status === 'fail' && !decisionByStudent.has(row.student.id));
    const pending = results.filter((row) => row.status === 'incomplete');
    return (
      <section className="print-only print-dmc-sheet print-exam-report" aria-hidden="true">
        {head}
        <div className="print-fee-section print-dmc-marks">
          <h2>Pass / Fail & Conditional Pass Summary</h2>
          <table className="print-dmc-table">
            <thead><tr><th>Result</th><th>Count</th></tr></thead>
            <tbody>
              <tr><td>Passed</td><td>{passed}</td></tr>
              <tr><td>Conditionally passed</td><td>{conditionally.length}</td></tr>
              <tr><td>Failed</td><td>{failed.length}</td></tr>
              <tr><td>Marks pending</td><td>{pending.length}</td></tr>
            </tbody>
          </table>
          {conditionally.length > 0 && (
            <>
              <h2>Conditionally passed students</h2>
              <table className="print-dmc-table">
                <thead><tr><th>Student</th><th>Roll No.</th><th>Failed subjects</th><th>Condition</th></tr></thead>
                <tbody>
                  {conditionally.map((row) => {
                    const decision = decisionByStudent.get(row.student.id);
                    return (
                      <tr key={row.student.id}>
                        <td>{row.student.full_name}</td>
                        <td>{row.student.roll_number || '—'}</td>
                        <td>{decision?.failed_subjects}</td>
                        <td>{decision?.condition_note}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
          {failed.length > 0 && (
            <>
              <h2>Failed students</h2>
              <table className="print-dmc-table">
                <thead><tr><th>Student</th><th>Roll No.</th><th>Percentage</th><th>Failed subjects</th></tr></thead>
                <tbody>
                  {failed.map((row) => (
                    <tr key={row.student.id}>
                      <td>{row.student.full_name}</td>
                      <td>{row.student.roll_number || '—'}</td>
                      <td>{row.percentage}%</td>
                      <td>{row.subjects.filter((subject) => subject.failed).map((subject) => subject.subject.subject_name).join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
        <div className="print-signatures">
          <div className="print-signature"><span>Class Teacher</span></div>
          <div className="print-signature"><span>Principal</span></div>
        </div>
      </section>
    );
  }

  const doPrint = (kind: ReportKind) => {
    setPrinting(kind);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => setPrinting(null), 300);
    }, 60);
  };

  return (
    <div className="exam-reports">
      <div className="panel attendance-filters-panel">
        <div className="att-filters">
          <label className="control-field">Exam
            <select value={examId} onChange={(event) => setExamId(event.target.value)}>
              <option value="">Select an exam</option>
              {exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.name}</option>)}
            </select>
          </label>
          <label className="control-field">Class
            <select value={className} onChange={(event) => setClassName(event.target.value)}>
              <option value="">Select a class</option>
              {classes.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
        </div>
      </div>

      {error && <p className="dmc-warning">{error}</p>}
      {loading && <div className="empty-state large">Loading exam data…</div>}

      <div className="report-grid">
        {REPORT_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.id} className="panel report-card exam-report-card">
              <div className="report-card-icon"><Icon size={20} /></div>
              <div className="report-card-copy">
                <strong>{card.title}</strong>
                <p>{card.hint}</p>
                <div className="exam-marks-actions">
                  <button type="button" className="secondary-button" onClick={() => doPrint(card.id)} disabled={!selectedExam || loading}>
                    <Printer size={14} /> Print A4
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => (card.id === 'broadsheet' ? broadsheetCsv() : card.id === 'award' ? awardCsv() : card.id === 'merit' ? meritCsv() : summaryCsv())}
                    disabled={!selectedExam || loading}
                  >
                    <Download size={14} /> Export CSV
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="cal-hint">
        <Info size={14} />
        Choose the exam and class, then print or export any report. Positions and the merit list only include students whose sheets
        are complete, and conditionally passed students are counted separately from plain passes so the summary matches the report
        card stamps.
      </p>

      {printSheet}
    </div>
  );
}
