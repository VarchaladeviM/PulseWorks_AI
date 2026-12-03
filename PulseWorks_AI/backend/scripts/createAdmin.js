require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

const createAdmin = async () => {
  try {
    const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;

    if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
      throw new Error(
        'Please provide ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in .env'
      );
    }

    if (ADMIN_PASSWORD.length < 12) {
      throw new Error(
        'Admin password must contain at least 12 characters'
      );
    }

    await connectDB();

    const email = ADMIN_EMAIL.trim().toLowerCase();

    let admin = await User.findOne({ email });

    if (admin) {
      admin.name = ADMIN_NAME.trim();
      admin.password = ADMIN_PASSWORD;
      admin.role = 'admin';

      await admin.save();

      console.log('Existing account promoted to Admin successfully');
    } else {
      admin = await User.create({
        name: ADMIN_NAME.trim(),
        email,
        password: ADMIN_PASSWORD,
        role: 'admin'
      });

      console.log('Admin account created successfully');
    }

    console.log('Admin Email:', admin.email);
    console.log('Admin Role:', admin.role);

  } catch (error) {
    console.error('Admin setup failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
};

createAdmin();