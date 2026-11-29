# Authentification et sécurité

## Flux OAuth 2.0 général

### 1. Initialisation de la connexion

```
User clicks "Connect Spotify"
    ↓
Next.js /api/auth/spotify/login
    ↓
Generate state & PKCE code_verifier (Spotify)
Store in session
    ↓
Redirect to Spotify OAuth URL
    ↓
User authorizes on Spotify
    ↓
Spotify redirects to /api/auth/spotify/callback?code=xxx&state=xxx
    ↓
Verify state, exchange code for tokens
    ↓
Store tokens in database (encrypted)
    ↓
Redirect to dashboard
```

> Spotify refuse les redirect URIs `localhost` : ouvrir l'application sur `http://127.0.0.1:3001`.

### Backend ← BFF
Le navigateur n'appelle jamais le backend directement. Le serveur Next.js envoie
`x-internal-secret: <INTERNAL_API_SECRET>` et `x-user-id: <id de session>` ; sans secret configuré,
tout est refusé.

### Identification du compte
Le compte est identifié par l'ID Spotify (`users.spotify_id`), pas par l'email. Un compte antérieur
(sans ID) est rattaché par son email à la connexion suivante ; un compte déjà rattaché à un autre
ID Spotify n'est jamais repris.

### 2. Configuration par plateforme

#### Spotify OAuth
```javascript
{
  authUrl: 'https://accounts.spotify.com/authorize',
  tokenUrl: 'https://accounts.spotify.com/api/token',
  scopes: [
    'playlist-read-private',
    'playlist-read-collaborative',
    'user-library-read',
    'user-read-email'
  ],
  responseType: 'code',
  usePKCE: true
}
```

**PKCE (Proof Key for Code Exchange)** :
- Génère `code_verifier` (random 128 chars)
- Calcule `code_challenge` = BASE64URL(SHA256(code_verifier))
- Envoie code_challenge dans la requête d'auth
- Envoie code_verifier lors de l'échange du code

#### YouTube OAuth
```javascript
{
  authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  scopes: [
    'https://www.googleapis.com/auth/youtube.readonly',
    'https://www.googleapis.com/auth/userinfo.email'
  ],
  responseType: 'code',
  accessType: 'offline', // Pour obtenir refresh_token
  prompt: 'consent' // Force le consentement pour obtenir refresh_token
}
```

#### SoundCloud OAuth (si disponible)
```javascript
{
  authUrl: 'https://api.soundcloud.com/connect',
  tokenUrl: 'https://api.soundcloud.com/oauth2/token',
  scopes: ['non-expiring'], // À confirmer
  responseType: 'code'
}
```

---

## Stockage sécurisé des tokens

### Chiffrement des tokens

Utiliser `crypto` natif de Node.js :

```javascript
const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const SECRET_KEY = process.env.ENCRYPTION_KEY; // 32 bytes en base64

function encrypt(text) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, Buffer.from(SECRET_KEY, 'base64'), iv);

  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag();

  // Format: iv:authTag:encryptedData
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

function decrypt(encryptedData) {
  const [ivHex, authTagHex, encrypted] = encryptedData.split(':');

  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const decipher = crypto.createDecipheriv(ALGORITHM, Buffer.from(SECRET_KEY, 'base64'), iv);

  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}
```

### Variables d'environnement requises

```env
# Backend .env
ENCRYPTION_KEY=base64EncodedKey32Bytes==

# Spotify
SPOTIFY_CLIENT_ID=your_client_id
SPOTIFY_CLIENT_SECRET=your_client_secret
SPOTIFY_REDIRECT_URI=http://127.0.0.1:3001/api/auth/spotify/callback

# YouTube (Google Cloud)
GOOGLE_CLIENT_ID=your_client_id
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/youtube/callback

# SoundCloud (si disponible)
# SoundCloud : non utilisé (pas de connexion OAuth, Artist Pro requis)
SOUNDCLOUD_CLIENT_ID=your_client_id
SOUNDCLOUD_CLIENT_SECRET=your_client_secret
SOUNDCLOUD_REDIRECT_URI=http://localhost:3000/api/auth/soundcloud/callback

# Frontend Next.js
NEXT_PUBLIC_BACKEND_URL=http://localhost:4000
NEXTAUTH_SECRET=your_nextauth_secret
NEXTAUTH_URL=http://127.0.0.1:3001

# Backend ET frontend : même valeur
INTERNAL_API_SECRET=long_random_string
```

---

## Gestion de session avec NextAuth.js

### Installation
```bash
npm install next-auth
```

### Configuration `/app/api/auth/[...nextauth]/route.ts`

```typescript
import NextAuth from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';

export const authOptions = {
  providers: [
    CredentialsProvider({
      name: 'Email',
      credentials: {
        email: { label: "Email", type: "email" }
      },
      async authorize(credentials) {
        // Vérifier/créer l'utilisateur dans la DB
        return { id: '1', email: credentials.email };
      }
    })
  ],
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 jours
  },
  pages: {
    signIn: '/login',
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.id;
      return session;
    },
  },
};

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
```

---

## Rafraîchissement automatique des tokens

### Service de rafraîchissement

```javascript
class TokenManager {
  async getValidToken(userId, platform) {
    const token = await db.getToken(userId, platform);

    // Vérifier si le token expire dans moins de 5 minutes
    if (this.isExpiringSoon(token.expires_at)) {
      return await this.refreshToken(userId, platform, token.refresh_token);
    }

    return token.access_token;
  }

  isExpiringSoon(expiresAt) {
    const now = new Date();
    const expiry = new Date(expiresAt);
    const fiveMinutes = 5 * 60 * 1000;

    return (expiry - now) < fiveMinutes;
  }

  async refreshToken(userId, platform, refreshToken) {
    // Appeler le endpoint de refresh du platform
    const newTokens = await this.platformService.refresh(refreshToken);

    // Stocker les nouveaux tokens (chiffrés)
    await db.updateTokens(userId, platform, newTokens);

    return newTokens.access_token;
  }
}
```

---

## Sécurité additionnelle

### 1. Protection CSRF
- Utiliser le paramètre `state` dans OAuth (random token)
- Vérifier le state au callback

### 2. Rate limiting
```javascript
const rateLimit = require('express-rate-limit');

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Max 5 tentatives
  message: 'Too many authentication attempts'
});

app.use('/api/auth', authLimiter);
```

### 3. HTTPS obligatoire
- En production, forcer HTTPS pour tous les endpoints OAuth
- Utiliser `secure: true` pour les cookies de session

### 4. Validation des redirects
```javascript
const ALLOWED_REDIRECTS = [
  'http://localhost:3000',
  'https://yourdomain.com'
];

function isValidRedirect(url) {
  return ALLOWED_REDIRECTS.some(allowed => url.startsWith(allowed));
}
```

### 5. Audit logs
- Logger toutes les authentifications réussies/échouées
- Alerter sur les tentatives suspectes
