const router=require('express').Router();
const {requirePermission}=require('../middleware/permission');
const ExcelJS=require('exceljs');
const PDFDocument=require('pdfkit');
const {pool}=require('../db');
const {allow}=require('../middleware/auth');

async function getRows(req){
 const {from,to,employeeId,status}=req.query;
 const where=[],args=[];
 if(from){where.push('a.work_date>=?');args.push(from)}
 if(to){where.push('a.work_date<=?');args.push(to)}
 if(employeeId){where.push('a.employee_id=?');args.push(employeeId)}
 if(status){where.push('a.status=?');args.push(status)}
 if(req.user.role==='employee'){where.push('a.employee_id=?');args.push(req.user.id)}
 const [rows]=await pool.execute(
  `SELECT e.employee_code,e.full_name,d.name department,a.work_date,a.check_in,a.check_out,a.status,
   TIMESTAMPDIFF(MINUTE,a.check_in,a.check_out) minutes_worked,a.check_in_distance_m,a.check_out_distance_m
   FROM attendance a JOIN employees e ON e.id=a.employee_id LEFT JOIN departments d ON d.id=e.department_id
   ${where.length?'WHERE '+where.join(' AND '):''} ORDER BY a.work_date DESC,e.full_name LIMIT 20000`,args);
 return rows;
}
router.get('/attendance.xlsx',allow('super_admin','admin','hr','manager'),requirePermission('reports.export'),async(req,res)=>{
 const rows=await getRows(req),wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('Attendance');
 ws.columns=[
  {header:'Employee Code',key:'employee_code',width:18},{header:'Employee',key:'full_name',width:28},
  {header:'Department',key:'department',width:22},{header:'Date',key:'work_date',width:16},
  {header:'Check In',key:'check_in',width:22},{header:'Check Out',key:'check_out',width:22},
  {header:'Status',key:'status',width:14},{header:'Minutes Worked',key:'minutes_worked',width:18},
  {header:'Check-in Distance (m)',key:'check_in_distance_m',width:22}
 ];
 ws.addRows(rows);ws.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
 ws.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF5965D7'}};
 res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
 res.setHeader('Content-Disposition','attachment; filename="hrms-attendance.xlsx"');
 await wb.xlsx.write(res);res.end();
});
router.get('/attendance.pdf',allow('super_admin','admin','hr','manager'),requirePermission('reports.export'),async(req,res)=>{
 const rows=await getRows(req),doc=new PDFDocument({size:'A4',margin:32});
 res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition','attachment; filename="hrms-attendance.pdf"');
 doc.pipe(res);doc.fontSize(18).text('HRMS Attendance Report');doc.moveDown(.4);
 doc.fontSize(8).fillColor('#667085').text(`Generated ${new Date().toISOString()} · ${rows.length} records`);doc.moveDown();
 rows.forEach(r=>{
  doc.fillColor('#172033').fontSize(9).text(`${r.work_date} | ${r.employee_code} | ${r.full_name} | ${r.check_in||'-'} → ${r.check_out||'-'} | ${r.status} | ${r.minutes_worked??0} min`);
  if(doc.y>760)doc.addPage();
 });
 doc.end();
});
module.exports=router;
