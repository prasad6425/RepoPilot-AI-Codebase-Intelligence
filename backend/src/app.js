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

app.use(morgan(':method :status :response-time ms'));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

const requests = new Map()
app.use('/api', (req,res,next)=>{
  if(req.method !== 'POST') return next()
  const now = Date.now()
  for(const [key,bucket] of requests) if(bucket.until <= now) requests.delete(key)
  const bucket=requests.get(req.ip) || {count:0,until:now+60000}
  requests.set(req.ip,bucket)
  if(++bucket.count>60) return res.status(429).json({message:'Too many requests. Try again in a minute.'})
  next()
})

app.use('/api/health',       healthRoutes);
app.use('/api/auth',         authRoutes);
app.use('/api/repositories', repositoryRoutes);
app.use('/api/search',       searchRoutes);
app.use('/api/chat',         chatRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
