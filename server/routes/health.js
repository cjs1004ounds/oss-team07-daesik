const express = require('express');

const router = express.Router();

// 서버가 켜진 시각. 배포 서버에 새 코드가 올라갔는지 볼 때 쓴다 (docs/deploy.md)
const startedAt = new Date().toISOString();

// GET /api/health
// 서버가 살아 있는지, 언제 켜졌는지 확인하는 용도
router.get('/', (req, res) => {
  res.json({ status: 'ok', startedAt: startedAt });
});

module.exports = router;
