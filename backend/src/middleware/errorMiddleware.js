// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  const statusCode = res.statusCode === 200 ? 500 : res.statusCode;

  res.status(statusCode).json({
    message: err.safe || (statusCode < 500 && !err.isAxiosError) ? err.message :
      err.response?.status === 429 ? 'Provider quota or rate limit reached.' :
      err.isAxiosError ? 'Provider request failed. Check server configuration and connectivity.' :
      'Request failed. Check server configuration and try again.',
  });
};

module.exports = errorHandler;
