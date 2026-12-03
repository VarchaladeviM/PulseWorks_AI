const authorizeAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Please login first'
    });
  }

  const role = req.user.role === 'user'
    ? 'member'
    : req.user.role;

  if (role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Admin permission required.'
    });
  }

  next();
};

module.exports = authorizeAdmin;