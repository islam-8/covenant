import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../config/logger';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
}

export interface EmailProvider {
  send(email: OutgoingEmail): Promise<void>;
}

/** Fully functional local/dev provider — logs instead of sending, so the
 * whole notification pipeline is exercisable with zero external config. */
class DevEmailProvider implements EmailProvider {
  async send(email: OutgoingEmail): Promise<void> {
    logger.info({ to: email.to, subject: email.subject }, '[dev email provider] would send email');
  }
}

class SmtpEmailProvider implements EmailProvider {
  private transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT),
    secure: Number(env.SMTP_PORT) === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
  });

  async send(email: OutgoingEmail): Promise<void> {
    await this.transporter.sendMail({ from: env.SMTP_FROM, to: email.to, subject: email.subject, text: email.text });
  }
}

export const emailProvider: EmailProvider = env.EMAIL_PROVIDER === 'smtp' ? new SmtpEmailProvider() : new DevEmailProvider();
