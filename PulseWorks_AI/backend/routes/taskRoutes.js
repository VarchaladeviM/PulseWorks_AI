const express = require('express');

const controller = require('../controllers/taskController');
const protect = require('../middleware/authMiddleware');
const { upload } = require('../middleware/upload');

const router = express.Router();

// All task routes require login.
router.use(protect);

router.route('/')
  .get(controller.getTasks)
  .post(controller.createTask);

router.post(
  '/:id/attachments',
  upload.single('attachment'),
  controller.uploadTaskAttachment
);

router.delete(
  '/:id/attachments/:attachmentId',
  controller.deleteTaskAttachment
);

router.route('/:id')
  .get(controller.getTask)
  .put(controller.updateTask)
  .delete(controller.deleteTask);

module.exports = router;