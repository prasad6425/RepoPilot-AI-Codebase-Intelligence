const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { COOKIE_NAME } = require('../utils/generateToken');

const protect = async (req, res, next) => {
  const token = req.cookies[COOKIE_NAME];

  if (!token) {
    res.status(401);
    return next(new Error('Not authorised — no token'));
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(decoded.id).select('-password');

    if (!req.user) {
      res.status(401);
      return next(new Error('Not authorised — user not found'));
    }

    next();
  } catch {
    res.status(401);
    next(new Error('Not authorised — invalid token'));
  }
};

module.exports = { protect };
