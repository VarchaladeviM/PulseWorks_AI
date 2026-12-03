const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 60
  },

  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 120
  },

  password: {
    type: String,
    required: true,
    minlength: 8,
    select: false
  },

  role: {
    type: String,
    enum: ['member', 'user', 'admin'],
    default: 'member'
  }

}, {
  timestamps: true,
  versionKey: false
});

userSchema.pre('save', async function () {
  if (this.isModified('password')) {
    this.password = await bcrypt.hash(this.password, 12);
  }

  // Support existing accounts created with the old "user" role.
  if (this.role === 'user') {
    this.role = 'member';
  }
});

userSchema.methods.toJSON = function () {
  const user = this.toObject();
  delete user.password;

  if (user.role === 'user') {
    user.role = 'member';
  }

  return user;
};

module.exports = mongoose.model('User', userSchema);