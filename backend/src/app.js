const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');

const healthRoutes     = require('./routes/healthRoutes');
const authRoutes       = require('./routes/authRoutes');
const repositoryRoutes = require('./routes/repositoryRoutes');
const searchRoutes     = require('./routes/searchRoutes');
const chatRoutes       = require('./routes/chatRoutes');
const notFound     = require('./middleware/notFoundMiddleware');
const errorHandler = require('./middleware/errorMiddleware');

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
  })
);

app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

app.use('/api/health',       healthRoutes);
app.use('/api/auth',         authRoutes);
app.use('/api/repositories', repositoryRoutes);
app.use('/api/search',       searchRoutes);
app.use('/api/chat',         chatRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
