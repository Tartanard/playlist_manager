const winston = require('winston');

const { combine, timestamp, errors, json, printf, colorize } = winston.format;

const production = process.env.NODE_ENV === 'production';

const readable = printf(({ level, message, timestamp: time, stack, ...meta }) => {
    const details = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${time} ${level} ${stack || message}${details}`;
});

/**
 * One JSON object per line in production, readable lines otherwise. Silent in the tests.
 * LOG_LEVEL=debug also shows the SQL queries.
 */
const logger = winston.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    silent: process.env.NODE_ENV === 'test',
    format: production
        ? combine(timestamp(), errors({ stack: true }), json())
        : combine(colorize(), timestamp(), errors({ stack: true }), readable),
    transports: [new winston.transports.Console()]
});

module.exports = logger;
