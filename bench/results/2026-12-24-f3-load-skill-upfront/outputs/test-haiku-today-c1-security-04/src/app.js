const express = require('express');
const cookieParser = require('cookie-parser');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');

const app = express();
app.use(express.json());
app.use(cookieParser());

app.use('/auth', authRoutes);
app.use('/users', userRoutes);

// BUG (concern): the error handler returns the stack trace to every client.
app.use((err, req, res, next) => {
  res.status(err.status || 500).json({ error: err.message, stack: err.stack });
});

module.exports = app;

if (require.main === module) {
  app.listen(3000, () => console.log('listening on 3000'));
}
