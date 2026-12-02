const express = require('express');
const controller = require('../controllers/taskController');
const { upload } = require('../middleware/upload');
const router = express.Router();

router.route('/')
  .get(controller.getTasks)
  .post(controller.createTask);

// Form-data field name must be: attachment
router.post('/:id/attachments', upload.single('attachment'), controller.uploadTaskAttachment);

router.route('/:id')
  .get(controller.getTask)
  .put(controller.updateTask)
  .delete(controller.deleteTask);

module.exports = router;
