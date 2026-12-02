// Build a new object from explicitly permitted fields; never pass req.body to MongoDB.
function pickAllowed(source, allowedFields) {
  const clean = {};
  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(source, field)) {
      const value = source[field];
      if (typeof value === 'string') clean[field] = value.trim();
      else clean[field] = value;
    }
  }
  return clean;
}

function isValidObjectId(id) {
  return /^[a-fA-F0-9]{24}$/.test(id);
}

module.exports = { pickAllowed, isValidObjectId };
