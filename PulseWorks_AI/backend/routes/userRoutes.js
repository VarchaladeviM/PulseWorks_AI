const express = require('express');
const controller = require('../controllers/userController');
const router = express.Router();

router.route('/').get(controller.getUsers).post(controller.createUser);
router.route('/:id').get(controller.getUser).put(controller.updateUser).delete(controller.deleteUser);

module.exports = router;
