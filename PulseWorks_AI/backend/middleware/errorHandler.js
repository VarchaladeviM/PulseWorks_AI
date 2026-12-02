module.exports = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';

  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors).map((item) => item.message).join(', ');
  }
  if (err.name === 'CastError') {
    statusCode = 400;
    message = 'Invalid resource ID';
  }
  if (err.name === 'MulterError') {
    statusCode = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'Image must be 5 MB or smaller' : err.message;
  }
  if (err.http_code && err.message) {
    statusCode = 502;
    message = 'Image upload service failed. Please try again.';
  }
  if (err.code === 11000) {
    statusCode = 409;
    message = 'A record with this unique value already exists';
  }

  if (process.env.NODE_ENV === 'production' && statusCode === 500) {
    message = 'Internal server error';
  }

  res.status(statusCode).json({ success: false, message });
};
