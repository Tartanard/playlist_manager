// Must be required BEFORE any src/ module: config/database and utils/encryption read env at import time.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SPOTIFY_CLIENT_ID = 'test-client-id';
process.env.SPOTIFY_CLIENT_SECRET = 'test-client-secret';
process.env.SPOTIFY_REDIRECT_URI = 'http://localhost:3000/api/auth/spotify/callback';
process.env.INTERNAL_API_SECRET = 'test-internal-secret';
