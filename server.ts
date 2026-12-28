import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Load Firebase projectId from firebase-applet-config.json
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
    if (parsed.projectId) {
      firebaseProjectId = parsed.projectId;
    }
  }
} catch {
  // Ignore config read error; auth middleware will reject requests if missing
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache = { certs: {}, expiresAt: 0 };

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certCache.expiresAt && Object.keys(certCache.certs).length > 0) {
    return certCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase signing certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const match = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = match ? Number(match[1]) : 3600;
  certCache = {
    certs,
    expiresAt: Date.now() + maxAgeSec * 1000,
  };
  return certs;
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

interface AuthenticatedRequest extends Request {
  authUid?: string;
  authEmail?: string;
}

async function requireFirebaseAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      res.status(401).json({ ok: false, error: 'Missing Authorization Bearer token.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    const parts = token.split('.');
    if (parts.length !== 3 || !firebaseProjectId) {
      res.status(401).json({ ok: false, error: 'Invalid authentication token.' });
      return;
    }

    const jwtHeader = JSON.parse(base64UrlDecode(parts[0]).toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    const jwtPayload = JSON.parse(base64UrlDecode(parts[1]).toString('utf-8')) as {
      aud?: string;
      iss?: string;
      exp?: number;
      iat?: number;
      sub?: string;
      email?: string;
      email_verified?: boolean;
    };

    if (jwtHeader.alg !== 'RS256' || !jwtHeader.kid) {
      res.status(401).json({ ok: false, error: 'Unsupported token algorithm.' });
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      jwtPayload.aud !== firebaseProjectId ||
      jwtPayload.iss !== `https://securetoken.google.com/${firebaseProjectId}` ||
      typeof jwtPayload.exp !== 'number' ||
      jwtPayload.exp <= nowSec ||
      typeof jwtPayload.iat !== 'number' ||
      jwtPayload.iat > nowSec + 300 ||
      !jwtPayload.sub ||
      jwtPayload.email_verified !== true
    ) {
      res.status(401).json({ ok: false, error: 'Token validation failed.' });
      return;
    }

    const certs = await getGooglePublicCerts();
    const cert = certs[jwtHeader.kid];
    if (!cert) {
      res.status(401).json({ ok: false, error: 'Unknown token signing key.' });
      return;
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const valid = verifier.verify(cert, base64UrlDecode(parts[2]));
    if (!valid) {
      res.status(401).json({ ok: false, error: 'Invalid token signature.' });
      return;
    }

    req.authUid = jwtPayload.sub;
    req.authEmail = jwtPayload.email;
    next();
  } catch {
    res.status(401).json({ ok: false, error: 'Authentication verification failed.' });
  }
}

function normalizePhoneForTextBee(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  // Auto-add Bangladesh country code for local 11-digit 01XXXXXXXXX numbers
  if (cleaned.length === 11 && cleaned.startsWith('01')) {
    return `+88${cleaned}`;
  }
  if (cleaned.length === 13 && cleaned.startsWith('8801')) {
    return `+${cleaned}`;
  }
  return cleaned;
}

function getSmsConfig() {
  const textbeeKey = (process.env.TEXTBEE_API_KEY || process.env.SMS_API_KEY || '').trim();
  const textbeeDeviceId = (process.env.TEXTBEE_DEVICE_ID || '').trim();
  const rawSimSlot = (process.env.TEXTBEE_SIM_SLOT || '').trim();
  const simSlotIndex = rawSimSlot !== '' && Number.isInteger(Number(rawSimSlot)) && Number(rawSimSlot) >= 0 && Number(rawSimSlot) <= 7
    ? Number(rawSimSlot)
    : undefined;

  const configured = Boolean(textbeeKey);
  return {
    provider: 'textbee',
    configured,
    senderConfigured: Boolean(textbeeDeviceId),
    requiredEnvVars: ['TEXTBEE_API_KEY', 'TEXTBEE_DEVICE_ID (optional)'],
    textbeeKey,
    textbeeDeviceId,
    simSlotIndex,
  };
}

const sendSmsSchema = z.object({
  to: z.string().trim().min(6).max(24).regex(/^[+0-9\-() ]+$/, 'Invalid phone number format.'),
  message: z.string().trim().min(1).max(480),
});

async function startServer() {
  const app = express();

  app.use(cors({
    origin: 'https://mizan7k.github.io',
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }));

  app.use(express.json({ limit: '100kb' }));

  app.get('/api/sms/status', requireFirebaseAuth, (_req: Request, res: Response) => {
    const cfg = getSmsConfig();
    res.json({
      configured: cfg.configured,
      provider: cfg.provider,
      senderConfigured: cfg.senderConfigured,
      requiredEnvVars: cfg.requiredEnvVars,
    });
  });

  app.post('/api/sms/send', requireFirebaseAuth, async (req: Request, res: Response) => {
    const parsed = sendSmsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        status: 'failed',
        detail: parsed.error.issues[0]?.message || 'Invalid SMS request.',
      });
      return;
    }

    const cfg = getSmsConfig();
    if (!cfg.configured) {
      res.status(200).json({
        ok: false,
        status: 'not_configured',
        detail: 'Add TEXTBEE_API_KEY in Settings → Secrets to turn on live SMS sending.',
      });
      return;
    }

    const recipient = normalizePhoneForTextBee(parsed.data.to);
    const { message } = parsed.data;

    try {
      const payload: {
        recipients: string[];
        message: string;
        deviceId?: string;
        simSlotIndex?: number;
      } = {
        recipients: [recipient],
        message,
      };
      if (cfg.textbeeDeviceId) {
        payload.deviceId = cfg.textbeeDeviceId;
      }
      if (cfg.simSlotIndex !== undefined) {
        payload.simSlotIndex = cfg.simSlotIndex;
      }

      const resp = await fetch('https://api.textbee.dev/api/v1/gateway/send-sms', {
        method: 'POST',
        headers: {
          'x-api-key': cfg.textbeeKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const text = await resp.text();
      res.status(200).json({
        ok: resp.ok,
        status: resp.ok ? 'sent' : 'failed',
        detail: resp.ok
          ? `Sent via TextBee to ${recipient}.`
          : `TextBee error (${resp.status}): ${text.slice(0, 180)}`,
      });
    } catch (err) {
      res.status(200).json({
        ok: false,
        status: 'failed',
        detail: err instanceof Error ? err.message.slice(0, 200) : 'Network failure contacting TextBee.',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
