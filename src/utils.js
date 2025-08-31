const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

class Utils {
  // Password hashing
  static async hashPassword(password) {
    return await bcrypt.hash(password, 10);
  }

  static async comparePassword(password, hash) {
    return await bcrypt.compare(password, hash);
  }

  // JWT token handling
  static generateToken(userId) {
    return jwt.sign({ userId }, JWT_SECRET, { expiresIn: '7d' });
  }

  static verifyToken(token) {
    try {
      return jwt.verify(token, JWT_SECRET);
    } catch (error) {
      return null;
    }
  }

  // Slug generation
  static generateSlug(title) {
    const baseSlug = title
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-');
    
    const randomSuffix = crypto.randomBytes(6).toString('hex');
    return `${baseSlug}-${randomSuffix}`;
  }

  // Date formatting
  static formatDate(date) {
    return {
      seconds: Math.floor(date.getTime() / 1000),
      nanos: (date.getTime() % 1000) * 1000000
    };
  }

  static parseDate(timestamp) {
    if (!timestamp) return null;
    return new Date(timestamp.seconds * 1000 + timestamp.nanos / 1000000);
  }

  // Error handling
  static createError(code, message, details = {}) {
    const error = new Error(message);
    error.code = code;
    error.details = details;
    return error;
  }

  // Validation
  static validateEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  static validateUsername(username) {
    const usernameRegex = /^[a-zA-Z0-9_]{3,20}$/;
    return usernameRegex.test(username);
  }

  static validateRequired(fields, data) {
    const missing = [];
    for (const field of fields) {
      if (!data[field] || data[field].trim() === '') {
        missing.push(field);
      }
    }
    return missing;
  }
}

module.exports = Utils;
