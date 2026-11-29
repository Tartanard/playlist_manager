const crypto = require('crypto');
const logger = require('./logger');

const ALGORITHM = 'aes-256-gcm';
const SECRET_KEY = process.env.ENCRYPTION_KEY;

if (!SECRET_KEY) {
    logger.warn('[Encryption] WARNING: ENCRYPTION_KEY not set! Using default key (INSECURE)');
    // Default key for development only
    process.env.ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64');
}

/**
 * Encrypt text using AES-256-GCM
 * @param {string} text - Text to encrypt
 * @returns {string} Encrypted data in format: iv:authTag:encryptedData
 */
function encrypt(text) {
    if (!text) return null;

    const key = Buffer.from(SECRET_KEY || process.env.ENCRYPTION_KEY, 'base64');
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag();

    // Format: iv:authTag:encryptedData
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

/**
 * Decrypt text encrypted with encrypt()
 * @param {string} encryptedData - Encrypted data in format: iv:authTag:encryptedData
 * @returns {string} Decrypted text
 */
function decrypt(encryptedData) {
    if (!encryptedData) return null;

    try {
        const key = Buffer.from(SECRET_KEY || process.env.ENCRYPTION_KEY, 'base64');
        const [ivHex, authTagHex, encrypted] = encryptedData.split(':');

        if (!ivHex || !authTagHex || !encrypted) {
            throw new Error('Invalid encrypted data format');
        }

        const iv = Buffer.from(ivHex, 'hex');
        const authTag = Buffer.from(authTagHex, 'hex');
        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);

        decipher.setAuthTag(authTag);

        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');

        return decrypted;
    } catch (error) {
        throw new Error(`Decryption failed: ${error.message}`);
    }
}

/**
 * Generate a new encryption key
 * @returns {string} Base64 encoded encryption key
 */
function generateKey() {
    return crypto.randomBytes(32).toString('base64');
}

module.exports = {
    encrypt,
    decrypt,
    generateKey
};
