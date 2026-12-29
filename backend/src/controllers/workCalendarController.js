const workCalendarService = require('../services/workCalendarService');
const dashboardService = require('../services/dashboardService');
const { validateSetHolidays } = require('../validators/workCalendarValidator');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');

const list = asyncHandler(async (req, res) => {
  const data = await workCalendarService.listHolidays();
  res.status(200).json({ success: true, message: 'Success', data });
});

const update = asyncHandler(async (req, res) => {
  const { valid, errors } = validateSetHolidays(req.body);
  if (!valid) throw AppError.badRequest('Validasi gagal', errors);
  const { dates, libur, keterangan } = req.body;
  await workCalendarService.setHolidays({ dates: [...new Set(dates)], libur, keterangan: keterangan?.trim() }, req.user.id);
  dashboardService.clearCache(); // jadwal harus langsung ikut kalender baru
  res.status(200).json({ success: true, message: 'Success', data: await workCalendarService.listHolidays() });
});

module.exports = { list, update };
