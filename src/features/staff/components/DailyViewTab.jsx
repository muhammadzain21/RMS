import React, { useEffect, useMemo, useState } from 'react';

import { toast } from 'react-hot-toast';
import { format } from 'date-fns';
import { getLocalDateString } from '@shared/utils/dateUtils.js';
import { useData } from '@/state/DataContext.jsx';
import DatePicker from '@shared/components/DatePicker.jsx';
import { wrapReportDoc, reportSummary, reportSec, reportTable, previewHtmlReport, downloadHtmlReport } from '@shared/utils/reportDoc.js';

const btnPrint = 'ui-btn ui-btn-print';
const btnPdf = 'ui-btn ui-btn-pdf';
const btnCsv = 'ui-btn ui-btn-csv';

export default function DailyViewTab({ attendance, staff, fmt12, onMarkLeave, token, API, settings, shifts = [], month, setMonth }) {
 const { businessDate, state } = useData();
 const [dailyDate, setDailyDate] = useState(businessDate || getLocalDateString());
 const [statusFilter, setStatusFilter] = useState('all'); // all | Present | Late | Absent | Leave
 const shiftList = shifts.length ? shifts : (settings?.shifts || []);

 // Keep attendance month in sync so changing the date actually loads that month's records
 useEffect(() => {
  if (!dailyDate || !setMonth) return;
  const m = dailyDate.slice(0, 7);
  if (m && m !== month) setMonth(m);
 }, [dailyDate, month, setMonth]);

 // Active staff with no attendance row for the day count as Absent
 const daily = useMemo(() => {
  const dayRecs = (attendance || []).filter(r => String(r.date) === String(dailyDate));
  const byStaff = new Map(dayRecs.map(r => [String(r.staffId), r]));
  const active = (staff || []).filter(s => {
   if (s.status === 'inactive') return false;
   if (s.joinDate && String(s.joinDate) > String(dailyDate)) return false;
   return true;
  });
  const rows = active.map(s => {
   const existing = byStaff.get(String(s.id));
   if (existing) return existing;
   return {
    id: `absent-${s.id}-${dailyDate}`,
    staffId: s.id,
    staffName: s.name,
    branchName: s.branchName || '',
    date: dailyDate,
    status: 'Absent',
    checkIn: '',
    checkOut: '',
    lateMinutes: 0,
    earlyOutMinutes: 0,
    _synthetic: true,
   };
  });
  // Keep any orphan records (staff deleted) that already exist for the day
  for (const r of dayRecs) {
   if (!rows.some(x => String(x.staffId) === String(r.staffId))) rows.push(r);
  }
  return rows.sort((a, b) => String(a.staffName || '').localeCompare(String(b.staffName || '')));
 }, [attendance, staff, dailyDate]);
 
 const getStatusColor = (status) => {
 switch(status) {
 case 'Present': return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400';
 case 'Late': return 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400';
 case 'Absent': return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400';
 case 'Leave': return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400';
 default: return 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-400';
 }
 };

 // Calculate stats (always for full day, independent of filter)
 const stats = {
 present: daily.filter(r => r.status === 'Present' || r.status === 'Late').length,
 late: daily.filter(r => r.status === 'Late').length,
 absent: daily.filter(r => r.status === 'Absent').length,
 leave: daily.filter(r => r.status === 'Leave').length
 };

 const filtered = useMemo(() => {
  if (statusFilter === 'all') return daily;
  if (statusFilter === 'Present') {
   // Exact Present only (Late has its own filter)
   return daily.filter(r => String(r.status) === 'Present');
  }
  return daily.filter(r => String(r.status) === statusFilter);
 }, [daily, statusFilter]);

 const shiftLabelFor = (st) => {
  const shift = shiftList.find(sh => String(sh.id) === String(st?.shiftId || ''));
  if (!shift) return 'No shift';
  return `${shift.name || 'Shift'} (${fmt12(shift.checkIn)} – ${fmt12(shift.checkOut)})`;
 };

 const reportRows = filtered.map(r => {
  const st = staff.find(s => String(s.id) === String(r.staffId));
  return {
   staffName: r.staffName || st?.name || '-',
   branchName: st?.branchName || r.branchName || '-',
   position: st?.position || '-',
   shift: shiftLabelFor(st),
   status: r.status,
   checkIn: r.checkIn ? fmt12(r.checkIn) : '-',
   checkOut: r.checkOut ? fmt12(r.checkOut) : '-',
   lateMinutes: Number(r.lateMinutes || 0) > 0 ? Number(r.lateMinutes) : '-',
   earlyMinutes: Number(r.earlyOutMinutes || 0) > 0 ? Number(r.earlyOutMinutes) : '-',
  };
 });

 const buildDailyAttendanceReport = () => {
  const fileName = `Daily-Attendance-${dailyDate}.pdf`;
  const filterLabel = statusFilter === 'all' ? 'All' : statusFilter;
  const body =
   reportSummary([
    { label: 'Present (incl. late)', amount: String(stats.present) },
    { label: 'Late', amount: String(stats.late) },
    { label: 'Leave', amount: String(stats.leave) },
    { label: 'Absent', amount: String(stats.absent) },
    { label: 'Showing', amount: `${filtered.length} (${filterLabel})` },
   ]) +
   reportSec(`Daily Attendance — ${dailyDate}`) +
   reportTable({
    headers: ['Staff', 'Branch', 'Position', 'Shift', 'Status', 'Check In', 'Check Out', 'Late Min', 'Early Min'],
    numbered: true,
    rows: reportRows.map(r => [r.staffName, r.branchName, r.position, r.shift, r.status, r.checkIn, r.checkOut, r.lateMinutes, r.earlyMinutes]),
    emptyText: 'No attendance records for this filter',
   });
  const html = wrapReportDoc({
   settings: state?.settings || {},
   title: 'Daily Attendance',
   reportLabel: 'Daily Attendance Report',
   reportNo: `Rpt #: DA-${dailyDate}`,
   metaLeft: [['Generated', format(new Date(), 'yyyy-MM-dd h:mm a')], ['Date', dailyDate]],
   metaRight: [['Filter', filterLabel], ['Records', String(filtered.length)]],
   body,
  });
  return { html, fileName };
 };

 const openPrintPreview = async () => {
  try {
   const { html, fileName } = buildDailyAttendanceReport();
   await previewHtmlReport(html, fileName);
   toast.success('Print preview opened');
  } catch (err) {
   console.error(err);
   toast.error('Print preview failed');
  }
 };

 const exportPDF = async () => {
  try {
   const { html, fileName } = buildDailyAttendanceReport();
   await downloadHtmlReport(html, fileName);
   toast.success('PDF downloaded');
  } catch (err) {
   console.error(err);
   toast.error('Failed to export PDF');
  }
 };

 const exportCSV = () => {
  try {
   const header = ['Staff', 'Branch', 'Position', 'Shift', 'Status', 'Check In', 'Check Out', 'Late Min', 'Early Min'];
   const lines = reportRows.map(r =>
    [r.staffName, r.branchName, r.position, r.shift, r.status, r.checkIn, r.checkOut, r.lateMinutes, r.earlyMinutes]
     .map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')
   );
   const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
   const url = URL.createObjectURL(blob);
   const a = document.createElement('a');
   a.href = url;
   a.download = `daily-attendance-${dailyDate}.csv`;
   a.click();
   URL.revokeObjectURL(url);
   toast.success('CSV exported successfully');
  } catch (err) {
   toast.error('Failed to export CSV');
  }
 };

 return (
 <div className="space-y-4">
 {/* Header Card */}
 <div className="bg-gradient-to-r from-blue-500 to-teal-500 rounded-xl shadow-lg p-4 text-white"><div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"><div><h2 className="text-lg font-semibold"> Daily Attendance</h2><p className="text-blue-100 text-sm">View attendance records for a specific date</p>
 </div><div className="h-10 w-[12rem] rounded-xl bg-white shadow-lg">
 <DatePicker
  value={dailyDate}
  onChange={(v) => {
   if (!v) return;
   setDailyDate(v);
   if (setMonth) setMonth(v.slice(0, 7));
  }}
  allowClear={false}
  compact
  className="h-full w-full"
 />
 </div></div></div>

 <div className="flex flex-wrap items-end gap-3 p-4 rounded-xl card card-pad">
  <div className="flex flex-col gap-1 min-w-[10rem]">
   <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Status</label>
   <select
    value={statusFilter}
    onChange={(e) => setStatusFilter(e.target.value)}
    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-semibold"
   >
    <option value="all">All ({daily.length})</option>
    <option value="Present">Present ({daily.filter(r => r.status === 'Present').length})</option>
    <option value="Late">Late ({stats.late})</option>
    <option value="Absent">Absent ({stats.absent})</option>
    <option value="Leave">Leave ({stats.leave})</option>
   </select>
  </div>
  <button type="button" onClick={openPrintPreview} className={btnPrint}>Print</button>
  <button type="button" onClick={exportPDF} className={btnPdf}>PDF</button>
  <button type="button" onClick={exportCSV} className={btnCsv}>CSV</button>
 </div>

 {/* Stats Cards — click to filter */}
 <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
  <button type="button" onClick={() => setStatusFilter(statusFilter === 'Present' ? 'all' : 'Present')} className={`text-left bg-white dark:bg-slate-800 rounded-xl shadow-md border p-4 transition-all ${statusFilter === 'Present' ? 'border-green-500 ring-2 ring-green-400/40' : 'border-slate-200 dark:border-slate-700'}`}>
   <div className="text-2xl font-bold text-green-600">{daily.filter(r => r.status === 'Present').length}</div>
   <div className="text-sm text-slate-500 dark:text-slate-400">Present</div>
  </button>
  <button type="button" onClick={() => setStatusFilter(statusFilter === 'Late' ? 'all' : 'Late')} className={`text-left bg-white dark:bg-slate-800 rounded-xl shadow-md border p-4 transition-all ${statusFilter === 'Late' ? 'border-orange-500 ring-2 ring-orange-400/40' : 'border-slate-200 dark:border-slate-700'}`}>
   <div className="text-2xl font-bold text-orange-600">{stats.late}</div>
   <div className="text-sm text-slate-500 dark:text-slate-400">Late</div>
  </button>
  <button type="button" onClick={() => setStatusFilter(statusFilter === 'Leave' ? 'all' : 'Leave')} className={`text-left bg-white dark:bg-slate-800 rounded-xl shadow-md border p-4 transition-all ${statusFilter === 'Leave' ? 'border-blue-500 ring-2 ring-blue-400/40' : 'border-slate-200 dark:border-slate-700'}`}>
   <div className="text-2xl font-bold text-blue-600">{stats.leave}</div>
   <div className="text-sm text-slate-500 dark:text-slate-400">Leave</div>
  </button>
  <button type="button" onClick={() => setStatusFilter(statusFilter === 'Absent' ? 'all' : 'Absent')} className={`text-left bg-white dark:bg-slate-800 rounded-xl shadow-md border p-4 transition-all ${statusFilter === 'Absent' ? 'border-red-500 ring-2 ring-red-400/40' : 'border-slate-200 dark:border-slate-700'}`}>
   <div className="text-2xl font-bold text-red-600">{stats.absent}</div>
   <div className="text-sm text-slate-500 dark:text-slate-400">Absent</div>
  </button>
 </div>

 {/* Records Table */}
 <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden"><div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2"><span className="w-2 h-2 bg-teal-500 rounded-full"></span>
 Attendance Records ({filtered.length}{statusFilter !== 'all' ? ` · ${statusFilter}` : ''})
 </h3>
 {statusFilter !== 'all' && (
  <button type="button" onClick={() => setStatusFilter('all')} className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline">
   Clear filter
  </button>
 )}
 </div> <div className="overflow-x-auto"><table className="w-full"><thead><tr className="bg-slate-100 dark:bg-slate-700/50"><th className="px-4 py-4 text-left text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">SR No</th><th className="px-4 py-4 text-left text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Staff</th><th className="px-4 py-4 text-left text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Biometric ID</th><th className="px-4 py-4 text-left text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Position</th><th className="px-4 py-4 text-left text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Shift</th><th className="px-4 py-4 text-center text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Status</th><th className="px-4 py-4 text-center text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Check In</th><th className="px-4 py-4 text-center text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Check Out</th><th className="px-4 py-4 text-center text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Late Min</th><th className="px-4 py-4 text-center text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Early Min</th><th className="px-4 py-4 text-center text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Actions</th></tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-700">
 {filtered.length === 0 && (
 <tr><td colSpan={11} className="px-6 py-12 text-center"><div className="text-slate-400 dark:text-slate-500"><div className="text-4xl mb-2"></div><p>No {statusFilter === 'all' ? 'records' : statusFilter.toLowerCase()} for {dailyDate}</p><p className="text-sm">{statusFilter !== 'all' ? 'Try another status filter' : 'Select a different date or mark attendance first'}</p></div></td></tr>
 )}
 {filtered.map((r, idx) => {
 const st = staff.find(s => String(s.id) === String(r.staffId));
 const lateMin = Number(r.lateMinutes || 0);
 const earlyMin = Number(r.earlyOutMinutes || 0);
 return (
 <tr key={r.id} className={`hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors ${idx % 2 === 0 ? 'bg-white dark:bg-slate-800' : 'bg-slate-50/50 dark:bg-slate-800/50'}`}><td className="px-4 py-4 text-slate-500 dark:text-slate-400 font-medium">{idx + 1}</td><td className="px-4 py-4"><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-full bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center text-white font-bold text-sm">
 {r.staffName?.charAt(0).toUpperCase()}
 </div><div className="min-w-0"><div className="font-semibold text-slate-800 dark:text-slate-200 truncate">{r.staffName}</div>{(st?.branchName || r.branchName) ? <div className="text-xs font-medium text-indigo-600 dark:text-indigo-300 truncate">{st?.branchName || r.branchName}</div> : null}</div></div></td><td className="px-4 py-4"><span className={`font-mono text-sm ${st?.biometricId ? 'text-blue-700 dark:text-blue-300' : 'text-slate-400'}`}>{st?.biometricId || '—'}</span></td><td className="px-4 py-4"><span className="px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300">
 {st?.position || '-'}
 </span></td><td className="px-4 py-4 text-sm text-slate-600 dark:text-slate-300 whitespace-nowrap">{shiftLabelFor(st)}</td><td className="px-4 py-4 text-center"><span className={`inline-block px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(r.status)}`}>
 {r.status}
 </span></td><td className="px-4 py-4 text-center">
 {r.checkIn ? (
 <span className="font-medium text-slate-700 dark:text-slate-300">{fmt12(r.checkIn)}</span>
 ) : (
 <span className="text-slate-400 dark:text-slate-500">-</span>
 )}
 </td><td className="px-4 py-4 text-center">
 {r.checkOut ? (
 <span className="font-medium text-slate-700 dark:text-slate-300">{fmt12(r.checkOut)}</span>
 ) : (
 <span className="text-slate-400 dark:text-slate-500">-</span>
 )}
 </td><td className="px-4 py-4 text-center">
 {lateMin > 0 ? <span className="font-medium text-orange-600">{lateMin}</span> : <span className="text-slate-400">-</span>}
 </td><td className="px-4 py-4 text-center">
 {earlyMin > 0 ? <span className="font-medium text-blue-600">{earlyMin}</span> : <span className="text-slate-400">-</span>}
 </td><td className="px-4 py-4 text-center"><div className="flex gap-2 justify-center">
 {r.status !== 'Leave' ? (
 <button
 onClick={() => onMarkLeave(r.staffId, dailyDate, true)}
 className="px-3 py-1 text-xs font-medium bg-blue-100 text-blue-700 rounded-full hover:bg-blue-200 transition-colors"
 >
 Mark Leave
 </button>
 ) : (
 <button
 onClick={() => onMarkLeave(r.staffId, dailyDate, false)}
 className="px-3 py-1 text-xs font-medium bg-red-100 text-red-700 rounded-full hover:bg-red-200 transition-colors"
 >
 Mark Absent
 </button>
 )}
 </div></td></tr>
 );
 })}
 </tbody></table></div></div></div>
 );
}
