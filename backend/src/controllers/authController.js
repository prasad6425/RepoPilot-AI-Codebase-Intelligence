const bcrypt = require('bcrypt');
const User = require('../models/User');
const { generateToken, clearToken } = require('../utils/generateToken');

// POST /api/auth/register
const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    if (![name,email,password].every(value=>typeof value==='string' && value.trim())) {
      res.status(400);
      throw new Error('Name, email and password are required');
    }

    if (password.length < 8) {
      res.status(400);
      throw new Error('Password must be at least 8 characters');
    }

    const exists = await User.findOne({ email });
    if (exists) {
      res.status(409);
      throw new Error('An account with that email already exists');
    }

    const hashed = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, password: hashed });

    generateToken(res, user._id);

    res.status(201).json({
      _id: user._id,
      name: user.name,
      email: user.email,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/login
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (![email,password].every(value=>typeof value==='string' && value.trim())) {
      res.status(400);
      throw new Error('Email and password are required');
    }

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      res.status(401);
      throw new Error('Invalid email or password');
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      res.status(401);
      throw new Error('Invalid email or password');
    }

    generateToken(res, user._id);

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/auth/me  (protected)
const getMe = async (req, res) => {
  const { _id, name, email, createdAt } = req.user;
  res.json({ _id, name, email, createdAt });
};

// POST /api/auth/logout
const logout = (_req, res) => {
  clearToken(res);
  res.json({ message: 'Logged out successfully' });
};

module.exports = { register, login, getMe, logout };
