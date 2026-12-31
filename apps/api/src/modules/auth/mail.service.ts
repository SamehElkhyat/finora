import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import type { Locale } from '@finora/financial-domain';
import { createTransport, type Transporter } from 'nodemailer';
import { AppConfig } from '../../common/config.js';

const TEMPLATES = {
  verify: {
    en: { subject: 'Confirm your email for Finora', body: 'Confirm your email address by opening this link. It works for 24 hours.' },
    ar: { subject: 'أكد بريدك الإلكتروني في فينورا', body: 'أكد عنوان بريدك بفتح هذا الرابط. الرابط صالح لمدة ٢٤ ساعة.' },
  },
  reset: {
    en: { subject: 'Reset your Finora password', body: 'Open this link to choose a new password. It works for 30 minutes. If you did not ask for it, ignore this email.' },
    ar: { subject: 'إعادة تعيين كلمة مرور فينورا', body: 'افتح هذا الرابط لاختيار كلمة مرور جديدة. الرابط صالح لمدة ٣٠ دقيقة. إن لم تطلب ذلك فتجاهل الرسالة.' },
  },
} as const;

/**
 * Sends through SMTP when SMTP_URL is set. Otherwise, outside production, messages are saved to
 * .data/outbox so links can be opened locally. Links contain tokens, so they are never logged.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter | null;

  constructor(private readonly config: AppConfig) {
    this.transport = config.env.SMTP_URL ? createTransport(config.env.SMTP_URL) : null;
    if (!this.transport && config.isProduction) this.logger.error('SMTP_URL is not set: verification and password reset emails will not be delivered');
  }

  async send(kind: keyof typeof TEMPLATES, to: string, locale: Locale, token: string): Promise<void> {
    const { subject, body } = TEMPLATES[kind][locale];
    const link = `${this.config.env.WEB_ORIGIN[0]}/${kind === 'verify' ? 'verify-email' : 'reset-password'}?token=${encodeURIComponent(token)}`;
    const text = `${body}\n\n${link}\n`;
    if (this.transport) {
      await this.transport.sendMail({ from: this.config.env.MAIL_FROM, to, subject, text });
    } else if (!this.config.isProduction) {
      const folder = join(process.cwd(), '.data', 'outbox');
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, `${Date.now()}-${kind}.txt`), `To: ${to}\nSubject: ${subject}\n\n${text}`);
      this.logger.log(`Saved a "${kind}" email to ${folder}`);
    }
  }
}
