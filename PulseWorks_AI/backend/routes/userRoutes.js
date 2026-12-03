const express = require('express');

const controller = require('../controllers/userController');
const protect = require('../middleware/authMiddleware');
const authorizeAdmin = require('../middleware/roleMiddleware');

const router = express.Router();

// Only logged-in admins can manage users.
router.use(protect);
router.use(authorizeAdmin);

router.get('/', controller.getUsers);

router.route('/:id')
  .get(controller.getUser)
  .put(controller.updateUser)
  .delete(controller.deleteUser);

module.exports = router;