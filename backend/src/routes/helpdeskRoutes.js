const express = require('express');
const requireAuth = require('../middlewares/authMiddleware');
const denyDisplayRole = require('../middlewares/denyDisplayRole');
const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/helpdeskService');

const router = express.Router();
router.use(requireAuth, denyDisplayRole);

const send = (fn) => asyncHandler(async (req, res) => res.json({ success: true, data: await fn(req) }));

router.get('/status', send(async () => ({ enabled: service.isEnabled() })));
router.get('/tickets', send((req) => service.list(req.user)));
router.post('/tickets', send((req) => service.create(req.user, req.body || {}, req.get('user-agent'))));
router.post('/tickets/:id/comments', send((req) => service.comment(req.user, req.params.id, req.body || {})));
router.post('/tickets/:id/confirm', send((req) => service.confirm(req.user, req.params.id, req.body || {})));

module.exports = router;
